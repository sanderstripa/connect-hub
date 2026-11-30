import { expect, it } from 'vitest';
import { parseDashboardLayout, swapDashboardWidgets } from '@/pages/index/DashboardGrid';

it('restores the approved default and rejects missing, duplicated or wrong-size slots', () => {
  const original = ['cpu', 'memory', 'swap', 'disk', 'keys', 'traffic'];
  for (const value of [null, 'bad', '[]', '["cpu","cpu","swap","disk","keys","traffic"]', '["keys","memory","swap","disk","cpu","traffic"]']) {
    expect(parseDashboardLayout(value)).toEqual(original);
  }
});

it('swaps only equal-size slots and preserves the saved permutation', () => {
  const initial = parseDashboardLayout(null);
  const changed = swapDashboardWidgets(initial, 'cpu', 'disk');
  expect(changed).toEqual(['disk', 'memory', 'swap', 'cpu', 'keys', 'traffic']);
  expect(swapDashboardWidgets(changed, 'cpu', 'keys')).toBe(changed);
  const wide = swapDashboardWidgets(changed, 'keys', 'traffic');
  expect(parseDashboardLayout(JSON.stringify(wide))).toEqual(wide);
  expect(initial).toEqual(['cpu', 'memory', 'swap', 'disk', 'keys', 'traffic']);
});
