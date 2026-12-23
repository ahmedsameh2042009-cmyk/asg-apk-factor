/** Utilities: ids, dates, formatting, normalization. */

let counter = 0;

export function uid(prefix = ''): string {
  counter = (counter + 1) % 100000;
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

export const now = () => Date.now();

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Remove Arabic diacritics + unify letter variants for forgiving search. */
export function normalizeText(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0627]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatTime(ts: number, lang: 'ar' | 'en'): string {
  const d = new Date(ts);
  const h24 = d.getHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? (lang === 'ar' ? 'ص' : 'AM') : (lang === 'ar' ? 'م' : 'PM');
  return `${h}:${pad(d.getMinutes())} ${ampm}`;
}

export function formatDate(ts: number, lang: 'ar' | 'en'): string {
  const d = new Date(ts);
  if (lang === 'ar') return `${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatDateTime(ts: number, lang: 'ar' | 'en'): string {
  return `${formatDate(ts, lang)} · ${formatTime(ts, lang)}`;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function relativeDate(ts: number, lang: 'ar' | 'en'): string {
  const diff = Date.now() - ts;
  const day = 86400000;
  const today = startOfDay(Date.now());
  if (diff < 60000) return lang === 'ar' ? 'الآن' : 'just now';
  if (diff < 3600000) {
    const m = Math.floor(diff / 60000);
    return lang === 'ar' ? `قبل ${m} د` : `${m}m ago`;
  }
  if (ts >= today) return lang === 'ar' ? 'اليوم' : 'Today';
  if (ts >= today - day) return lang === 'ar' ? 'أمس' : 'Yesterday';
  if (diff < 7 * day) {
    const d = Math.floor(diff / day);
    return lang === 'ar' ? `قبل ${d} يوم` : `${d}d ago`;
  }
  return formatDate(ts, lang);
}

export function dueLabel(ts: number, lang: 'ar' | 'en', t: (k: any, v?: any) => string): string {
  const diffDays = Math.round((startOfDay(ts) - startOfDay(Date.now())) / 86400000);
  if (diffDays === 0) return t('dueToday');
  if (diffDays === 1) return t('dueTomorrow');
  if (diffDays === -1) return lang === 'ar' ? 'متأخرة يوم' : '1 day late';
  if (diffDays < 0) return t('overdueByDays', { n: Math.abs(diffDays) });
  return `${formatDate(ts, lang)} · ${t('inDays', { n: diffDays })}`;
}

export function greetingKey(d = new Date()): 'goodMorning' | 'goodAfternoon' | 'goodEvening' {
  const h = d.getHours();
  if (h < 12) return 'goodMorning';
  if (h < 18) return 'goodAfternoon';
  return 'goodEvening';
}

export function initials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function toISODate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function bytesLabel(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function timeAgoShort(ts: number, lang: 'ar' | 'en'): string {
  const diff = Date.now() - ts;
  if (diff < 60000) return lang === 'ar' ? 'الآن' : 'now';
  if (diff < 3600000) return lang === 'ar' ? `${Math.floor(diff / 60000)} د` : `${Math.floor(diff / 60000)}m`;
  if (diff < 86400000) return lang === 'ar' ? `${Math.floor(diff / 3600000)} س` : `${Math.floor(diff / 3600000)}h`;
  return lang === 'ar' ? `${Math.floor(diff / 86400000)} ي` : `${Math.floor(diff / 86400000)}d`;
}
