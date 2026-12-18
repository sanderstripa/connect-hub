import { useState } from 'react';
import { screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useSudokuUptime } from '@/pages/index/SudokuMonitor';
import { HttpUtil } from '@/utils';
import { renderWithProviders } from './test-utils';

function Harness() {
  const [uptime, setUptime] = useState<number | null>(null);
  useSudokuUptime(setUptime);
  return <output>{uptime ?? 'Unavailable'}</output>;
}
afterEach(() => vi.restoreAllMocks());

test('keeps live Sudoku uptime without a second dashboard update entry', async () => {
  const get = vi.spyOn(HttpUtil, 'get').mockResolvedValue({
    success: true,
    msg: '',
    obj: { state: 'running', configured: true, version: 'core-v0.7.1', uptime: 3600 },
  });
  renderWithProviders(<Harness />);
  expect(await screen.findByText('3600')).not.toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(get).toHaveBeenCalledWith('/panel/hub/api/sudoku/monitor');
});
test('does not present unavailable Sudoku uptime as actual data', async () => {
  vi.spyOn(HttpUtil, 'get').mockResolvedValue({ success: false, msg: '', obj: null });
  renderWithProviders(<Harness />);
  expect(await screen.findByText('Unavailable')).not.toBeNull();
});
