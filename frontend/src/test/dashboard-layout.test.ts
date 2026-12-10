import { expect, it } from 'vitest';
import { parseDashboardLayout, swapDashboardWidgets } from '@/pages/index/DashboardGrid';

const defaultOrder = ['cpu', 'memory', 'keys', 'security', 'swap', 'disk', 'traffic'];

it('restores the new default and rejects malformed preferences', () => {
  for (const value of [null, 'bad', '[]', '["cpu","cpu","swap","disk","keys","traffic"]']) {
    expect(parseDashboardLayout(value)).toEqual(defaultOrder);
  }
});

it('migrates existing vital widget positions', () => {
  expect(parseDashboardLayout('["disk","memory","swap","cpu","keys","traffic"]')).toEqual([
    'disk',
    'memory',
    'keys',
    'security',
    'swap',
    'cpu',
    'traffic',
  ]);
});

it('moves Security between equally sized slots and restores the result', () => {
  const initial = parseDashboardLayout(null);
  const changed = swapDashboardWidgets(initial, 'security', 'disk');
  expect(changed).toEqual(['cpu', 'memory', 'keys', 'disk', 'swap', 'security', 'traffic']);
  expect(swapDashboardWidgets(changed, 'security', 'traffic')).toBe(changed);
  expect(parseDashboardLayout(JSON.stringify(changed))).toEqual(changed);
  expect(initial).toEqual(defaultOrder);
});
