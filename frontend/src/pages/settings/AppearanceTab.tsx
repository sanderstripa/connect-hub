import { Card, Radio } from 'antd';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { DEFAULT_PALETTE, PALETTE_NAMES, PANTONE_PALETTES, SETTINGS_MENU_VIEWS } from '@/lib/theme-palettes';
import './AppearanceTab.css';

export default function AppearanceTab() {
  const { t } = useTranslation();
  const { isDark, setMode, settingsMenu, setSettingsMenu, palette, setPalette } = useTheme();
  const title = t('pages.settings.appearance', { defaultValue: 'Appearance' });

  return (
    <Card title={title} className="appearance-settings">
      <fieldset>
        <legend>{t('pages.settings.appearanceMode', { defaultValue: 'Appearance mode' })}</legend>
        <Radio.Group
          name="appearance-mode"
          value={isDark ? 'dark' : 'light'}
          options={[
            { value: 'light', label: t('pages.settings.themeLight', { defaultValue: 'Light' }) },
            { value: 'dark', label: t('pages.settings.themeDark', { defaultValue: 'Dark' }) },
          ]}
          onChange={({ target }) => setMode(target.value)}
        />
      </fieldset>
      <fieldset>
        <legend>{t('pages.settings.settingsMenuView', { defaultValue: 'Settings menu view' })}</legend>
        <Radio.Group
          name="settings-menu-view"
          value={settingsMenu}
          options={SETTINGS_MENU_VIEWS.map((value) => ({
            value,
            label: value === 'list'
              ? t('pages.settings.settingsMenuList', { defaultValue: 'List' })
              : t('pages.settings.settingsMenuTiles', { defaultValue: 'Tiles' }),
          }))}
          onChange={({ target }) => setSettingsMenu(target.value)}
        />
      </fieldset>
      <fieldset>
        <legend>{t('pages.settings.colorTheme', { defaultValue: 'Color theme' })}</legend>
        <Radio.Group className="appearance-palettes" name="color-theme" value={palette} onChange={({ target }) => setPalette(target.value)}>
          <Radio className="appearance-classic" value={DEFAULT_PALETTE}>{PALETTE_NAMES[DEFAULT_PALETTE]}</Radio>
          <h3>Pantone Color of the Year</h3>
          <div className="appearance-palette-grid">
            {PANTONE_PALETTES.map(({ id, year, name, code, color }) => (
              <Radio key={id} value={id}>
                <span className="appearance-swatch" style={{ backgroundColor: color }} aria-hidden />
                <span className="appearance-swatch-label">
                  <strong>{name}</strong>
                  <span>{year} · {code}</span>
                </span>
              </Radio>
            ))}
          </div>
        </Radio.Group>
      </fieldset>
    </Card>
  );
}
