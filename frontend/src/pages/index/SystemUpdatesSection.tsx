import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Modal, Space, Table, Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import { HttpUtil } from '@/utils';

interface PackageUpdate {
  name: string;
  installed: string;
  available: string;
  security: boolean;
}
interface Operation {
  action?: string;
  state: string;
  packages?: PackageUpdate[];
  error?: string;
  finishedAt?: number;
}
type Action = 'check' | 'security' | 'all' | 'fail2ban' | 'reboot';

export default function SystemUpdatesSection({ rebootRequired, onRefresh }: { rebootRequired: boolean; onRefresh: () => void }) {
  const { t } = useTranslation();
  const [operation, setOperation] = useState<Operation>({ state: 'idle' });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(false);
  const [modal, contextHolder] = Modal.useModal();
  const load = useCallback(async () => {
    try {
      const r = await HttpUtil.get<Operation>('/panel/hub/api/updates/system', undefined, { silent: true });
      if (r.success && r.obj) {
        setOperation(r.obj);
        setError(false);
      } else setError(true);
    } catch { setError(true); }
  }, []);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Poll a durable server-side job.
    void load();
    const interval = setInterval(() => void load(), 3000);
    return () => clearInterval(interval);
  }, [load]);
  useEffect(() => {
    if (operation.finishedAt) onRefresh();
  }, [operation.finishedAt, onRefresh]);
  const busy = starting || operation.state === 'running' || operation.state === 'rebooting';
  const rows = operation.packages ?? [];
  async function start(action: Action) {
    setStarting(true);
    try {
      const r = await HttpUtil.post('/panel/hub/api/updates/system', { action, confirm: action !== 'check' }, { headers: { 'Content-Type': 'application/json' } });
      if (!r.success) setError(true);
      else {
        setOperation(previous => ({ ...previous, action, state: 'running' }));
        await new Promise(resolve => setTimeout(resolve, 1500));
        await load();
      }
    } catch { setError(true); }
    finally { setStarting(false); }
  }
  function confirm(action: Action) {
    modal.confirm({
      title: action === 'reboot' ? t('pages.index.updateRebootServer', { defaultValue: 'Reboot server' }) : t('pages.index.updateSystemConfirm', { defaultValue: 'Install system updates?' }),
      content: t('pages.index.updateSystemWarning', { defaultValue: 'Services may temporarily be unavailable. System package changes cannot be fully rolled back.' }),
      onOk: () => start(action),
    });
  }
  return <>
    {contextHolder}
    {error && <Alert type="error" title={t('somethingWentWrong')} />}
    {operation.error && <Alert type="error" title={operation.error} />}
    {operation.state === 'success' && <Tag color="success">{t('success')}</Tag>}
    <Space wrap>
      <Tag>{t('pages.index.updateCenter')}: {rows.length}</Tag>
      <Tag color="orange">{t('pages.index.updateCategorySecurity')}: {rows.filter(row => row.security).length}</Tag>
      <Button disabled={busy} onClick={() => void start('check')}>{t('pages.index.checkAllUpdates')}</Button>
      <Button disabled={busy || !rows.some(p => p.security)} onClick={() => confirm('security')}>{t('pages.index.updateSecurityPackages', { defaultValue: 'Install security updates' })}</Button>
      <Button disabled={busy || !rows.length} onClick={() => confirm('all')}>{t('pages.index.updateAllPackages', { defaultValue: 'Install all system updates' })}</Button>
      <Button disabled={busy || !rows.some(p => p.name.split(':')[0] === 'fail2ban')} onClick={() => confirm('fail2ban')}>Fail2ban</Button>
      {rebootRequired && <Button danger disabled={busy} onClick={() => confirm('reboot')}>{t('pages.index.updateRebootServer', { defaultValue: 'Reboot server' })}</Button>}
      {busy && <Tag color="processing">{t('loading')}</Tag>}
      {operation.finishedAt && <Tag>{new Date(operation.finishedAt * 1000).toLocaleString()}</Tag>}
    </Space>
    <Table size="small" rowKey="name" dataSource={rows} scroll={{ x: 460 }} pagination={{ pageSize: 8 }} columns={[
      { title: t('pages.index.updatePackageName'), dataIndex: 'name' },
      { title: t('pages.index.sudokuInstalled'), dataIndex: 'installed' },
      { title: t('pages.index.updateCenter'), dataIndex: 'available' },
      { title: t('pages.index.updateCategorySecurity'), dataIndex: 'security', render: (value: boolean) => value ? <Tag color="orange">Security</Tag> : '—' },
    ]} />
  </>;
}
