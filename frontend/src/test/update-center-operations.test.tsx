import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { HttpUtil, Msg } from '@/utils';
import { renderWithProviders } from './test-utils';
import SystemUpdatesSection from '@/pages/index/SystemUpdatesSection';
import CoreUpdateSection from '@/pages/index/CoreUpdateSection';

afterEach(() => vi.restoreAllMocks());

test('starts the fixed system check using the JSON protocol', async () => {
  vi.spyOn(HttpUtil, 'get').mockResolvedValue(new Msg(true, '', { state: 'idle' }));
  const post = vi.spyOn(HttpUtil, 'post').mockResolvedValue(new Msg(true, '', { state: 'started' }));
  renderWithProviders(<SystemUpdatesSection rebootRequired={false} onRefresh={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Check all' }));
  await waitFor(() => expect(post).toHaveBeenCalledWith('/panel/hub/api/updates/system', { action: 'check', confirm: false }, { headers: { 'Content-Type': 'application/json' } }));
});

test('does not offer reinstalling the current MTG release', async () => {
  vi.spyOn(HttpUtil, 'get').mockImplementation(async url => url.includes('core-status') ?
    new Msg(true,'',{state:'idle'}) : new Msg(true,'',[{version:'v1.17.0',prerelease:false}]));
  renderWithProviders(<CoreUpdateSection kind="mtg" installed="1.17.0" open />);
  const button = await screen.findByRole('button',{name:'Update'});
  expect((button as HTMLButtonElement).disabled).toBe(true);
});
