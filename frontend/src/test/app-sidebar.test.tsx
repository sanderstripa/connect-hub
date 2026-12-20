import { useState } from 'react';
import AppHeader from '@/layouts/AppHeader';
import {
  MobileNavigationContext,
} from '@/layouts/MobileNavigation';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import AppSidebar from '@/layouts/AppSidebar';
import { commandPaletteStore } from '@/components/command-palette/useCommandPalette';
import { renderWithProviders } from './test-utils';
vi.mock('@/api/queries/useAllSettings', () => ({
  useAllSettings: () => ({ allSetting: { subJsonEnable: true, subClashEnable: true } }),
}));
afterEach(() => {
  localStorage.clear();
  commandPaletteStore.close();
});
function Location() {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.hash}</output>;
}
async function renderSidebar() {
  const view = renderWithProviders(
    <MemoryRouter>
      <AppHeader />
      <AppSidebar />
      <Location />
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
}

test('keeps primary desktop navigation and utilities in the shared header', async () => {
  const view = await renderSidebar();
  const header = view.container.querySelector('.app-header')!;
  expect(header.querySelector('.desktop-navigation')).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Connect.Hub' })).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Connections' })).not.toBeNull();
  expect(header.querySelectorAll('.desktop-navigation > a')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Xray Configs' })).toBeNull();
  expect(view.container.querySelector('.ant-sidebar')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Command Palette/ }));
  expect(commandPaletteStore.getSnapshot()).toBe(true);
});

test('keeps all eight Network routes under Settings', async () => {
  const view = await renderSidebar();
  fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
  const cards = view.container.querySelector('.settings-tile-grid')!;
  expect(cards.querySelectorAll('a')).toHaveLength(12);
  fireEvent.click(screen.getByRole('link', { name: 'Network' }));
  const network = view.container.querySelector('.settings-group-links')!;
  const links = Array.from(network.querySelectorAll('a'));
  expect(links.map(link => link.getAttribute('href'))).toEqual([
    '/groups', '/nodes', '/hosts', '/clean-ip', '/dns-tunnel', '/tunnels', '/outbound', '/routing',
  ]);
  for (const link of links) {
    fireEvent.click(link);
    expect(screen.getByTestId('location').textContent).toBe(link.getAttribute('href'));
    expect(link.getAttribute('aria-current')).toBe('page');
  }
  expect(view.container.querySelector('.settings-navigation')?.querySelectorAll('a')).toHaveLength(13);

});

test('opens Settings directly and keeps Xray and Logs in its internal navigation', async () => {
  const view = await renderSidebar();
  const settings = screen.getByRole('link', { name: 'Settings' });
  fireEvent.click(settings);
  expect(screen.getByTestId('location').textContent).toBe('/settings');
  expect(view.container.querySelector('.settings-navigation')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: /Network cores/ }));
  fireEvent.click(screen.getByRole('link', { name: 'DNS' }));
  expect(screen.getByTestId('location').textContent).toBe('/xray#dns');
  expect(settings.getAttribute('aria-current')).toBe('page');
  fireEvent.click(screen.getByRole('link', { name: 'Maintenance' }));
  fireEvent.click(screen.getByRole('link', { name: 'Logs' }));
  expect(screen.getByTestId('location').textContent).toBe('/logs');

});

test('mobile settings navigation retains nested routes and closes after navigation', async () => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('768'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as unknown as typeof window.matchMedia;
  function MobileShell() {
    const [open, setOpen] = useState(false);
    return (
      <MobileNavigationContext.Provider value={{ open, setOpen }}>
        <AppHeader />
        <AppSidebar />
        <Location />
      </MobileNavigationContext.Provider>
    );
  }
  try {
    const view = renderWithProviders(
      <MemoryRouter>
        <MobileShell />
      </MemoryRouter>,
    );
    await act(async () => {});
    expect(view.container.querySelector('.ant-sidebar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Navigation' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(screen.queryByRole('button', { name: 'Navigation' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Panel' }));
    const trigger = screen.getByRole('button', { name: 'Navigation' });
    fireEvent.click(trigger);
    await screen.findByRole('dialog');
    fireEvent.click(await screen.findByRole('link', { name: 'Network' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/groups'));
    fireEvent.click(screen.getByRole('link', { name: 'Hosts' }));
    expect(screen.getByTestId('location').textContent).toBe('/hosts');
    expect(screen.getByRole('button', { name: 'Navigation' }).getAttribute('aria-expanded')).toBe('false');

  } finally {
    window.matchMedia = original;
  }
});

test('toggles the shared appearance immediately and persists explicit choices', async () => {
  localStorage.setItem('connect-hub-theme-mode', 'system');
  const view = await renderSidebar();
  const toggle = screen.getByRole('button', { name: 'Appearance' });
  const wasDark = document.documentElement.dataset.mode === 'dark';
  fireEvent.click(toggle);
  expect(document.documentElement.dataset.mode).toBe(wasDark ? 'light' : 'dark');
  expect(localStorage.getItem('connect-hub-theme-mode')).toBe(wasDark ? 'light' : 'dark');
  expect(toggle.getAttribute('aria-pressed')).toBe(String(!wasDark));
  fireEvent.click(toggle);
  expect(document.documentElement.dataset.mode).toBe(wasDark ? 'dark' : 'light');
  expect(localStorage.getItem('connect-hub-theme-mode')).toBe(wasDark ? 'dark' : 'light');
  expect(screen.getByTestId('location').textContent).toBe('/');
  expect(view.container.querySelector('.header-settings-label')).toBeNull();
});

test('groups integration settings and exposes the same existing routes without duplicates', async () => {
  const view = await renderSidebar();
  fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
  const query = screen.getByRole('textbox', { name: 'Search settings' });
  fireEvent.change(query, { target: { value: 'LDAP' } });
  fireEvent.click(screen.getByRole('link', { name: 'LDAP' }));
  expect(screen.getByTestId('location').textContent).toBe('/settings#ldap');
  const nav = view.container.querySelector('.settings-group-links')!;
  const links = Array.from(nav.querySelectorAll('a')).map(link => link.getAttribute('href'));
  expect(new Set(links).size).toBe(links.length);
  for (const path of ['/settings#ldap', '/settings#external-traffic', '/settings#api', '/api-docs', '/assistant']) {
    expect(links).toContain(path);
  }
  fireEvent.click(screen.getByRole('link', { name: 'All settings' }));
  expect(view.container.querySelectorAll('.settings-tile')).toHaveLength(12);
});
