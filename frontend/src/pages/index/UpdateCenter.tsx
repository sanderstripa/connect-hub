import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Collapse, Modal, Space, Tag, Typography } from 'antd';
import { HttpUtil } from '@/utils';
import type { Status } from '@/models/status';
import PanelUpdateSection, { type PanelUpdateInfo } from './PanelUpdateModal';
import XrayUpdateSection from './VersionModal';
import { SudokuUpdateSection } from './SudokuMonitor';

interface Inventory {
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
  const [checkStartedAt, setCheckStartedAt] = useState<Date>();
  const [panelCheckFailed, setPanelCheckFailed] = useState(false);
  const [inventory, setInventory] = useState<Inventory>();
  const [inventoryError, setInventoryError] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [active, setActive] = useState<string[]>(target === 'all' ? ['panel', 'xray', 'sudoku'] : [target]);

  async function loadInventory() {
    try {
      const result = await HttpUtil.get<Inventory>('/panel/hub/api/updates/inventory');
      if (result.success && result.obj) { setInventory(result.obj); setInventoryError(false); }
      else setInventoryError(true);
    } catch { setInventoryError(true); }
  }
  useEffect(() => { void loadInventory(); }, []);

  function inventoryRow(id: string, name: string) {
    const item = inventory?.components.find(component => component.id === id);
    if (!item) return null;
    return <div className="version-list-item" key={id}>
      <span>{name} {item.version || ''}</span>
      <Tag>{item.installed ? t('pages.index.updateInventoryOnly', { defaultValue: 'Installed — update check unavailable' }) : t('pages.index.updateNotInstalled', { defaultValue: 'Not installed' })}</Tag>
    </div>;
  }
  async function check() {
    setChecking(true);
    setCheckStartedAt(new Date());
    try {
      const response = await HttpUtil.get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo');
      if (response.success && response.obj) { onInfo(response.obj); setPanelCheckFailed(false); } else setPanelCheckFailed(true);
      setGeneration(value => value + 1);
      setActive(['panel', 'xray', 'sudoku']);
      await loadInventory();
    } catch {
      setPanelCheckFailed(true);
    } finally {
      setChecking(false);
    }
  }

  return <Modal open title={t('pages.index.updateCenter', { defaultValue: 'Updates' })} onCancel={onClose} footer={null} width={720}>
    <Space wrap style={{ marginBottom: 16 }}>
      <Button loading={checking} onClick={() => void check()}>{t('pages.index.checkAllUpdates', { defaultValue: 'Check all' })}</Button>
      {checkStartedAt && <Typography.Text type="secondary">{t('pages.index.updateCheckStarted', { defaultValue: 'Check started' })}: {checkStartedAt.toLocaleString()}</Typography.Text>}
    </Space>
    {panelCheckFailed && <Alert type="error" title={t('somethingWentWrong')} />}
    {inventoryError && <Alert type="error" title={t('somethingWentWrong')} />}
    <Typography.Title level={5}>{t('pages.index.updateCategoryPanel', { defaultValue: 'Control panel' })}</Typography.Title>
    <Collapse activeKey={active} onChange={keys => setActive(previous => [...previous.filter(key => key !== 'panel'), ...(Array.isArray(keys) ? keys : [keys])])} items={[
      { key: 'panel', label: 'Connect Hub', children: <PanelUpdateSection info={panelCheckFailed ? { ...info, latestVersion: '', updateAvailable: false } : info} devChannelEnable={devChannelEnable} onClose={onClose} onBusy={onBusy} /> },
    ]} />
    <Typography.Title level={5}>{t('pages.index.updateCategoryNetwork', { defaultValue: 'Network components' })}</Typography.Title>
    <Collapse activeKey={active} onChange={keys => setActive(previous => [...previous.filter(key => key === 'panel'), ...(Array.isArray(keys) ? keys : [keys])])} items={[
      { key: 'xray', label: 'Xray Core / GeoFiles / GeoData', children: <XrayUpdateSection key={generation} open={active.includes('xray')} status={status} onClose={onClose} onBusy={onBusy} /> },
      { key: 'sudoku', label: 'Sudoku Core', children: <SudokuUpdateSection key={generation} open={active.includes('sudoku')} /> },
    ]} />
    {inventoryRow('mtg', 'MTG / MTProto')}
    {inventoryRow('nginx', 'nginx')}
    <Typography.Title level={5}>{t('pages.index.updateCategorySecurity', { defaultValue: 'Security' })}</Typography.Title>
    {inventoryRow('fail2ban', 'Fail2ban')}
    {inventoryRow('acme', 'acme.sh')}
    <Typography.Title level={5}>{t('pages.index.updateCategoryOS', { defaultValue: 'Operating system' })}</Typography.Title>
    {inventory && <div className="version-list">
      <div className="version-list-item">{inventory.os.PRETTY_NAME || '—'} · {inventory.architecture}</div>
      <div className="version-list-item">Linux {inventory.kernel || '—'}</div>
      {inventory.rebootRequired && <Alert type="warning" title={t('pages.index.updateRebootRequired', { defaultValue: 'Restart required' })} />}
      <Alert type="info" title={t('pages.index.updateInventoryOnly', { defaultValue: 'Installed — update check unavailable' })} />
    </div>}
  </Modal>;
}
