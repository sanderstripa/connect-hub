import { useEffect } from 'react';
import { HttpUtil } from '@/utils';

type State = {
  state: string;
  configured: boolean;
  version: string;
  originalVersion?: string;
  uptime?: number;
};
export function useSudokuUptime(onUptimeChange: (seconds: number | null) => void) {
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const r = await HttpUtil.get<State>('/panel/hub/api/sudoku/monitor');
        if (active) {
          const next = r.success ? (r.obj ?? undefined) : undefined;
          onUptimeChange?.(
            next?.state === 'running' && typeof next.uptime === 'number' ? next.uptime : null,
          );
        }
      } catch {
        if (active) {
          onUptimeChange?.(null);
        }
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onUptimeChange]);
}
