import { act, fireEvent, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import AppSidebar from '@/layouts/AppSidebar';
import AppearanceTab from '@/pages/settings/AppearanceTab';
import { DARK_MEDIA_QUERY, DEFAULT_PALETTE, PALETTE_KEY, SETTINGS_MENU_KEY, THEME_MODE_KEY } from '@/lib/theme-palettes';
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
    localStorage.setItem(THEME_MODE_KEY, 'system');
    renderWithProviders(<AppearanceTab />);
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

it('restores theme and palette independently and ignores the retired settings menu preference', () => {
  function renderSettings() {
    return renderWithProviders(
      <MemoryRouter initialEntries={['/settings#appearance']}>
        <AppSidebar header />
        <AppSidebar />
        <AppearanceTab />
        <Link to="/settings">Settings index</Link>
      </MemoryRouter>,
    );
  }
  try {
    const first = renderSettings();
    const settings = screen.getByRole('navigation', { name: 'Settings' });
    expect(settings.getAttribute('data-view')).toBe('list');
    localStorage.setItem(SETTINGS_MENU_KEY, 'tiles');
    expect(screen.getByRole('link', { name: /Connect Labs/ }).getAttribute('href')).toBe('/hub');
    expect(screen.queryByRole('radio', { name: 'Tiles' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Sand Dollar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
    expect(screen.getByRole('navigation', { name: 'Settings' }).getAttribute('data-view')).toBe('list');
    expect(screen.getByRole('link', { name: /Connect Labs/ }).getAttribute('href')).toBe('/hub');
    fireEvent.click(screen.getByRole('link', { name: 'Settings index' }));
    expect(screen.getByRole('navigation', { name: 'Settings' }).className).toBe('settings-tile-page');
    expect(screen.getByRole('link', { name: /Connect Labs/ }).getAttribute('href')).toBe('/hub');
    first.unmount();

    renderSettings();
    expect((screen.getByRole('radio', { name: 'Dark' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('radio', { name: 'Tiles' })).toBeNull();
    expect((screen.getByRole('radio', { name: /Sand Dollar/ }) as HTMLInputElement).checked).toBe(true);
    expect(document.documentElement.dataset.palette).toBe('pantone-2006-13-1106');
  } finally {
    for (const key of [PALETTE_KEY, SETTINGS_MENU_KEY, THEME_MODE_KEY]) localStorage.removeItem(key);
  }
});
