import { useEffect, useState } from 'react';
import { Alert, Button, Card, InputNumber, Modal, Space, Switch, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { HttpUtil, SizeFormatter } from '@/utils';

type Settings = { enabled: boolean; backups: number; journalMB: number };
type Report = {
  total: number; used: number; available: number; percent: number; reclaimable: number;
  categories: Record<string, number>; settings: Settings;
  last: { timestamp: number; freed: number; removed: string[] } | null;
};
export default function StorageTab() {
  const { t } = useTranslation();
  const [report, setReport] = useState<Report>();
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [modal, context] = Modal.useModal();
  async function run(action: string, values?: Settings) {
    setBusy(true); setError(false);
    try {
      const msg = await HttpUtil.post<Report>('/panel/hub/api/storage', { action, ...values }, { headers: { 'Content-Type': 'application/json' }, silent: true, timeout: 300000 });
      if (!msg?.success || !msg.obj) { setError(true); return; }
      setReport(msg.obj); setSettings(msg.obj.settings);
    } catch { setError(true); } finally { setBusy(false); }
  }
  useEffect(() => { const timer = window.setTimeout(() => void run('status'), 0); return () => window.clearTimeout(timer); }, []);
  const bytes = (value: number) => SizeFormatter.sizeFormat(value);
  return <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
    {context}
    <Typography.Title level={4}>{t('storage.title')}</Typography.Title>
    <Button loading={busy} onClick={() => void run('status')}>{t('refresh')}</Button>
    {error && <Alert type="error" title={t('storage.error')} />}
    {report && settings && <>
      <Card title={t('storage.summary')}>
        {([['total', 'storage.total'], ['used', 'storage.used'], ['available', 'storage.available'], ['reclaimable', 'storage.reclaimable']] as const).map(([k, translation]) => <p key={k}>{t(translation)}: <b>{bytes(report[k])}</b></p>)}
        <p>{t('storage.percent')}: <b>{report.percent}%</b></p>
        <p>{t('storage.last')}: {report.last ? new Date(report.last.timestamp * 1000).toLocaleString() : '—'}</p>
        {report.last && <><p>{t('storage.freed')}: {bytes(report.last.freed)}</p><p>{t('storage.removed')}: {report.last.removed.length}</p></>}
      </Card>
      <Card title={t('storage.analysis')}>
        {Object.entries(report.categories).map(([k,v]) => <p key={k} style={{display:'flex',justifyContent:'space-between',gap:12}}><span>{t('storage.categories.' + k)}</span><b>{bytes(v)}</b></p>)}
      </Card>
      <Card title={t('storage.maintenance')}>
        <Space orientation="vertical" size="middle">
          <Space wrap><Switch aria-label={t('storage.enabled')} checked={settings.enabled} onChange={enabled => setSettings({...settings,enabled})}/>{t('storage.enabled')}</Space>
          <Space wrap>{t('storage.backups')} <InputNumber aria-label={t('storage.backups')} min={1} max={30} value={settings.backups} onChange={v => v != null && setSettings({...settings,backups:v})}/></Space>
          <Space wrap>{t('storage.journalMB')} <InputNumber aria-label={t('storage.journalMB')} min={20} max={10000} value={settings.journalMB} onChange={v => v != null && setSettings({...settings,journalMB:v})}/></Space>
          <Space wrap>
            <Button type="primary" loading={busy} onClick={() => void run('settings',settings)}>{t('pages.settings.save')}</Button>
            <Button disabled={busy} onClick={() => modal.confirm({ title:t('storage.clean'), content:t('storage.reclaimable') + ': ' + bytes(report.reclaimable), onOk:() => run('clean') })}>{t('storage.clean')}</Button>
          </Space>
        </Space>
      </Card>
    </>}
  </Space>;
}
