/** ASG Notes — design system: Premium Modern Minimalist, white + calm grays + elegant red accents. */

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Theme {
  mode: 'light' | 'dark';
  isDark: boolean;
  bg: string;
  bgSoft: string;
  card: string;
  cardAlt: string;
  cardSolid: string;
  border: string;
  borderStrong: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
  accentDeep: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  codeBg: string;
  codeText: string;
  overlay: string;
  tabBar: string;
  highlight: string;
}

export const ACCENT = '#D93036';

export const light: Theme = {
  mode: 'light',
  isDark: false,
  bg: '#F6F6F8',
  bgSoft: '#FFFFFF',
  card: '#FFFFFF',
  cardAlt: '#F1F1F4',
  cardSolid: '#FFFFFF',
  border: '#EAEAEF',
  borderStrong: '#DBDBE3',
  text: '#141419',
  text2: '#5B5B66',
  text3: '#96969F',
  accent: '#D93036',
  accentDeep: '#B0242A',
  accentSoft: '#FBEDEE',
  onAccent: '#FFFFFF',
  danger: '#C92A2A',
  dangerSoft: '#FDEDED',
  success: '#1F8A4C',
  successSoft: '#E7F6ED',
  warning: '#B26205',
  warningSoft: '#FCF1E1',
  info: '#1D6FD1',
  codeBg: '#F3F3F6',
  codeText: '#3A3A44',
  overlay: 'rgba(20,20,25,0.45)',
  tabBar: 'rgba(255,255,255,0.94)',
  highlight: '#FFE380',
};

export const dark: Theme = {
  mode: 'dark',
  isDark: true,
  bg: '#0E0E12',
  bgSoft: '#15151B',
  card: '#17171E',
  cardAlt: '#1F1F28',
  cardSolid: '#1B1B23',
  border: '#27272F',
  borderStrong: '#363640',
  text: '#F2F2F5',
  text2: '#A9A9B4',
  text3: '#6D6D78',
  accent: '#FF5C61',
  accentDeep: '#E0484D',
  accentSoft: '#2B1517',
  onAccent: '#FFFFFF',
  danger: '#FF6B6B',
  dangerSoft: '#2C1416',
  success: '#4CC38A',
  successSoft: '#11251B',
  warning: '#F5A524',
  warningSoft: '#2A2013',
  info: '#5CA9F5',
  codeBg: '#101015',
  codeText: '#D6D6E0',
  overlay: 'rgba(0,0,0,0.6)',
  tabBar: 'rgba(16,16,20,0.94)',
  highlight: '#6B5A14',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 44 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

export function createTheme(mode: 'light' | 'dark'): Theme {
  return mode === 'dark' ? dark : light;
}

export const folderColors = [
  '#D93036', '#E8590C', '#F08C00', '#B88914',
  '#2F9E44', '#0CA678', '#0B7285', '#1971C2',
  '#3B5BDB', '#6741D9', '#C2255C', '#862E4C',
];

export const folderIcons = [
  'folder', 'briefcase', 'school', 'home', 'heart', 'star', 'flame',
  'bulb', 'book', 'code-slash', 'cart', 'airplane', 'restaurant', 'fitness',
  'cash', 'musical-notes', 'camera', 'medkit', 'construct', 'people',
  'chatbubbles', 'calendar', 'time', 'sparkles', 'rocket', 'gift',
  'planet', 'newspaper', 'bookmark', 'pricetags',
];

export const textColors = [
  '#D93036', '#E8590C', '#F08C00', '#2F9E44',
  '#0CA678', '#0B7285', '#1971C2', '#3B5BDB',
  '#6741D9', '#C2255C',
];

export const highlightColors = ['#FFE380', '#FFD8CC', '#D3F9D8', '#CFF4FF', '#E5D9FF', '#FCE4F5'];

export const coverColors = [
  '#D93036', '#E8590C', '#F08C00', '#2F9E44', '#0CA678',
  '#0B7285', '#1971C2', '#3B5BDB', '#6741D9', '#C2255C', '#343A40',
];

export function shadow(elevation: 1 | 2 | 3 | 4, isDark: boolean) {
  const h = [0, 3, 6, 10, 14][elevation];
  const o = isDark ? [0, 0.28, 0.4, 0.5, 0.6][elevation] : [0, 0.06, 0.08, 0.1, 0.12][elevation];
  const r = [0, 5, 10, 18, 26][elevation];
  return {
    shadowColor: isDark ? '#000000' : '#1C1C24',
    shadowOpacity: o,
    shadowRadius: r,
    shadowOffset: { width: 0, height: h },
    elevation,
  } as const;
}
