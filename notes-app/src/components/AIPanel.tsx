import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { AIResult, Note } from '../types';
import { AI_ACTIONS, extractJson, generate, GeminiError, type AIActionId } from '../lib/gemini';
import { noteBodyText } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Btn, Chip, Field, IconBtn, Press, Sheet, useRTL } from './ui';

export interface AIRunResult {
  action: AIActionId;
  output: string;
  titles?: string[];
  tasks?: { title: string; dueAt: number | null; priority: 'low' | 'medium' | 'high' }[];
}

const LANGS = [
  'English', 'العربية', 'Français', 'Español', 'Deutsch', 'Türkçe', '中文', '日本語', 'Русский', 'Português', 'हिन्दी', 'Italiano',
];

/** The AI panel used both inside the editor (sheet) and as the full AI screen body. */
export function AIPanel({
  initialNote,
  notes,
  onInsert,
  onReplace,
  onCreateTasks,
  onApplyTitle,
  compact,
}: {
  initialNote?: Note | null;
  notes: Note[];
  onInsert?: (text: string) => void;
  onReplace?: (text: string) => void;
  onCreateTasks?: (items: { title: string; dueAt: number | null; priority: 'low' | 'medium' | 'high' }[]) => void;
  onApplyTitle?: (title: string) => void;
  compact?: boolean;
}) {
  const { settings, theme, toast } = useApp();
  const { t, lang, isRTL } = useI18n();
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(initialNote?.id ?? null);
  const [customText, setCustomText] = useState('');
  const [action, setAction] = useState<AIActionId>('summarize');
  const [question, setQuestion] = useState('');
  const [targetLang, setTargetLang] = useState(lang === 'ar' ? 'English' : 'العربية');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AIRunResult | null>(null);
  const [history, setHistory] = useState<AIResult[]>([]);
  const [showNotePicker, setShowNotePicker] = useState(false);
  const [showLangs, setShowLangs] = useState(false);

  const selectedNote = useMemo(() => notes.find((n) => n.id === selectedNoteId) || null, [notes, selectedNoteId]);
  const sourceText = useMemo(() => {
    if (selectedNote) return `${selectedNote.title ? selectedNote.title + '\n\n' : ''}${noteBodyText(selectedNote)}`;
    return customText.trim();
  }, [selectedNote, customText]);

  const hasKey = !!settings.geminiKey;

  const run = async () => {
    if (!hasKey) { setError(t('aiKeyMissing')); return; }
    if (!sourceText.trim()) { setError(t('aiPasteOrPick')); return; }
    const def = AI_ACTIONS.find((a) => a.id === action);
    if (!def) return;
    if (def.needsQuestion && !question.trim()) { setError(t('aiAskQuestion')); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const { system, user, json } = def.build(sourceText, { lang, question: question.trim() || undefined, targetLang, title: selectedNote?.title });
      const output = await generate({
        apiKey: settings.geminiKey,
        model: settings.geminiModel || undefined,
        system,
        user,
        json,
      });
      let titles: string[] | undefined;
      let tasks: AIRunResult['tasks'];
      if (action === 'titles') {
        const parsed = extractJson<string[]>(output);
        titles = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 5) : [];
      } else if (action === 'tasks') {
        const parsed = extractJson<{ title: string; due: string | null; priority?: string }[]>(output);
        const list = Array.isArray(parsed) ? parsed : [];
        tasks = list
          .filter((x) => x && typeof x.title === 'string')
          .slice(0, 20)
          .map((x) => {
            const dueMs = x.due ? Date.parse(x.due) : NaN;
            const priority = (['low', 'medium', 'high'] as const).includes(x.priority as any) ? (x.priority as any) : 'medium';
            return { title: String(x.title).slice(0, 200), dueAt: Number.isFinite(dueMs) ? dueMs : null, priority };
          });
      }
      const runResult: AIRunResult = { action, output, titles, tasks };
      setResult(runResult);
      setHistory((h) => [{ id: String(Date.now()), action, input: sourceText.slice(0, 140), output, at: Date.now() }, ...h].slice(0, 6));
    } catch (e) {
      if (e instanceof GeminiError) {
        setError(e.kind === 'key' ? t('aiKeyInvalid') : e.kind === 'quota' ? t('aiQuota') : e.kind === 'offline' ? t('aiOffline') : e.message);
      } else {
        setError(t('aiError'));
      }
    } finally {
      setBusy(false);
    }
  };

  const actions = AI_ACTIONS;

  return (
    <View style={{ gap: space.lg }}>
      {/* source */}
      <View style={{ gap: 8 }}>
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', textAlign: isRTL ? 'right' : 'left' }}>{t('aiNoteContext')}</Text>
        <Press onPress={() => setShowNotePicker(true)} scale={0.98}>
          <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: selectedNote ? theme.accent : theme.border, borderRadius: radius.md, padding: space.md, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name={selectedNote ? 'document-text' : 'documents'} size={17} color={selectedNote ? theme.accent : theme.text3} />
            <Text style={{ flex: 1, color: selectedNote ? theme.text : theme.text3, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>
              {selectedNote ? selectedNote.title || t('untitled') : t('aiPasteOrPick')}
            </Text>
            {selectedNote ? <IconBtn icon="close" size={14} onPress={() => setSelectedNoteId(null)} /> : <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={15} color={theme.text3} />}
          </View>
        </Press>
        {!selectedNote ? (
          <TextInput
            value={customText}
            onChangeText={setCustomText}
            placeholder={t('aiCustomText')}
            placeholderTextColor={theme.text3}
            multiline
            style={{
              backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.md,
              padding: space.md, minHeight: compact ? 84 : 120, color: theme.text, fontSize: 14.5, textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr',
            }}
          />
        ) : null}
      </View>

      {/* action chips */}
      <View>
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('aiActionSummarize') && 'Actions'}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row', paddingHorizontal: 2 }}>
          {actions.map((a) => (
            <Chip
              key={a.id}
              label={t(`aiAction${a.id.charAt(0).toUpperCase()}${a.id.slice(1)}` as any)}
              icon={a.icon as keyof typeof Ionicons.glyphMap}
              active={action === a.id}
              onPress={() => { setAction(a.id); setResult(null); setError(null); }}
            />
          ))}
        </ScrollView>
      </View>

      {/* extra inputs */}
      {action === 'ask' ? (
        <Field label={t('aiAskQuestion')} value={question} onChangeText={setQuestion} placeholder={t('aiAskQuestion')} />
      ) : null}
      {action === 'translate' ? (
        <Press onPress={() => setShowLangs(true)} scale={0.98}>
          <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.md, padding: space.md, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600' }}>{t('aiTargetLang')}</Text>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 5 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{targetLang}</Text>
              <Ionicons name="chevron-down" size={14} color={theme.text3} />
            </View>
          </View>
        </Press>
      ) : null}

      <Btn label={busy ? t('aiWorking') : t('aiGenerate')} icon="sparkles" onPress={run} loading={busy} disabled={busy} />

      {error ? (
        <View style={{ backgroundColor: theme.dangerSoft, borderRadius: radius.md, padding: space.md, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8, alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={16} color={theme.danger} />
          <Text style={{ color: theme.danger, fontSize: 13, flex: 1, textAlign: isRTL ? 'right' : 'left' }}>{error}</Text>
        </View>
      ) : null}

      {busy ? (
        <View style={{ alignItems: 'center', gap: 10, padding: space.xl }}>
          <ActivityIndicator color={theme.accent} />
          <Text style={{ color: theme.text3, fontSize: 13 }}>{t('aiWorking')}</Text>
        </View>
      ) : null}

      {/* result */}
      {result ? (
        <View style={{ backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.accent, padding: space.lg, gap: 12 }}>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 7 }}>
            <Ionicons name="sparkles" size={15} color={theme.accent} />
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700', flex: 1 }}>{t('aiResult')}</Text>
          </View>
          {result.titles && result.titles.length ? (
            <View style={{ gap: 7 }}>
              {result.titles.map((title, i) => (
                <Press key={i} onPress={() => onApplyTitle?.(title)} scale={0.98}>
                  <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: radius.md, padding: 10 }}>
                    <Ionicons name="bulb" size={14} color={theme.accent} />
                    <Text style={{ flex: 1, color: theme.text, fontSize: 14, fontWeight: '600', textAlign: isRTL ? 'right' : 'left' }}>{title}</Text>
                    <Text style={{ color: theme.accent, fontSize: 12.5, fontWeight: '700' }}>{t('aiApplyTitle')}</Text>
                  </View>
                </Press>
              ))}
            </View>
          ) : (
            <Text style={{ color: theme.text, fontSize: 14.5, lineHeight: 24, textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' }}>
              {result.output}
            </Text>
          )}
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8, flexWrap: 'wrap' }}>
            {onInsert ? <Btn label={t('aiInsert')} variant="secondary" small icon="add" onPress={() => onInsert(result.output)} /> : null}
            {onReplace ? <Btn label={t('aiReplace')} variant="secondary" small icon="swap-horizontal" onPress={() => onReplace(result.output)} /> : null}
            {result.tasks && result.tasks.length && onCreateTasks ? (
              <Btn label={t('aiCreateTasks') + ` (${result.tasks.length})`} small icon="checkbox" onPress={() => onCreateTasks(result.tasks!)} />
            ) : null}
          </View>
          {result.tasks && result.tasks.length ? (
            <View style={{ gap: 5 }}>
              {result.tasks.slice(0, 6).map((task, i) => (
                <View key={i} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 7 }}>
                  <Ionicons name="checkbox" size={13} color={theme.success} />
                  <Text style={{ color: theme.text2, fontSize: 13, flex: 1 }} numberOfLines={1}>{task.title}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* session history */}
      {history.length ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700' }}>{t('aiSessionHistory')}</Text>
          {history.map((h) => (
            <Press key={h.id} onPress={() => setResult({ action: h.action as AIActionId, output: h.output })} scale={0.98}>
              <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.md, padding: space.md, gap: 4 }}>
                <Text style={{ color: theme.text3, fontSize: 11.5 }}>{t(`aiAction${h.action.charAt(0).toUpperCase()}${h.action.slice(1)}` as any)} · {h.input}</Text>
                <Text style={{ color: theme.text2, fontSize: 12.5 }} numberOfLines={2}>{h.output}</Text>
              </View>
            </Press>
          ))}
        </View>
      ) : null}

      {/* note picker */}
      <Sheet visible={showNotePicker} onClose={() => setShowNotePicker(false)} title={t('aiNoteContext')}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 7, paddingBottom: 12 }}>
          {notes.length ? notes.map((n) => (
            <Press key={n.id} onPress={() => { setSelectedNoteId(n.id); setCustomText(''); setShowNotePicker(false); }} scale={0.98}>
              <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, backgroundColor: selectedNoteId === n.id ? theme.accentSoft : theme.card }}>
                <Ionicons name="document-text" size={15} color={theme.text3} />
                <Text style={{ flex: 1, color: theme.text, fontSize: 14, fontWeight: '500', textAlign: isRTL ? 'right' : 'left' }} numberOfLines={1}>
                  {n.title || t('untitled')}
                </Text>
              </View>
            </Press>
          )) : (
            <Text style={{ color: theme.text3, fontSize: 13.5, textAlign: 'center', padding: 20 }}>{t('noNotesYet')}</Text>
          )}
        </ScrollView>
      </Sheet>

      {/* language picker */}
      <Sheet visible={showLangs} onClose={() => setShowLangs(false)} title={t('aiTargetLang')}>
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 6 }}>
          {LANGS.map((l) => (
            <Press key={l} onPress={() => { setTargetLang(l); setShowLangs(false); }} scale={0.98}>
              <View style={{ padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: targetLang === l ? theme.accent : theme.border, backgroundColor: targetLang === l ? theme.accentSoft : theme.card }}>
                <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: targetLang === l ? '700' : '500' }}>{l}</Text>
              </View>
            </Press>
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}
