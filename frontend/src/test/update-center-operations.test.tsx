import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { HttpUtil, Msg } from '@/utils';
import { renderWithProviders } from './test-utils';
import SystemUpdatesSection from '@/pages/index/SystemUpdatesSection';
import UpdateCenter from '@/pages/index/UpdateCenter';
import { Status } from '@/models/status';

afterEach(() => vi.restoreAllMocks());

test('system section has no duplicate check and disables empty updates', async () => {
  vi.spyOn(HttpUtil, 'get').mockResolvedValue(new Msg(true, '', { state: 'idle' }));
  const post = vi
    .spyOn(HttpUtil, 'post')
    .mockResolvedValue(new Msg(true, '', { state: 'started' }));
  renderWithProviders(<SystemUpdatesSection rebootRequired={false} onRefresh={vi.fn()} />);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Check all' })).toBeNull());
  expect(
    (screen.getByRole('button', { name: 'Install security updates' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(post).not.toHaveBeenCalled();
});

test('unifies rows and shows only a real newer update action', async () => {
  vi.spyOn(HttpUtil, 'get').mockImplementation(async (url) => {
    if (url.endsWith('/inventory'))
      return new Msg(true, '', {
        native: true,
        os: { ID: 'debian', PRETTY_NAME: 'Debian 13' },
        architecture: 'amd64',
        kernel: '6.12',
        components: [
          { id: 'mtg', installed: true, version: '1.17.0' },
          { id: 'sudoku', installed: true, version: 'core-v0.7.1' },
          { id: 'sudoku-original', installed: false },
        ],
      });
    if (url.endsWith('/core/mtg'))
      return new Msg(true, '', [
        { version: 'v1.17.0', prerelease: false },
        { version: 'v1.16.0', prerelease: false },
      ]);
    if (url.endsWith('/core/sudoku'))
      return new Msg(true, '', [
        { version: 'core-v0.7.2', prerelease: false },
        { version: 'core-v0.7.0', prerelease: false },
      ]);
    if (url.endsWith('/original-release')) return new Msg(true, '', { latest: 'v0.5.2-2' });
    if (url.endsWith('/system')) return new Msg(true, '', { state: 'idle', packages: [] });
    if (url.includes('geofiles')) return new Msg(true, '', []);
    if (url.includes('getPanelUpdateInfo'))
      return new Msg(true, '', {
        currentVersion: '1.2.7',
        latestVersion: '1.2.7',
        updateAvailable: false,
      });
    if (url.includes('getXrayVersion')) return new Msg(true, '', []);
    return new Msg(true, '', { state: 'idle' });
  });
  const post = vi.spyOn(HttpUtil, 'post');
  renderWithProviders(
    <UpdateCenter
      target="all"
      status={new Status()}
      info={{ currentVersion: '1.2.7', latestVersion: '1.2.7', updateAvailable: false }}
      devChannelEnable={false}
      onInfo={vi.fn()}
      onClose={vi.fn()}
      onBusy={vi.fn()}
    />,
  );
  await screen.findByText('core-v0.7.2');
  expect(screen.getAllByRole('button', { name: /Check all/ })).toHaveLength(1);
  expect(screen.queryByText('All versions')).toBeNull();
  expect(screen.queryByText('Xray Core / GeoFiles / GeoData')).toBeNull();
  fireEvent.click(screen.getByText('MTG / MTProto'));
  expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  fireEvent.click(screen.getByText('Sudoku Connect'));
  expect(await screen.findByRole('button', { name: 'Update' })).not.toBeNull();
  expect(screen.queryByText('core-v0.7.0')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('failed panel release check overrides historic successful update job', async () => {
  vi.spyOn(HttpUtil, 'get').mockImplementation(async (url) => {
    if (url.includes('getPanelUpdateInfo')) return new Msg(false, '', undefined);
    if (url.includes('getUpdateStatus')) return new Msg(true, '', { runId: 'old', state: 'success' });
    return new Msg(false, '', undefined);
  });
  renderWithProviders(
    <UpdateCenter
      target="all"
      status={new Status()}
      info={{ currentVersion: '1.2.9', latestVersion: '', updateAvailable: false }}
      devChannelEnable={false}
      onInfo={vi.fn()}
      onClose={vi.fn()}
      onBusy={vi.fn()}
    />,
  );
  await waitFor(() => {
    const row = Array.from(document.querySelectorAll('.uc-row')).find((element) => element.textContent?.includes('Connect Hub'));
    expect(row?.querySelector('.uc-state')?.getAttribute('data-state')).toBe('error');
  });
});
