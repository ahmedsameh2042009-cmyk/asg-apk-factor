import type { Block, Lang, Template } from '../types';
import { translate } from '../i18n';

let seq = 0;
function b(type: Block['type'], text: string, checked = false): Block {
  return { id: `b_tpl_${++seq}`, type, text, ...(type === 'todo' ? { checked } : {}) };
}

export interface TemplateDef {
  id: string;
  icon: string;
  nameKey: 'tplMeeting' | 'tplJournal' | 'tplProject' | 'tplBook' | 'tplCornell' | 'tplTravel' | 'tplTodo' | 'tplBrainstorm';
  descKey: 'tplMeetingDesc' | 'tplJournalDesc' | 'tplProjectDesc' | 'tplBookDesc' | 'tplCornellDesc' | 'tplTravelDesc' | 'tplTodoDesc' | 'tplBrainstormDesc';
  build: (lang: Lang) => Block[];
}

export const BUILTIN_TEMPLATES: TemplateDef[] = [
  {
    id: 'tpl_meeting',
    icon: 'people',
    nameKey: 'tplMeeting',
    descKey: 'tplMeetingDesc',
    build: (l) => [
      b('p', l === 'ar' ? 'التاريخ: ' : 'Date: ' + '' ),
      b('h2', l === 'ar' ? 'الحضور' : 'Attendees'),
      b('bullets', l === 'ar' ? 'الاسم — الدور' : 'Name — role'),
      b('h2', l === 'ar' ? 'جدول الأعمال' : 'Agenda'),
      b('numbers', l === 'ar' ? 'البند الأول' : 'First item'),
      b('h2', l === 'ar' ? 'القرارات' : 'Decisions'),
      b('bullets', l === 'ar' ? 'القرار — المسؤول' : 'Decision — owner'),
      b('h2', l === 'ar' ? 'المهام والمتابعة' : 'Follow-ups'),
      b('todo', l === 'ar' ? 'مهمة متابعة ومسؤولها' : 'Follow-up task with owner'),
      b('divider', ''),
      b('quote', l === 'ar' ? 'ملاحظات إضافية' : 'Additional notes'),
    ],
  },
  {
    id: 'tpl_journal',
    icon: 'book',
    nameKey: 'tplJournal',
    descKey: 'tplJournalDesc',
    build: (l) => [
      b('h2', l === 'ar' ? 'كيف كان يومي؟' : 'How was my day?'),
      b('p', ''),
      b('h2', l === 'ar' ? 'ثلاثة أشياء أتقدير لها' : 'Three things I am grateful for'),
      b('numbers', ''),
      b('h2', l === 'ar' ? 'أهم ما تعلمته' : 'What I learned'),
      b('p', ''),
      b('h2', l === 'ar' ? 'غداً سأركّز على' : 'Tomorrow I will focus on'),
      b('todo', l === 'ar' ? 'أهم أولوية' : 'Top priority', true),
    ],
  },
  {
    id: 'tpl_project',
    icon: 'rocket',
    nameKey: 'tplProject',
    descKey: 'tplProjectDesc',
    build: (l) => [
      b('h2', l === 'ar' ? 'الهدف' : 'Goal'),
      b('p', l === 'ar' ? 'ما النتيجة المرجوّة؟' : 'What outcome are we aiming for?'),
      b('h2', l === 'ar' ? 'المعايير' : 'Success criteria'),
      b('bullets', ''),
      b('h2', l === 'ar' ? 'المراحل' : 'Milestones'),
      b('todo', l === 'ar' ? 'المرحلة 1' : 'Milestone 1'),
      b('todo', l === 'ar' ? 'المرحلة 2' : 'Milestone 2'),
      b('h2', l === 'ar' ? 'المخاطر' : 'Risks & mitigation'),
      b('table', ''),
      b('h2', l === 'ar' ? 'الميزانية' : 'Budget'),
      b('p', ''),
    ],
  },
  {
    id: 'tpl_book',
    icon: 'book',
    nameKey: 'tplBook',
    descKey: 'tplBookDesc',
    build: (l) => [
      b('p', l === 'ar' ? 'المؤلف: ' : 'Author: '),
      b('h2', l === 'ar' ? 'الملخص في سطور' : 'Summary in a few lines'),
      b('p', ''),
      b('h2', l === 'ar' ? 'اقتباسات مؤثرة' : 'Quotes that struck me'),
      b('quote', l === 'ar' ? '«اقتباس»' : '“Quote”'),
      b('h2', l === 'ar' ? 'أهم الأفكار' : 'Key ideas'),
      b('bullets', ''),
      b('h2', l === 'ar' ? 'ماذا سأطبّق؟' : 'What I will apply'),
      b('todo', ''),
    ],
  },
  {
    id: 'tpl_cornell',
    icon: 'school',
    nameKey: 'tplCornell',
    descKey: 'tplCornellDesc',
    build: (l) => [
      b('h2', l === 'ar' ? 'الأسئلة والكلمات المفتاحية' : 'Cues & keywords'),
      b('bullets', ''),
      b('h2', l === 'ar' ? 'الملاحظات' : 'Notes'),
      b('p', ''),
      b('h2', l === 'ar' ? 'الملخص' : 'Summary'),
      b('p', l === 'ar' ? 'لخّص الصفحة في جملتين.' : 'Summarize this page in two sentences.'),
    ],
  },
  {
    id: 'tpl_travel',
    icon: 'airplane',
    nameKey: 'tplTravel',
    descKey: 'tplTravelDesc',
    build: (l) => [
      b('h2', l === 'ar' ? 'الوجهة والتواريخ' : 'Destination & dates'),
      b('p', ''),
      b('h2', l === 'ar' ? 'البرنامج' : 'Itinerary'),
      b('table', ''),
      b('h2', l === 'ar' ? 'قائمة الحقيبة' : 'Packing list'),
      b('todo', l === 'ar' ? 'جواز السفر' : 'Passport'),
      b('todo', l === 'ar' ? 'الشاحن والأجهزة' : 'Chargers & adapters'),
      b('h2', l === 'ar' ? 'الميزانية' : 'Budget'),
      b('p', ''),
    ],
  },
  {
    id: 'tpl_todo',
    icon: 'checkbox',
    nameKey: 'tplTodo',
    descKey: 'tplTodoDesc',
    build: (l) => [
      b('todo', l === 'ar' ? 'مهمة عاجلة' : 'Urgent task'),
      b('todo', l === 'ar' ? 'مهمة مهمة' : 'Important task'),
      b('todo', l === 'ar' ? 'مهمة يمكن تأجيلها' : 'Can wait'),
      b('divider', ''),
      b('p', l === 'ar' ? 'ملاحظة: رتّب المهام حسب الأولوية.' : 'Tip: order tasks by priority.'),
    ],
  },
  {
    id: 'tpl_brainstorm',
    icon: 'sparkles',
    nameKey: 'tplBrainstorm',
    descKey: 'tplBrainstormDesc',
    build: (l) => [
      b('h2', l === 'ar' ? 'الموضوع' : 'Topic'),
      b('p', ''),
      b('h2', l === 'ar' ? 'أفكار خام' : 'Raw ideas (no filtering)'),
      b('bullets', ''),
      b('bullets', ''),
      b('h2', l === 'ar' ? 'التجميع' : 'Clusters'),
      b('p', l === 'ar' ? 'ضع كل فكرة تحت مجموعة مناسبة.' : 'Group ideas into themes.'),
      b('h2', l === 'ar' ? 'أفضل 3 أفكار' : 'Top 3 ideas'),
      b('numbers', ''),
    ],
  },
];

export function instantiateBuiltinTemplates(lang: Lang): Template[] {
  return BUILTIN_TEMPLATES.map((t) => ({
    id: t.id,
    name: translate(lang, t.nameKey),
    description: translate(lang, t.descKey),
    icon: t.icon,
    blocks: t.build(lang),
    builtin: true,
    createdAt: 0,
  }));
}

export function templateFromDef(def: TemplateDef, lang: Lang): Template {
  return {
    id: def.id,
    name: translate(lang, def.nameKey),
    description: translate(lang, def.descKey),
    icon: def.icon,
    blocks: def.build(lang),
    builtin: true,
    createdAt: 0,
  };
}

/** Default table block (3x3). */
export function tableBlock(rows = 3, cols = 3): Block {
  const grid: string[][] = [];
  for (let r = 0; r < rows; r++) {
    grid.push(new Array(cols).fill(''));
  }
  return { id: `b_tbl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, type: 'table', text: '', meta: { rows: grid } };
}
