import { expect, it } from 'vitest';
import { contrast, DEFAULT_PALETTE, parsePalette, PANTONE_PALETTES, themeCSS, themeTokens } from '@/lib/theme-palettes';

it('ignores saved legacy appearance options and uses concept 3.0 colors', () => {
  expect(parsePalette('forest')).toBe(DEFAULT_PALETTE);
  expect(themeTokens('forest', true)).toEqual(themeTokens(DEFAULT_PALETTE, true));
  expect(themeTokens()).toMatchObject({
    bg: '#DCDEE4', surface: '#F3F3F6', text: '#17181B', accent: '#252629',
  });
  expect(themeCSS()).toContain(`data-palette="${DEFAULT_PALETTE}"`);
});

it('keeps text and button labels readable', () => {
  for (const dark of [false, true]) {
    const { bg, text, surface, secondary, button, foreground } = themeTokens(DEFAULT_PALETTE, dark);
    expect(contrast(bg, text)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(surface, secondary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(button, foreground)).toBeGreaterThanOrEqual(4.5);
  }
});

it('has 30 distinct Pantone options with readable accents and preserved status colors in both modes', () => {
  expect(PANTONE_PALETTES).toHaveLength(30);
  expect(new Set(PANTONE_PALETTES.map(({ id }) => id)).size).toBe(30);
  expect(PANTONE_PALETTES.map(({ year }) => year)).toEqual(
    PANTONE_PALETTES.map(({ year }) => year).sort((a, b) => b - a),
  );
  for (const { id } of PANTONE_PALETTES) {
    expect(parsePalette(id)).toBe(id);
    for (const dark of [false, true]) {
      const colors = themeTokens(id, dark);
      const base = themeTokens(DEFAULT_PALETTE, dark);
      for (const surface of [colors.bg, colors.surface, colors.raised, colors.input, colors.subtle]) {
        expect(contrast(colors.text, surface), id).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.secondary, surface), id).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.accent, surface), id).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(colors.button, colors.foreground), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.buttonHover, colors.foreground), id).toBeGreaterThanOrEqual(4.5);
      expect(colors).toMatchObject({ success: base.success, warning: base.warning, error: base.error, info: base.info });
    }
  }
});
