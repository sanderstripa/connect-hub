import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it } from 'vitest';
import ResourceChart from '@/pages/index/ResourceChart';

it('renders a fixed percentage scale and places actual samples at their exact heights', () => {
  const { container } = render(<ResourceChart label="CPU" data={[{ t: 100, v: 25 }, { t: 120, v: 75 }]} />);
  for (const tick of [0, 25, 50, 75, 100]) expect(screen.getByText(tick + '%')).toBeTruthy();
  const path = container.querySelector('path[stroke]');
  expect(path?.getAttribute('d')).toMatch(/M34,60\.5 L[\d.]+,25\.5/);
  expect(container.querySelector('circle')?.getAttribute('cy')).toBe('25.5');
  fireEvent.pointerDown(screen.getByRole('img', { name: 'CPU: 75%' }), { clientX: 34 });
  expect(container.querySelector('output')?.textContent).toContain('%');
});

it('does not invent a line or latest marker when the metric has no history', () => {
  const { container } = render(<ResourceChart label="Swap" data={[]} />);
  expect(screen.getByRole('img', { name: 'Swap: —' })).toBeTruthy();
  expect(container.querySelector('path')).toBeNull();
  expect(container.querySelector('circle')).toBeNull();
});
