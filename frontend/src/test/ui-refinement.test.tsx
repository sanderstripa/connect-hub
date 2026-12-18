import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { expect, test, vi } from 'vitest';
import AppHeader from '@/layouts/AppHeader';
import AppSidebar from '@/layouts/AppSidebar';
import OverviewActionBar from '@/pages/index/OverviewActionBar';
import PanelUpdateModal from '@/pages/index/PanelUpdateModal';
import { Status } from '@/models/status';
import { HttpUtil } from '@/utils';
import { renderWithProviders } from './test-utils';

vi.mock('@/api/queries/useAllSettings', () => ({ useAllSettings: () => ({ allSetting: {} }) }));

test('Connections replaces separate Inbounds and Clients navigation', async () => {
  localStorage.setItem('sidebar-pinned', 'true');
  function Location() {
    return <output data-testid="current-route">{useLocation().pathname}</output>;
  }
  const view = renderWithProviders(
    <MemoryRouter initialEntries={['/']}>
      <AppHeader />
      <Location />
    </MemoryRouter>,
  );
  await act(async () => {});
  const item = screen.getByRole('link', { name: 'Connections' });
  expect(screen.queryByRole('link', { name: 'Inbounds' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Clients' })).toBeNull();
  expect(item.getAttribute('aria-haspopup')).toBeNull();
  expect(view.container.querySelector('.desktop-navigation')).not.toBeNull();
  fireEvent.click(item);
  await waitFor(() => expect(screen.getByTestId('current-route').textContent).toBe('/connections'));
  expect(screen.queryByRole('menuitem', { name: /Groups|Client List/ })).toBeNull();
  localStorage.clear();
});

test('selects Settings and opens Network when a network page is loaded directly', async () => {
  function Location() {
    return <output data-testid="group-route">{useLocation().pathname}</output>;
  }
  const view = renderWithProviders(
    <MemoryRouter initialEntries={['/hosts']}>
      <AppHeader />
      <AppSidebar />
      <Location />
    </MemoryRouter>,
  );
  await act(async () => {});
  const settings = screen.getByRole('link', { name: 'Settings' });
  const network = view.container.querySelector('.settings-network') as HTMLDetailsElement;
  expect(settings.getAttribute('aria-current')).toBe('page');
  expect(network.open).toBe(true);
  expect(screen.getByRole('link', { name: 'Hosts' }).getAttribute('aria-current')).toBe('page');
  const nodes = screen.getByRole('link', { name: 'Nodes' });
  fireEvent.click(nodes);
  expect(screen.getByTestId('group-route').textContent).toBe('/nodes');
  expect(nodes.getAttribute('aria-current')).toBe('page');
});

test('More groups existing actions, opens no server action by itself and closes with Escape', async () => {
  const handlers = Object.fromEntries(
    [
      'onStopXray',
      'onRestartXray',
      'onOpenLogs',
      'onOpenXrayLogs',
      'onOpenAmneziaWGLogs',
      'onOpenConfig',
      'onOpenBackup',
      'onOpenSystemHistory',
      'onOpenXrayMetrics',
      'onOpenPanelUpdate',
      'onOpenVersionSwitch',
    ].map((key) => [key, vi.fn()]),
  );
  renderWithProviders(
    <OverviewActionBar
      onOpenUpdates={vi.fn()}
      updateCount={0}
      status={new Status()}
      isMobile={false}
      accessLogEnable
      onStopXray={handlers.onStopXray}
      onRestartXray={handlers.onRestartXray}
      onOpenLogs={handlers.onOpenLogs}
      onOpenXrayLogs={handlers.onOpenXrayLogs}
      onOpenAmneziaWGLogs={handlers.onOpenAmneziaWGLogs}
      onOpenConfig={handlers.onOpenConfig}
      onOpenBackup={handlers.onOpenBackup}
      onOpenSystemHistory={handlers.onOpenSystemHistory}
      onOpenXrayMetrics={handlers.onOpenXrayMetrics}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  expect(await screen.findByText('Maintenance')).not.toBeNull();
  expect(screen.getByText('Diagnostics')).not.toBeNull();
  expect(Object.values(handlers).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe(
      'false',
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /Config/ }));
  expect(handlers.onOpenConfig).toHaveBeenCalledOnce();
  expect(handlers.onRestartXray).not.toHaveBeenCalled();
  expect(handlers.onStopXray).not.toHaveBeenCalled();
});

test('opening update details offers no channel switch and does not update or change settings', () => {
  const post = vi.mocked(HttpUtil.post);
  post.mockClear();
  renderWithProviders(
    <PanelUpdateModal
      info={{ currentVersion: '0.1.0-alpha.8', latestVersion: '', updateAvailable: false }}
      onClose={vi.fn()}
      onBusy={vi.fn()}
    />,
  );
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByText('Development channel')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('preserves a previously selected development channel and warns without changing it', () => {
  const post = vi.mocked(HttpUtil.post);
  post.mockClear();
  const change = vi.fn();
  renderWithProviders(
    <PanelUpdateModal
      devChannelEnable
      info={{
        channel: 'dev',
        currentVersion: 'dev+old',
        latestVersion: 'dev+new',
        updateAvailable: true,
      }}
      onClose={vi.fn()}
      onBusy={vi.fn()}
    />,
  );
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.getByText(/Dev builds track every commit/)).not.toBeNull();
  expect(change).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});
