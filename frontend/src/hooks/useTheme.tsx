import { createContext, useContext, useLayoutEffect, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { theme as antdTheme } from 'antd';
import type { ThemeConfig } from 'antd';
import { DEFAULT_PALETTE, DARK_MEDIA_QUERY, THEME_MODE_KEY, PALETTE_KEY, SETTINGS_MENU_KEY, parsePalette, parseSettingsMenu, parseThemeMode, themeTokens, themeVariables } from '@/lib/theme-palettes';
import type { PaletteId, SettingsMenuView, ThemeMode } from '@/lib/theme-palettes';
import '@/styles/connect-brand.css';
import '@/styles/connect-density.css';
import '@/styles/connect-dark.css';
export const ACCENT_CHOICES = { graphite: '#252629' } as const;
export type AccentChoice = keyof typeof ACCENT_CHOICES;

function readPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Appearance still works for the current page if storage is blocked.
  }
}

function applyDom(palette: PaletteId, dark: boolean) {
  const root = document.documentElement;
  const mode = dark ? 'dark' : 'light';
  root.dataset.palette = palette;
  root.dataset.mode = mode;
  for (const [key, value] of Object.entries(themeVariables(palette, dark))) {
    root.style.setProperty('--' + key, value);
  }
  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('light', !dark);
  root.style.colorScheme = mode;
  const background = themeTokens(palette, dark).bg;
  root.style.backgroundColor = background;
  document.body.style.backgroundColor = background;
  let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!themeMeta) {
    themeMeta = document.createElement('meta');
    themeMeta.name = 'theme-color';
    document.head.append(themeMeta);
  }
  themeMeta.content = background;
}

