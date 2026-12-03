import type { CSSProperties, ReactNode } from 'react';
import { CheckOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import {
  DEFAULT_PALETTE,
  PALETTE_NAMES,
  PANTONE_PALETTES,
  SETTINGS_MENU_VIEWS,
  themeTokens,
} from '@/lib/theme-palettes';
import './AppearanceTab.css';

function Preview({ dark, palette = DEFAULT_PALETTE, tiles = false }: { dark: boolean; palette?: string; tiles?: boolean }) {
  const tokens = themeTokens(palette, dark);
  const style = {
    '--preview-bg': tokens.bg,
    '--preview-surface': tokens.surface,
    '--preview-line': tokens.border,
    '--preview-ink': tokens.text,
    '--preview-accent': tokens.accent,
  } as CSSProperties;
  return (
    <span className="appearance-preview" data-layout={tiles ? 'tiles' : 'list'} style={style} aria-hidden="true">
      <span className="appearance-preview-header"><b>Connect.Hub</b><i /><i /></span>
      <span className="appearance-preview-body">
        {tiles
          ? Array.from({ length: 6 }, (_, index) => <i key={index} />)
          : <><span className="appearance-preview-sidebar"><i /><i /><i /><i /></span><span className="appearance-preview-content"><i /><i /><i /></span></>}
      </span>
    </span>
  );
}

function Choice({ group, checked, onChange, children }: {
  group: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="appearance-choice">
      <input type="radio" name={group} checked={checked} onChange={onChange} />
      {children}
      <CheckOutlined className="appearance-check" aria-hidden="true" />
    </label>
  );
}

export default function AppearanceTab() {
  const { t } = useTranslation();
  const { isDark, setMode, settingsMenu, setSettingsMenu, palette, setPalette } = useTheme();
  return (
    <div className="appearance-settings">
      <h1>{t('pages.settings.appearance', { defaultValue: 'Appearance' })}</h1>
      <fieldset>
        <legend>{t('pages.settings.appearanceMode', { defaultValue: 'Appearance mode' })}</legend>
        <div className="appearance-options">
          {(['light', 'dark'] as const).map((mode) => (
            <Choice key={mode} group="appearance-mode" checked={isDark === (mode === 'dark')} onChange={() => setMode(mode)}>
              <Preview dark={mode === 'dark'} palette={palette} />
              <span className="appearance-label">
                {mode === 'dark' ? <MoonOutlined aria-hidden /> : <SunOutlined aria-hidden />}
                {mode === 'dark' ? t('pages.settings.themeDark', { defaultValue: 'Dark' }) : t('pages.settings.themeLight', { defaultValue: 'Light' })}
              </span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('pages.settings.settingsMenuView', { defaultValue: 'Settings menu view' })}</legend>
        <div className="appearance-options">
          {SETTINGS_MENU_VIEWS.map((view) => (
            <Choice key={view} group="settings-menu-view" checked={settingsMenu === view} onChange={() => setSettingsMenu(view)}>
              <Preview dark={isDark} palette={palette} tiles={view === 'tiles'} />
              <span className="appearance-label">
                {view === 'list' ? t('pages.settings.settingsMenuList', { defaultValue: 'List' }) : t('pages.settings.settingsMenuTiles', { defaultValue: 'Tiles' })}
              </span>
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('pages.settings.colorTheme', { defaultValue: 'Color theme' })}</legend>
        <h2>{t('pages.settings.standardThemes', { defaultValue: 'Standard themes' })}</h2>
        <div className="appearance-palette-grid">
          <Choice group="color-theme" checked={palette === DEFAULT_PALETTE} onChange={() => setPalette(DEFAULT_PALETTE)}>
            <Preview dark={isDark} />
            <strong className="appearance-label">{PALETTE_NAMES[DEFAULT_PALETTE]}</strong>
          </Choice>
        </div>
        <h2>Pantone Color of the Year</h2>
        <div className="appearance-palette-grid">
          {PANTONE_PALETTES.map(({ id, year, name, code, color }) => (
            <Choice key={id} group="color-theme" checked={palette === id} onChange={() => setPalette(id)}>
              <span className="appearance-swatch" style={{ backgroundColor: color }} aria-hidden="true">
                <Preview dark={isDark} palette={id} />
              </span>
              <span className="appearance-palette-label"><strong>{name}</strong><span>{year} · {code}</span></span>
            </Choice>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
