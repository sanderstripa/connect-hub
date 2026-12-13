import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Collapse, Modal, Space, Table, Tag, Typography } from 'antd';
import { HttpUtil } from '@/utils';
import type { Status } from '@/models/status';
import PanelUpdateSection, { type PanelUpdateInfo } from './PanelUpdateModal';
import XrayUpdateSection from './VersionModal';
import { SudokuUpdateSection } from './SudokuMonitor';
import SystemUpdatesSection from './SystemUpdatesSection';
import CoreUpdateSection from './CoreUpdateSection';

interface Inventory {
  native: boolean;
  os: Record<string, string>;
  architecture: string;
  kernel: string;
  rebootRequired: boolean;
  components: { id: string; installed: boolean; version?: string }[];
}

interface Props {
  target: string;
  status: Status;
  info: PanelUpdateInfo;
  devChannelEnable: boolean;
  onInfo: (info: PanelUpdateInfo) => void;
  onClose: () => void;
  onBusy: (event: { busy: boolean; tip?: string }) => void;
}

export default function UpdateCenter({ target, status, info, devChannelEnable, onInfo, onClose, onBusy }: Props) {
  const { t } = useTranslation();
  const [checking, setChecking] = useState(false);
  const [checkStatus, setCheckStatus] = useState<{ state: string; startedAt?: number; finishedAt?: number; errors?: Record<string,string> }>();
  const [panelCheckFailed, setPanelCheckFailed] = useState(false);
  const [inventory, setInventory] = useState<Inventory>();
  const [inventoryError, setInventoryError] = useState(false);
  const [acmeLatest, setAcmeLatest] = useState<string>();
  const [journal, setJournal] = useState<{ component?: string; action?: string; version?: string; state: string; finishedAt?: number }[]>([]);
  async function loadHistory() {
    try {
      const result = await HttpUtil.get<typeof journal>('/panel/hub/api/updates/history');
      if (result.success) setJournal(result.obj ?? []);
    } catch { /* HttpUtil reports the error */ }
  }
  const [generation, setGeneration] = useState(0);
  const [active, setActive] = useState<string[]>(target === 'all' ? [] : [target]);

  const loadInventory = useCallback(async () => {
    try {
      const result = await HttpUtil.get<Inventory>('/panel/hub/api/updates/inventory');
      if (result.success && result.obj) { setInventory(result.obj); setInventoryError(false); }
      else setInventoryError(true);
    } catch { setInventoryError(true); }
  }, []);
  // oxlint-disable-next-line react/set-state-in-effect -- Load an external server inventory on mount.
  useEffect(() => { void loadInventory(); }, [loadInventory]);
  const acmeInstalled = !!inventory?.components.some(c => c.id === 'acme' && c.installed);
  useEffect(() => {
    if (!acmeInstalled) return;
    let live = true;
    void HttpUtil.get<{ latest: string }>('/panel/hub/api/updates/acme').then(r => {
      if (live && r.success && r.obj) setAcmeLatest(r.obj.latest);
    }).catch(() => {});
    return () => { live = false; };
  }, [generation, acmeInstalled]);

  function inventoryRow(id: string, name: string) {
    const item = inventory?.components.find(component => component.id === id);
    if (!item) return null;
    return <div className="version-list-item" key={id}>
      <span>{name} {item.version || ''}</span>
      <Tag>{item.installed ? (id === 'acme' || id === 'nginx' ? t('pages.index.acmePanelManaged', { defaultValue: 'Updated with Connect Hub' }) : t('pages.index.sudokuInstalled')) : t('pages.index.updateNotInstalled', { defaultValue: 'Not installed' })}</Tag>
    </div>;
  }
  const refreshPanel = useCallback(async () => {
    try {
      const response = await HttpUtil.get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo', undefined, { silent: true });
      if (response.success && response.obj) { onInfo(response.obj); setPanelCheckFailed(false); }
      else setPanelCheckFailed(true);
    } catch { setPanelCheckFailed(true); }
  }, [onInfo]);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      try {
        const response = await HttpUtil.get<NonNullable<typeof checkStatus>>('/panel/hub/api/updates/check', undefined, { silent: true });
        if (live && response.success && response.obj) setCheckStatus(response.obj);
      } catch { /* keep the last known server state */ }
    };
    void refresh();
    const interval = setInterval(() => void refresh(), 3000);
    return () => { live = false; clearInterval(interval); };
  }, []);
  useEffect(() => {
    if (!checkStatus?.finishedAt) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Show the result of the completed server check.
    setGeneration(value => value + 1);
    void refreshPanel();
    void loadInventory();
  }, [checkStatus?.finishedAt, refreshPanel, loadInventory]);
  async function check() {
    setChecking(true);
    try {
      const result = await HttpUtil.post<NonNullable<typeof checkStatus>>('/panel/hub/api/updates/check');
      if (result.success && result.obj) {
        setCheckStatus(result.obj);
      }
    } finally { setChecking(false); }
  }

  return <Modal open title={t('pages.index.updateCenter', { defaultValue: 'Updates' })} onCancel={onClose} footer={null} width={720} styles={{body:{maxHeight:'calc(100dvh - 180px)',overflowY:'auto'}}}>
    <Space wrap style={{ marginBottom: 16 }}>
      <Button loading={checking || checkStatus?.state === 'running'} onClick={() => void check()}>{t('pages.index.checkAllUpdates', { defaultValue: 'Check all' })}</Button>
      {checkStatus?.finishedAt && <Typography.Text type="secondary">{t('pages.index.updateLastCheck')}: {new Date(checkStatus.finishedAt * 1000).toLocaleString()}</Typography.Text>}
      {checkStatus?.state === 'running' && checkStatus.startedAt && <Typography.Text type="secondary">{t('pages.index.updateCheckStarted')}: {new Date(checkStatus.startedAt * 1000).toLocaleString()}</Typography.Text>}
    </Space>
    {checkStatus?.errors && Object.keys(checkStatus.errors).length > 0 && <Alert type="warning" title={Object.keys(checkStatus.errors).join(", ")} />}
    {panelCheckFailed && <Alert type="error" title={t('somethingWentWrong')} />}
    {inventoryError && <Alert type="error" title={t('somethingWentWrong')} />}
    <Typography.Title level={5}>{t('pages.index.updateCategoryPanel', { defaultValue: 'Control panel' })}</Typography.Title>
    <Collapse activeKey={active} onChange={keys => setActive(previous => [...previous.filter(key => key !== 'panel'), ...(Array.isArray(keys) ? keys : [keys])])} items={[
      { key: 'panel', label: <Space wrap><span>Connect Hub</span><Tag>{info.currentVersion || window.X_UI_CUR_VER || '—'}</Tag>{info.updateAvailable && <Tag color="warning">{info.latestVersion}</Tag>}</Space>, children: <PanelUpdateSection info={panelCheckFailed ? { ...info, latestVersion: '', updateAvailable: false } : info} devChannelEnable={devChannelEnable} onClose={onClose} onBusy={onBusy} /> },
    ]} />
    <Typography.Title level={5}>{t('pages.index.updateCategoryNetwork', { defaultValue: 'Network components' })}</Typography.Title>
    <Collapse activeKey={active} onChange={keys => setActive(previous => [...previous.filter(key => key === 'panel'), ...(Array.isArray(keys) ? keys : [keys])])} items={[
      { key: 'xray', label: <Space wrap><span>Xray Core / GeoFiles / GeoData</span><Tag>{status.xray.version || '—'}</Tag></Space>, children: <XrayUpdateSection key={generation} open={active.includes('xray')} status={status} onClose={onClose} onBusy={onBusy} /> },
      { key: 'sudoku', label: <Space wrap><span>Sudoku Core</span>{inventory?.components.find(c => c.id === 'sudoku')?.version && <Tag>{inventory.components.find(c => c.id === 'sudoku')?.version}</Tag>}</Space>, children: <SudokuUpdateSection key={generation} open={active.includes('sudoku')} canUpdate={!!inventory?.native} /> },
    ]} />
    {inventoryRow('mtg', 'MTG / MTProto')}
    {inventory?.native && inventory?.components.find(c => c.id === 'mtg')?.installed && <Collapse items={[{key:'mtg-releases',label:'MTG / MTProto — ' + t('pages.index.allVersions'),children:<CoreUpdateSection key={'mtg-' + generation} kind="mtg" installed={inventory.components.find(c => c.id === 'mtg')?.version} open={true} />}]}/>}
    {inventoryRow('nginx', 'nginx')}
    <Typography.Title level={5}>{t('pages.index.updateCategorySecurity', { defaultValue: 'Security' })}</Typography.Title>
    {inventoryRow('fail2ban', 'Fail2ban')}
    {inventoryRow('acme', 'acme.sh')}
    {acmeLatest && <Tag>acme.sh {acmeLatest} · {t('pages.index.acmePanelManaged', { defaultValue: 'Updated with Connect Hub' })}</Tag>}
    <Typography.Title level={5}>{t('pages.index.updateCategoryOS', { defaultValue: 'Operating system' })}</Typography.Title>
    {inventory && <div className="version-list">
      <div className="version-list-item">{inventory.os.PRETTY_NAME || '—'} · {inventory.architecture}</div>
      <div className="version-list-item">Linux {inventory.kernel || '—'}</div>
      {inventory.rebootRequired && <Alert type="warning" title={t('pages.index.updateRebootRequired', { defaultValue: 'Restart required' })} />}
      {inventory.native && ['debian', 'ubuntu'].includes(inventory.os.ID) && <SystemUpdatesSection rebootRequired={inventory.rebootRequired} onRefresh={loadInventory} />}
    </div>}
    <Collapse onChange={keys => { if (keys.includes('history')) void loadHistory(); }} items={[{
      key: 'history',
      label: t('pages.index.logs'),
      children: <Table size="small" scroll={{x:400}} rowKey={(_,index) => String(index)} pagination={{ pageSize: 8 }} dataSource={journal} columns={[
        {title: t('pages.index.updateCenter'), render: (_,row) => [row.component, row.action, row.version].filter(Boolean).join(' ')},
        {title: t('status'), dataIndex:'state'},
        {title: t('pages.index.updateLastCheck'), render: (_,row) => row.finishedAt ? new Date(row.finishedAt * 1000).toLocaleString() : '—'},
      ]} />
    }]}/>
  </Modal>;
}
