import { useQuery } from '@tanstack/react-query';
import { HttpUtil } from '@/utils';

export const securityPath = '/settings#ssh-security';
export type Period = '24h' | '7d' | '30d' | 'all';
export const periods: Period[] = ['24h', '7d', '30d', 'all'];
export type Point = { at: number; count: number };
type State = 'active' | 'stopped' | 'missing' | 'unconfigured' | 'unavailable';
export type Fail2ban = {
  state: State;
  service: State;
  installed: boolean | null;
  current: number | null;
  jails: { name: string; banTime: string }[] | null;
};
type Overview = {
  available: boolean;
  timeZone: string;
  day: number | null;
  change: number | null;
  previousDay: number | null;
  bannedDay: number | null;
  last: number;
  fail2ban: Fail2ban;
  chart: Point[] | null;
};
type IPRow = {
  ip: string;
  country: string;
  info?: {
    city?: string;
    region?: string;
    timeZone?: string;
    asn?: number;
    organization?: string;
    network?: string;
  };
  count: number;
  first: number;
  last: number;
  blocked: boolean | null;
};
type Details = {
  stats: Omit<Overview, 'chart'> & {
    start: number;
    week: number | null;
    month: number | null;
    total: number | null;
    unique: number | null;
    banned: number | null;
    countries: { code: string; ips: number; attempts: number }[] | null;
  };
  chart: Point[] | null;
  rows: IPRow[];
  totalRows: number;
  page: number;
  pageSize: number;
};
export type Filters = {
  period: Period;
  tablePeriod: Period;
  ip: string;
  sort: string;
  blocked: string;
  page: number;
};

function useMonitor<T>(params: object) {
  return useQuery({
    queryKey: ['ssh-security', params],
    queryFn: async ({ signal }) => {
      const result = await HttpUtil.get<T>('/panel/hub/api/security', params, {
        signal,
        silent: true,
      });
      if (!result.success || !result.obj) throw new Error('SSH monitoring unavailable');
      return result.obj;
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}

export function useSecurityOverview() {
  return useMonitor<Overview>({ mode: 'overview' });
}

export function useSecurityDetails(filters: Filters) {
  return useMonitor<Details>(filters);
}

export function dateFormatter(
  language: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
) {
  try {
    return new Intl.DateTimeFormat(language, { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' });
  }
}
