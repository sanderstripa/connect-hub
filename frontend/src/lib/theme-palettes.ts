export const DEFAULT_PALETTE = 'concept-3' as const;
export const PALETTE_KEY = 'connect-hub-palette';
export const PANTONE_PALETTES = ([
  [2027, 'Aqua Splash', '14-4812', '#85CED1'],
  [2026, 'Cloud Dancer', '11-4201', '#F0EEE9'],
  [2025, 'Mocha Mousse', '17-1230', '#A47864'],
  [2024, 'Peach Fuzz', '13-1023', '#FFBE98'],
  [2023, 'Viva Magenta', '18-1750', '#BB2649'],
  [2022, 'Very Peri', '17-3938', '#6667AB'],
  [2021, 'Illuminating', '13-0647', '#F5DF4D'],
  [2021, 'Ultimate Gray', '17-5104', '#939597'],
  [2020, 'Classic Blue', '19-4052', '#0F4C81'],
  [2019, 'Living Coral', '16-1546', '#FF6F61'],
  [2018, 'Ultra Violet', '18-3838', '#5F4B8B'],
  [2017, 'Greenery', '15-0343', '#88B04B'],
  [2016, 'Rose Quartz', '13-1520', '#F7CACA'],
  [2016, 'Serenity', '15-3919', '#93A9D1'],
  [2015, 'Marsala', '18-1438', '#964F4C'],
  [2014, 'Radiant Orchid', '18-3224', '#AD5E99'],
  [2013, 'Emerald', '17-5641', '#009473'],
  [2012, 'Tangerine Tango', '17-1463', '#DD4124'],
  [2011, 'Honeysuckle', '18-2120', '#D94F70'],
  [2010, 'Turquoise', '15-5519', '#45B5AA'],
  [2009, 'Mimosa', '14-0848', '#F0C05A'],
  [2008, 'Blue Iris', '18-3943', '#5A5B9F'],
  [2007, 'Chili Pepper', '19-1557', '#9B1B30'],
  [2006, 'Sand Dollar', '13-1106', '#DECDBE'],
  [2005, 'Blue Turquoise', '15-5217', '#53B0AE'],
  [2004, 'Tigerlily', '17-1456', '#E2583E'],
  [2003, 'Aqua Sky', '14-4811', '#7BC4C4'],
  [2002, 'True Red', '19-1664', '#BF1932'],
  [2001, 'Fuchsia Rose', '17-2031', '#C74375'],
  [2000, 'Cerulean', '15-4020', '#9BB7D4'],
] as const).map(([year, name, code, color]) => ({
  id: `pantone-${year}-${code}`, year, name, code, color,
}));

export const PALETTE_IDS = [DEFAULT_PALETTE, ...PANTONE_PALETTES.map(({ id }) => id)];
export type PaletteId = string;
export const PALETTE_NAMES = { [DEFAULT_PALETTE]: 'Connect Hub' };
export const parsePalette = (value: unknown): PaletteId =>
  typeof value === 'string' && PALETTE_IDS.includes(value) ? value : DEFAULT_PALETTE;

export const SETTINGS_MENU_KEY = 'connect-hub-settings-menu';
export const SETTINGS_MENU_VIEWS = ['list', 'tiles'] as const;
export type SettingsMenuView = typeof SETTINGS_MENU_VIEWS[number];

export function parseSettingsMenu(value: string | null): SettingsMenuView {
  return value === 'tiles' ? 'tiles' : 'list';
}

