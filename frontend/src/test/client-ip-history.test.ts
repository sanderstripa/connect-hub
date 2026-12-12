import { expect, it } from 'vitest';
import { normalizeClientIPHistory } from '@/lib/clients/ip-history';

it('sorts actual observations and rejects missing or invalid timestamps', () => {
  expect(normalizeClientIPHistory([
    { ip: '192.0.2.1', firstSeen: 100, lastSeen: 150 },
    { ip: '2001:db8::1', firstSeen: 120, lastSeen: 200, country: 'DE', city: 'Berlin' },
    { ip: '192.0.2.2', firstSeen: 200, lastSeen: 100 },
    '192.0.2.3',
  ])).toEqual([
    { ip: '2001:db8::1', firstSeen: 120, lastSeen: 200, country: 'DE', city: 'Berlin' },
    { ip: '192.0.2.1', firstSeen: 100, lastSeen: 150, country: '', city: '' },
  ]);
});
