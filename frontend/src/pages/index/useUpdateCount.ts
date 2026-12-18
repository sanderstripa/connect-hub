import { useCallback, useEffect, useState } from 'react';
import { HttpUtil } from '@/utils';
import { compareReleaseVersions, type CoreRelease } from './update-versions';
const newer = (candidate: string, installed: string) =>
  compareReleaseVersions(candidate, installed) === 1;
export function useUpdateCount(xrayVersion: string) {
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    const get = async <T>(url: string) => {
      try {
        const r = await HttpUtil.get<T>(url, undefined, { silent: true });
        return r.success ? r.obj : null;
      } catch {
        return null;
      }
    };
    const inventory = await get<{
      native: boolean;
      components: { id: string; installed: boolean; version?: string }[];
    }>('/panel/hub/api/updates/inventory');
    const [xray, sudoku, original, mtg, geofiles, system] = await Promise.all([
      get<CoreRelease[]>('/panel/api/server/getXrayVersion?details=true'),
      inventory?.native ? get<CoreRelease[]>('/panel/hub/api/updates/core/sudoku') : null,
      inventory?.native &&
      inventory.components.some((c) => c.id === 'sudoku-original' && c.installed)
        ? get<CoreRelease[]>('/panel/hub/api/updates/core/sudoku-original')
        : null,
      inventory?.native ? get<CoreRelease[]>('/panel/hub/api/updates/core/mtg') : null,
      get<{ installedVersion?: string; latestVersion?: string; installed: boolean }[]>(
        '/panel/hub/api/updates/geofiles?check=true',
      ),
      inventory?.native ? get<{ packages?: unknown[] }>('/panel/hub/api/updates/system') : null,
    ]);
    let total = Number(!!xray?.some((r) => !r.prerelease && newer(r.version, xrayVersion)));
    for (const [kind, releases] of [
      ['sudoku', sudoku],
      ['sudoku-original', original],
      ['mtg', mtg],
    ] as const) {
      const component = inventory?.components.find((c) => c.id === kind);
      if (
        component?.installed &&
        component.version &&
        releases?.some((r) => !r.prerelease && newer(r.version, component.version!))
      )
        total++;
    }
    total +=
      geofiles?.filter(
        (f) =>
          f.installed &&
          f.installedVersion &&
          f.latestVersion &&
          f.installedVersion !== f.latestVersion,
      ).length ?? 0;
    total += Number(!!system?.packages?.length);
    setCount(total);
  }, [xrayVersion]);
  useEffect(() => {
    if (!xrayVersion || xrayVersion === 'Unknown') return;
    // oxlint-disable-next-line react/set-state-in-effect -- Read release and package state from the server.
    void refresh();
    const timer = setInterval(() => void refresh(), 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [refresh, xrayVersion]);
  return { count, refresh };
}
