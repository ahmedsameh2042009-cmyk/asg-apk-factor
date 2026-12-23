import type { Lang } from '../i18n';

export class GeminiError extends Error {
  kind: 'key' | 'quota' | 'offline' | 'model' | 'unknown';
  constructor(kind: GeminiError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest', 'gemini-1.5-flash-latest', 'gemini-1.5-flash'];

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GenerateOptions {
  apiKey: string;
  model?: string;
  system?: string;
  user: string;
  temperature?: number;
  json?: boolean;
}

export async function generate(opts: GenerateOptions): Promise<string> {
  const key = opts.apiKey.trim();
  if (!key) throw new GeminiError('key', 'Missing API key');
  const models = opts.model ? [opts.model, ...FALLBACK_MODELS.filter((m) => m !== opts.model)] : FALLBACK_MODELS;

  let lastErr: GeminiError = new GeminiError('unknown', 'Request failed');
  for (const model of models) {
    try {
      const res = await fetch(`${API_BASE}/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: opts.user }] }],
          ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
          generationConfig: {
            temperature: opts.temperature ?? 0.4,
            ...(opts.json ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        if (res.status === 401 || res.status === 403) throw new GeminiError('key', 'Invalid API key');
        if (res.status === 429) throw new GeminiError('quota', 'Rate limit');
        if (res.status === 404 || /not found|not supported/i.test(body)) {
          lastErr = new GeminiError('model', `Model ${model} unavailable`);
          continue;
        }
        lastErr = new GeminiError('unknown', body.slice(0, 200) || `HTTP ${res.status}`);
        continue;
      }
      const data = (await res.json()) as any;
      const parts = data?.candidates?.[0]?.content?.parts;
      const text = Array.isArray(parts) ? parts.map((p: any) => p?.text || '').join('') : '';
      if (!text) {
        const reason = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason;
        lastErr = new GeminiError('unknown', reason ? `Blocked: ${reason}` : 'Empty response');
        continue;
      }
      return text;
    } catch (e) {
      if (e instanceof GeminiError) {
        if (e.kind === 'key' || e.kind === 'quota') throw e;
        lastErr = e;
        continue;
      }
      lastErr = new GeminiError('offline', 'Network unreachable');
    }
  }
  throw lastErr;
}

export type AIActionId =
  | 'summarize' | 'rewrite' | 'grammar' | 'bullets' | 'tasks'
  | 'titles' | 'explain' | 'translate' | 'ideas' | 'ask';

export interface AIActionDef {
  id: AIActionId;
  icon: string;
  needsQuestion?: boolean;
  needsTargetLang?: boolean;
  build: (text: string, ctx: { lang: Lang; question?: string; targetLang?: string; title?: string }) => { system: string; user: string; json?: boolean };
}

const langName = (l: Lang) => (l === 'ar' ? 'Arabic' : 'English');
const respond = (lang: Lang) => `Always respond in ${langName(lang)} unless the user explicitly asks for a translation into another language. Do not add meta commentary.`;

export const AI_ACTIONS: AIActionDef[] = [
  {
    id: 'summarize',
    icon: 'document-text',
    build: (text, { lang }) => ({
      system: `You are a precise note assistant. ${respond(lang)}`,
      user: `Summarize the following note into 3-6 concise bullet points that capture every key fact. Keep it tight, no preamble:\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'rewrite',
    icon: 'create',
    build: (text, { lang }) => ({
      system: `You are an expert editor. ${respond(lang)}`,
      user: `Rewrite the following text so it is clearer, better structured and more polished. Preserve the original meaning, language and tone. Return only the rewritten text:\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'grammar',
    icon: 'checkmark-circle',
    build: (text, { lang }) => ({
      system: `You are a meticulous proofreader. ${respond(lang)}`,
      user: `Fix spelling, grammar and punctuation mistakes in the following text. Keep line breaks and wording as close to the original as possible. Return only the corrected text, with no explanations:\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'bullets',
    icon: 'list',
    build: (text, { lang }) => ({
      system: `You restructure messy notes. ${respond(lang)}`,
      user: `Convert the following note into well-organized bullet points grouped with short bold headings where useful. Return only the restructured list:\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'tasks',
    icon: 'checkbox',
    build: (text, { lang }) => ({
      system: 'You extract actionable items from text. Reply with JSON only.',
      user: `Extract every task, to-do or commitment from the text below. Reply ONLY with a JSON array, each item: {"title": string, "due": string | null (ISO 8601 date or datetime if mentioned, else null), "priority": "low"|"medium"|"high"}. If nothing is actionable return [].\n\n---\n${text}\n---`,
      json: true,
    }),
  },
  {
    id: 'titles',
    icon: 'bulb',
    build: (text, { lang }) => ({
      system: 'You write short, vivid note titles. Reply with JSON only.',
      user: `Suggest 5 short titles (max 6 words each, same language as the note) for the note below. Reply ONLY with a JSON array of strings.\n\n---\n${text}\n---`,
      json: true,
    }),
  },
  {
    id: 'explain',
    icon: 'bulb',
    build: (text, { lang }) => ({
      system: `You are a patient teacher. ${respond(lang)}`,
      user: `Explain the following text in simple terms, in short sections: What it means, Key ideas, and Why it matters.\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'translate',
    icon: 'globe',
    needsTargetLang: true,
    build: (text, { targetLang }) => ({
      system: 'You are a professional translator. Return only the translation.',
      user: `Translate the following note into ${targetLang || 'English'}. Keep structure and formatting. Return only the translated text:\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'ideas',
    icon: 'sparkles',
    build: (text, { lang }) => ({
      system: `You are a creative thinking partner. ${respond(lang)}`,
      user: `Based on the note below, generate 6 concrete, related ideas or next steps as a numbered list, each on one line with a short bold lead.\n\n---\n${text}\n---`,
    }),
  },
  {
    id: 'ask',
    icon: 'chatbox-ellipses',
    needsQuestion: true,
    build: (text, { lang, question }) => ({
      system: `You answer questions strictly from the provided note. ${respond(lang)}`,
      user: `Note:\n---\n${text}\n---\n\nQuestion: ${question || 'What are the main points?'}\nAnswer concisely. If the note does not contain the answer, say so.`,
    }),
  },
];

export function actionById(id: string): AIActionDef | undefined {
  return AI_ACTIONS.find((a) => a.id === id);
}

/** Tolerant JSON extraction from a model reply. */
export function extractJson<T = unknown>(raw: string): T | null {
  const s = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const candidates: string[] = [s];
  const firstArr = s.indexOf('[');
  const lastArr = s.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) candidates.push(s.slice(firstArr, lastArr + 1));
  const firstObj = s.indexOf('{');
  const lastObj = s.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) candidates.push(s.slice(firstObj, lastObj + 1));
  for (const c of candidates) {
    try {
      return JSON.parse(c) as T;
    } catch {
      /* try next */
    }
  }
  return null;
}
