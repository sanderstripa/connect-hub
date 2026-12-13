import { useEffect, useState } from 'react';
import { Alert, Button, Modal, Space, Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import { HttpUtil } from '@/utils';

interface Release { version: string; prerelease: boolean }
interface Operation { state: string; component?: string; error?: string }

export default function CoreUpdateSection({ kind, installed, open }: { kind: 'mtg' | 'sudoku'; installed?: string; open: boolean }) {
  const { t } = useTranslation();
  const [releases, setReleases] = useState<Release[]>([]);
  const [operation, setOperation] = useState<Operation>();
  const [loading, setLoading] = useState(true);
  const [all, setAll] = useState(false);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [modal, modalContext] = Modal.useModal();
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void HttpUtil.get<Release[]>(`/panel/hub/api/updates/core/${kind}`).then(r => {
      if (alive) { setReleases(r.success ? r.obj ?? [] : []); setFailed(!r.success); }
    }).catch(() => { if (alive) setFailed(true); }).finally(() => { if (alive) setLoading(false); });
    const refresh = async () => {
      try {
        const result = await HttpUtil.get<Operation>('/panel/hub/api/updates/core-status', undefined, { silent: true });
        if (alive && result.success) setOperation(result.obj ?? undefined);
      } catch { /* panel may be restarting */ }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => { alive = false; clearInterval(timer); };
  }, [kind, open]);
  async function start(version: string) {
    setStarting(true);
    try {
      const r = await HttpUtil.post('/panel/hub/api/updates/core', { kind, version, confirm: true }, { headers: { 'Content-Type': 'application/json' } });
      if (r.success) setOperation({ state: 'running', component: kind });
      else setFailed(true);
    } catch { setFailed(true); }
    finally { setStarting(false); }
  }
  const normalized = installed?.replace(/^v/, '');
  return <section>
    {modalContext}
    {failed && <Alert type="error" title={t('somethingWentWrong')} />}
    {operation?.component === kind && operation.error && <Alert type="error" title={operation.error} />}
    {loading && <Tag>{t('loading')}</Tag>}
    {operation?.state === 'running' && <Tag color="processing">{t('loading')}</Tag>}
    {(all ? releases : releases.slice(0, 4)).map(release => <div className="version-list-item" key={release.version}>
      <Space wrap><span>{release.version}</span><Tag>{release.prerelease ? 'Pre-release' : 'Release'}</Tag></Space>
      <Button size="small" disabled={starting || operation?.state === 'running' || !installed || normalized === release.version.replace(/^v/, '')} onClick={() => modal.confirm({
        title: t('pages.index.updateSystemConfirm'),
        content: t('pages.index.updateSystemWarning'),
        onOk: () => start(release.version),
      })}>{t('update')}</Button>
    </div>)}
    {releases.length > 4 && <Button type="link" onClick={() => setAll(!all)}>{t(all ? 'pages.index.lessVersions' : 'pages.index.allVersions')}</Button>}
  </section>;
}