export function buildAntdThemeConfig(
  dark = false,
  _legacyUltra = false,
  palette: PaletteId = DEFAULT_PALETTE,
  _accent?: string,
): ThemeConfig {
  const colors = themeTokens(palette, dark);
  const {bg,surface:card,text,secondary:muted,border,accent:primary}=colors;
  const config: ThemeConfig = {
    hashed: false, cssVar: { key: 'xui' }, algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: { fontFamily: "Inter, Segoe UI, Arial, sans-serif", fontFamilyCode: "Inter, Segoe UI, Arial, sans-serif",
      colorBgBase: bg, colorBgLayout: bg, colorBgContainer: card, colorBgElevated: colors.raised,
      colorText: text, colorTextSecondary: muted, colorTextDescription: muted, colorTextTertiary: muted, colorTextPlaceholder: muted,
      colorBorder: border, colorBorderSecondary: border, colorPrimary: primary,
      colorPrimaryHover: dark ? '#ffffff' : '#363b40', colorPrimaryActive: dark ? '#c6c9ce' : '#000000',
      colorLink: primary, colorLinkHover: colors.hover, colorTextLightSolid: '#ffffff',
      colorPrimaryBg: dark ? '#232629' : '#e9eaec', borderRadius: 12,
      controlHeight: 34, controlHeightSM: 34, controlHeightLG: 34, fontSize: 14, lineHeight: 1.54 },
    components: {
      Layout: { bodyBg: bg, headerBg: bg, footerBg: bg, siderBg: bg, headerColor: text },
      Menu: { darkItemBg: bg, darkSubMenuItemBg: bg, darkPopupBg: card, darkItemSelectedBg: '#232629', darkItemSelectedColor: '#ffffff', itemSelectedBg: dark ? '#232629' : '#e9eaec', itemSelectedColor: text },
      Button: { primaryColor: '#ffffff', primaryShadow: 'none' },
      Switch: { colorPrimary: primary, colorPrimaryHover: primary, colorTextQuaternary: border,
        trackHeight: 22, trackHeightSM: 22, trackMinWidth: 44, trackMinWidthSM: 44,
        handleSize: 18, handleSizeSM: 18, trackPadding: 2,
        innerMinMargin: 9, innerMinMarginSM: 9, innerMaxMargin: 24, innerMaxMarginSM: 24 },
      Table: { cellPaddingBlock: 8, cellPaddingBlockMD: 8, cellPaddingBlockSM: 8,
        cellPaddingInline: 12, cellPaddingInlineMD: 12, cellPaddingInlineSM: 12 },
      Card: { bodyPadding: 16, bodyPaddingSM: 16, headerPadding: 16, headerPaddingSM: 16,
        headerHeight: 50, headerHeightSM: 50 },
      Form: { itemMarginBottom: 16, verticalLabelPadding: '0 0 8px' },
      Select: { optionHeight: 34, optionSelectedColor: text,
        optionSelectedBg: dark ? '#303338' : '#e9eaec',
        optionActiveBg: dark ? '#25282c' : '#f0f1f2' },
      Pagination: { itemSize: 34, itemSizeSM: 34 },
      Statistic: { contentFontSize: 17, titleFontSize: 11 },
    },
  };
    Object.assign(config.token!, {colorBgElevated:colors.raised, colorPrimaryHover:colors.hover,
      colorPrimaryActive:colors.hover,colorPrimaryBg:colors.subtle,colorTextLightSolid:colors.foreground,
      colorLink:colors.text,colorLinkHover:colors.hover,colorBorder:colors.controlBorder,colorBorderSecondary:border,
      colorSuccess:colors.success,colorWarning:colors.warning,colorError:colors.error,colorInfo:colors.info,
      colorTextDisabled:muted,colorFillAlter:colors.raised,colorFillSecondary:colors.subtle});
    Object.assign(config.components!.Menu!, {darkItemBg:card,darkSubMenuItemBg:card,darkPopupBg:colors.raised,
      darkItemSelectedBg:colors.subtle,darkItemSelectedColor:text,itemSelectedBg:colors.subtle,itemSelectedColor:text,
      itemHoverBg:colors.subtle, darkItemColor:muted, darkItemHoverColor:text});
    Object.assign(config.components!.Layout!, {siderBg:card});
    Object.assign(config.components!.Button!, {primaryColor:colors.foreground,colorPrimary:colors.button,colorPrimaryHover:colors.buttonHover});
    config.components!.Tooltip = {colorBgSpotlight:colors.raised,colorTextLightSolid:colors.text};
    Object.assign(config.components!.Switch!, {colorPrimaryHover:colors.hover,colorTextQuaternary:colors.controlBorder});
    Object.assign(config.components!.Select!, {optionSelectedBg:colors.subtle,optionActiveBg:colors.raised});
    Object.assign(config.components!.Table!, {headerBg:colors.raised,rowHoverBg:colors.subtle,rowSelectedBg:colors.subtle});
  return config;
}
const ThemeContext = createContext<{
  isDark: boolean;
  isUltra: boolean;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
  settingsMenu: SettingsMenuView;
  setSettingsMenu: (view: SettingsMenuView) => void;
  antdThemeConfig: ThemeConfig;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState(() => parseThemeMode(readPreference(THEME_MODE_KEY) ?? window.X_UI_INITIAL_THEME ?? null));
  const [palette, setPalette] = useState(() => parsePalette(readPreference(PALETTE_KEY)));
  const [settingsMenu, setSettingsMenu] = useState(() => parseSettingsMenu(readPreference(SETTINGS_MENU_KEY) ?? window.X_UI_INITIAL_SETTINGS ?? null));
  const media = useMemo(() => window.matchMedia(DARK_MEDIA_QUERY), []);
  const [systemDark, setSystemDark] = useState(media.matches);
  const isDark = mode === 'dark' || (mode === 'system' && systemDark);
  const antdThemeConfig = useMemo(() => buildAntdThemeConfig(isDark, false, palette), [isDark, palette]);

  useEffect(() => {
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [media]);

  useLayoutEffect(() => applyDom(palette, isDark), [palette, isDark]);

  const changeMode = (next: ThemeMode) => {
    setMode(next);
    savePreference(THEME_MODE_KEY, next);
  };
  const changePalette = (next: PaletteId) => {
    setPalette(next);
    savePreference(PALETTE_KEY, next);
  };
  const changeSettingsMenu = (next: SettingsMenuView) => {
    setSettingsMenu(next);
    savePreference(SETTINGS_MENU_KEY, next);
  };

  return (
    <ThemeContext.Provider value={{ isDark, isUltra: false, mode, setMode: changeMode, palette, setPalette: changePalette, settingsMenu, setSettingsMenu: changeSettingsMenu, antdThemeConfig }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside <ThemeProvider>');
  return context;
}

export function useChartTheme() {
  const appearance = useContext(ThemeContext);
  const isDark = appearance?.isDark ?? false;
  const palette = appearance?.palette ?? DEFAULT_PALETTE;
  return { palette, colors: themeTokens(palette, isDark), isDark };
}