export function contrast(a: string, b: string): number {
  const lum = (color: string) =>
    color.slice(1).match(/../g)!
      .map((value) => parseInt(value, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function classicTokens(dark: boolean) {
  if (dark) {
    return {
      bg: '#0B0C0E',
      surface: '#141518',
      raised: '#191A1E',
      input: '#25262A',
      border: '#2D2F34',
      text: '#F1F2F4',
      secondary: '#9CA1AA',
      accent: '#E9EAEE',
      hover: '#F1F2F4',
      foreground: '#141518',
      button: '#E9EAEE',
      buttonHover: '#F1F2F4',
      subtle: '#25262A',
      controlBorder: '#2D2F34',
      chartPrimary: '#D8FA59',
      chartSecondary: '#9CA1AA',
      chartThird: '#E9EAEE',
      success: '#D8FA59',
      warning: '#F0BB69',
      error: '#F68A97',
      info: '#9CA1AA',
    };
  }
  return {
    bg: '#DCDEE4',
    surface: '#F3F3F6',
    raised: '#F8F8FA',
    input: '#EDEEF2',
    border: '#D5D7DD',
    text: '#17181B',
    secondary: '#565A64',
    accent: '#252629',
    hover: '#45464A',
    foreground: '#FFFFFF',
    button: '#252629',
    buttonHover: '#45464A',
    subtle: '#E8E9ED',
    controlBorder: '#C7C9D0',
    chartPrimary: '#252629',
    chartSecondary: '#777C86',
    chartThird: '#748B17',
    success: '#536313',
    warning: '#82540B',
    error: '#AE3444',
    info: '#45464A',
  };
}

function mix(base: string, tint: string, amount: number): string {
  const channels = [1, 3, 5].map((offset) => {
    const from = parseInt(base.slice(offset, offset + 2), 16);
    const to = parseInt(tint.slice(offset, offset + 2), 16);
    return Math.round(from + (to - from) * amount).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

export function themeTokens(id: PaletteId = DEFAULT_PALETTE, dark = false) {
  const base = classicTokens(dark);
  const palette = PANTONE_PALETTES.find((entry) => entry.id === id);
  if (!palette) return base;

  const { color } = palette;
  const bg = mix(base.bg, color, 0.13);
  const surface = mix(base.surface, color, 0.09);
  const raised = mix(base.raised, color, 0.08);
  const input = mix(base.input, color, 0.10);
  const subtle = mix(base.subtle, color, 0.16);
  const foreground = base.foreground;
  const towardContrast = dark ? '#FFFFFF' : '#000000';
  const surfaces = [bg, surface, raised, input, subtle, foreground];
  let accent: string = color;
  for (let step = 1; step <= 20; step++) {
    if (surfaces.every((background) => contrast(accent, background) >= 4.5)) break;
    accent = mix(color, towardContrast, step / 20);
  }
  const hover = mix(accent, towardContrast, 0.15);
  return {
    ...base,
    bg, surface, raised, input, subtle, accent, hover, foreground,
    secondary: dark ? '#B2B7C0' : '#4A4E58',
    border: mix(base.border, color, 0.19),
    controlBorder: mix(base.controlBorder, color, 0.22),
    button: accent,
    buttonHover: hover,
    chartPrimary: accent,
  };
}

export function themeVariables(id: PaletteId, dark: boolean): Record<string, string> {
  const t = themeTokens(id, dark);
  return {
    'app-bg': t.bg,
    surface: t.surface,
    'surface-raised': t.raised,
    'surface-hover': t.subtle,
    border: t.border,
    'border-strong': t.controlBorder,
    'text-primary': t.text,
    'text-secondary': t.secondary,
    'text-muted': t.secondary,
    accent: t.accent,
    'accent-hover': t.hover,
    'accent-subtle': t.subtle,
    'accent-foreground': t.foreground,
    'button-bg': t.button,
    'button-hover': t.buttonHover,
    'accent-hover-foreground': dark ? t.foreground : '#FFFFFF',
    'control-bg': t.input,
    'control-border': t.controlBorder,
    'control-disabled': t.raised,
    'focus-ring': t.accent,
    'chart-primary': t.chartPrimary,
    'chart-secondary': t.chartSecondary,
    'chart-third': t.chartThird,
    'chart-grid': t.border,
    'chart-fill': t.subtle,
    'status-success': t.success,
    'status-warning': t.warning,
    'status-error': t.error,
    'status-info': t.info,
    'status-disabled': t.secondary,
    'status-error-foreground': dark ? t.foreground : '#FFFFFF',
    'connect-bg': t.bg,
    'connect-card': t.surface,
    'connect-text': t.text,
    'connect-muted': t.secondary,
    'connect-border': t.border,
  };
}
export const THEME_MODE_KEY = 'connect-hub-theme-mode';
export const THEME_MODES = ['system', 'light', 'dark'] as const;
export type ThemeMode = typeof THEME_MODES[number];
export const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export function parseThemeMode(value: string | null): ThemeMode {
  return value === 'system' || value === 'dark' ? value : 'light';
}

export function themeCSS(): string {
  return PALETTE_IDS.flatMap((id) => [false, true].map((dark) => {
    const mode = dark ? 'dark' : 'light';
    const variables = Object.entries(themeVariables(id, dark))
      .map(([key, value]) => `--${key}:${value}`)
      .join(';');
    return `html[data-mode="${mode}"][data-palette="${id}"]{${variables};background:var(--app-bg);color-scheme:${mode}}`;
  })).join('');
}
