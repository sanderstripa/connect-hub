import { act, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import AppSidebar from '@/layouts/AppSidebar';
import AppearanceTab from '@/pages/settings/AppearanceTab';
import { DARK_MEDIA_QUERY, DEFAULT_PALETTE, PALETTE_KEY, THEME_MODE_KEY } from '@/lib/theme-palettes';
import { renderWithProviders } from './test-utils';

vi.mock('@/api/queries/useAllSettings', () => ({ useAllSettings: () => ({ allSetting: {} }) }));

it('uses the approved appearance with legacy browser preferences', () => {
  localStorage.setItem(PALETTE_KEY, 'graphite-sage');
  localStorage.setItem('dark-mode', 'true');
  renderWithProviders(
    <MemoryRouter initialEntries={['/settings#appearance']}>
      <AppSidebar />
    </MemoryRouter>,
  );
  expect(document.documentElement.dataset.palette).toBe(DEFAULT_PALETTE);
  expect(document.documentElement.dataset.mode).toBe('light');
  expect(screen.queryByRole('button', { name: 'Theme' })).toBeNull();
  const appearanceLink = screen.getByRole('link', { name: 'Appearance' });
  expect(appearanceLink.isConnected).toBe(true);
  for (let element: HTMLElement | null = appearanceLink; element; element = element.parentElement) {
    const style = window.getComputedStyle(element);
    expect(element.hidden).toBe(false);
    expect(style.display).not.toBe('none');
    expect(style.visibility).not.toBe('hidden');
    expect(style.visibility).not.toBe('collapse');
    expect(style.opacity).not.toBe('0');
  }
  localStorage.removeItem(PALETTE_KEY);
  localStorage.removeItem('dark-mode');
});

it('follows changes to the system appearance until an explicit mode is selected', () => {
  const matchMedia = window.matchMedia.bind(window);
  const preference = Object.assign(new EventTarget(), {
    matches: false,
    media: DARK_MEDIA_QUERY,
  });
  const spy = vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === DARK_MEDIA_QUERY ? (preference as MediaQueryList) : matchMedia(query),
  );
  function changeSystemMode(matches: boolean) {
    act(() => {
      preference.matches = matches;
      preference.dispatchEvent(Object.assign(new Event('change'), { matches }));
    });
  }

  try {
    renderWithProviders(<AppearanceTab />);
    fireEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(localStorage.getItem(THEME_MODE_KEY)).toBe('system');
    expect(document.documentElement.dataset.mode).toBe('light');
    changeSystemMode(true);
    expect(document.documentElement.dataset.mode).toBe('dark');

    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    changeSystemMode(false);
    changeSystemMode(true);
    expect(localStorage.getItem(THEME_MODE_KEY)).toBe('light');
    expect(document.documentElement.dataset.mode).toBe('light');
  } finally {
    spy.mockRestore();
    localStorage.removeItem(THEME_MODE_KEY);
  }
});
