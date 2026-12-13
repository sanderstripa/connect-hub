import { useEffect, useState } from 'react';
import { Alert, Button, Empty, Modal, Spin, Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import { HttpUtil } from '@/utils';
import './VersionModal.css';

type State = { state: string; configured: boolean; version: string; originalVersion?: string; uptime?: number };
type Release = {
  version: string;
  name: string;
  url: string;
  published: string;
  prerelease: boolean;
};
export default function SudokuMonitor({ compact = false, onUptimeChange, onOpenUpdates }: { compact?: boolean; onUptimeChange?: (seconds: number | null) => void; onOpenUpdates: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>();
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const r = await HttpUtil.get<State>('/panel/hub/api/sudoku/monitor');
        if (active) {
          const next = r.success ? (r.obj ?? undefined) : undefined;
          setState(next);
          onUptimeChange?.(next?.state === 'running' && typeof next.uptime === 'number' ? next.uptime : null);
        }
      } catch {
        if (active) {
          setState(undefined);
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
  const stateKey =
    state?.state === 'running'
      ? 'xrayStatusRunning'
      : state?.state === 'error'
        ? 'xrayStatusError'
        : state
          ? 'xrayStatusStop'
          : 'xrayStatusUnknown';
  const version = state?.version?.replace(compact ? /^core-v?/ : /^core-/, '');
  return (
      <span
        className="ov-state ov-sudoku-state"
        data-state={state?.state}
        title={t(`pages.index.${stateKey}`)}
      >
        <span aria-label={`Sudoku: ${t(`pages.index.${stateKey}`)}`}>Sudoku</span>
        <button
          type="button"
          className="ov-state-version"
          onClick={onOpenUpdates}
          aria-label={t('pages.index.sudokuUpdates')}
        >
          {version || t('pages.index.xrayStatusUnknown')}
        </button>
      </span>
    );
}

export function SudokuUpdateSection({ open, canUpdate = false }: { open: boolean; canUpdate?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>();
  const [releases, setReleases] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [all, setAll] = useState(false);
  const [original, setOriginal] = useState<string>();
  const [verified, setVerified] = useState<string[]>([]);
  const [operation, setOperation] = useState<{ state: string; component?: string; error?: string }>();
  const [starting, setStarting] = useState(false);
  const [modal, contextHolder] = Modal.useModal();
  useEffect(() => {
    if (!open) return;
    let active = true;
    void HttpUtil.get<State>('/panel/hub/api/sudoku/monitor').then(r => {
      if (active && r.success) setState(r.obj ?? undefined);
    });
    return () => { active = false; };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      try {
        const r = await HttpUtil.get<Release[]>('/panel/hub/api/sudoku/releases');
        if (active) {
          setError(!r.success);
          setReleases(r.success ? (r.obj ?? []) : []);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void HttpUtil.get<{ latest: string }>('/panel/hub/api/sudoku/original-release').then(r => {
      if (active && r.success && r.obj) setOriginal(r.obj.latest);
    }).catch(() => {});
    return () => { active = false; };
  }, [open]);
  useEffect(() => {
    if (!open || !canUpdate) return;
    let active = true;
    void HttpUtil.get<{ version: string }[]>('/panel/hub/api/updates/core/sudoku', undefined, { silent: true }).then(r => {
      if (active && r.success && Array.isArray(r.obj)) setVerified(r.obj.map(item => item.version));
    }).catch(() => {});
    const refresh = async () => {
      try {
        const r = await HttpUtil.get<{ state: string; component?: string; error?: string }>('/panel/hub/api/updates/core-status', undefined, { silent: true });
        if (active && r.success && r.obj && typeof r.obj.state === 'string') setOperation(r.obj);
      } catch { /* panel may be restarting */ }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [open, canUpdate]);
  async function start(version: string) {
    setStarting(true);
    try {
      const r = await HttpUtil.post('/panel/hub/api/updates/core', { kind: 'sudoku', version, confirm: true }, { headers: { 'Content-Type': 'application/json' } });
      if (r.success) setOperation({ state: 'running', component: 'sudoku' });
      else setError(true);
    } finally { setStarting(false); }
  }
  return <section>
        {contextHolder}
        {operation?.component === 'sudoku' && operation.error && <Alert type="error" title={operation.error} />}
        {operation?.state === 'running' && <Tag color="processing">{t('loading')}</Tag>}
        <p>{t('pages.index.updateOriginalSudoku', { defaultValue: 'Original Sudoku (information only)' })}: {original || '—'}</p>
        <p>
          {t('pages.index.sudokuInstalled')}: {state?.version || t('pages.index.xrayStatusUnknown')} {state?.originalVersion && <Tag>{state.originalVersion}</Tag>}
        </p>
        <Spin spinning={loading} aria-live="off">
          {error ? (
            <Alert type="error" showIcon title={t('pages.index.sudokuReleaseError')} />
          ) : !loading && releases.length === 0 ? (
            <Empty />
          ) : (
            <div className="version-list">
              {(all ? releases : releases.slice(0, 4)).map((release) => (
                <div className="version-list-item" key={release.version}>
                  <div>
                    <a href={release.url} target="_blank" rel="noopener noreferrer">
                      {release.name || release.version}
                    </a>
                    {state?.version === release.version && (
                      <Tag>{t('pages.index.sudokuInstalled')}</Tag>
                    )}
                    {release.prerelease && <Tag>Pre-release</Tag>}
                  </div>
                  <span>
                    {release.published ? new Date(release.published).toLocaleDateString() : ''}
                    {verified.includes(release.version) && state?.version && state.version !== release.version && <Button size="small" disabled={starting || operation?.state === 'running'} onClick={() => modal.confirm({
                      title: t('pages.index.updateSystemConfirm'),
                      content: t('pages.index.updateSystemWarning'),
                      onOk: () => start(release.version),
                    })}>{t('update')}</Button>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Spin>
        <Button
          href="https://github.com/sanderstripa/sudoku-ui/releases"
          target="_blank"
          rel="noopener noreferrer"
          style={{ marginTop: 16 }}
        >
          {t('pages.index.sudokuAllReleases')}
        </Button>

    {releases.length > 4 && <Button type="link" onClick={() => setAll(!all)}>{all ? t('pages.index.lessVersions', { defaultValue: 'Fewer versions' }) : t('pages.index.allVersions', { defaultValue: 'All versions' })}</Button>}
  </section>;
}
