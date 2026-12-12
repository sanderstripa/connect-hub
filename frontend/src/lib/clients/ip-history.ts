export type ClientIPHistory = {
  ip: string;
  country: string;
  city: string;
  firstSeen: number;
  lastSeen: number;
};

export function normalizeClientIPHistory(value: unknown): ClientIPHistory[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const row = entry as Record<string, unknown>;
    if (typeof row.ip !== 'string' || !row.ip || typeof row.firstSeen !== 'number' ||
        typeof row.lastSeen !== 'number' || !Number.isFinite(row.firstSeen) ||
        !Number.isFinite(row.lastSeen) || row.firstSeen <= 0 || row.lastSeen < row.firstSeen) return [];
    return [{ ip: row.ip, firstSeen: row.firstSeen, lastSeen: row.lastSeen,
      country: typeof row.country === 'string' ? row.country : '',
      city: typeof row.city === 'string' ? row.city : '' }];
  }).sort((a, b) => b.lastSeen - a.lastSeen || a.ip.localeCompare(b.ip));
}
