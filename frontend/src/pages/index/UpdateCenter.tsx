import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Collapse, Modal, Space, Typography } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  LoadingOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import { HttpUtil } from '@/utils';
import type { Status } from '@/models/status';
import PanelUpdateSection, { type PanelUpdateInfo } from './PanelUpdateModal';
import SystemUpdatesSection from './SystemUpdatesSection';
import { compareReleaseVersions, latestStable, type CoreRelease } from './update-versions';
import './UpdateCenter.css';

interface Inventory {
  native: boolean;
  os: Record<string, string>;
  architecture: string;
  kernel: string;
  rebootRequired: boolean;
  components: { id: string; installed: boolean; version?: string; sourceVersion?: string }[];
}
interface Check {
  state: string;
  startedAt?: number;
  finishedAt?: number;
  errors?: Record<string, string>;
}
interface Job {
  runId?: string;
  state: string;
  component?: string;
  error?: string;
  finishedAt?: number;
}
interface Geo {
  file: string;
  source: string;
  installed: boolean;
  installedVersion?: string;
  latestVersion?: string;
  error?: string;
}
interface PackageRow {
  name: string;
  installed: string;
  available: string;
  security: boolean;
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
const headers = { headers: { 'Content-Type': 'application/json' } };
async function get<T>(url: string): Promise<T | undefined> {
  try {
    const r = await HttpUtil.get<T>(url, undefined, { silent: true });
    return r.success ? (r.obj ?? undefined) : undefined;
  } catch {
    return undefined;
  }
}
export default function UpdateCenter({
  target,
  status,
  info,
  devChannelEnable,
  onInfo,
  onClose,
  onBusy,
}: Props) {
  const { t, i18n } = useTranslation();
  const tr = (key: string, fallback: string) => t('pages.index.' + key, { defaultValue: fallback });
  const [modal, context] = Modal.useModal();
  const [checking, setChecking] = useState(false);
  const [panelCheckFailed, setPanelCheckFailed] = useState(false);
  const [check, setCheck] = useState<Check>();
  const [inventory, setInventory] = useState<Inventory>();
  const [versions, setVersions] = useState<Record<string, string | undefined>>({});
  const [geo, setGeo] = useState<Geo[]>();
  const [packages, setPackages] = useState<PackageRow[]>();
  const [componentJob, setComponentJob] = useState<Job>();
  const [coreJob, setCoreJob] = useState<Job>();
  const [starting, setStarting] = useState<string>();
  const [panelJob, setPanelJob] = useState<Job>();
  const [actionError, setActionError] = useState<string>();
  const [active, setActive] = useState<string[]>(target === 'all' ? [] : [target]);

  const loadInventory = useCallback(async () => {
    const data = await get<Inventory>('/panel/hub/api/updates/inventory');
    setInventory(data);
    return data;
  }, []);
  const load = useCallback(async () => {
    const panelLoad = get<PanelUpdateInfo>('/panel/api/server/getPanelUpdateInfo').then((panel) => {
      setPanelCheckFailed(!panel);
      onInfo(panel ?? { currentVersion: window.X_UI_CUR_VER || '', latestVersion: '', updateAvailable: false });
    });
    const inv = await loadInventory();
    const [xray, original, originalVerified, sudoku, mtg, acme, files, sys] =
      await Promise.all([
        get<CoreRelease[]>('/panel/api/server/getXrayVersion?details=true'),
        get<{ latest: string }>('/panel/hub/api/sudoku/original-release'),
        inv?.native && inv.components.some((c) => c.id === 'sudoku-original' && c.installed)
          ? get<CoreRelease[]>('/panel/hub/api/updates/core/sudoku-original')
          : undefined,
        inv?.native ? get<CoreRelease[]>('/panel/hub/api/updates/core/sudoku') : undefined,
        inv?.native ? get<CoreRelease[]>('/panel/hub/api/updates/core/mtg') : undefined,
        get<{ latest: string }>('/panel/hub/api/updates/acme'),
        get<Geo[]>('/panel/hub/api/updates/geofiles?check=true'),
        inv?.native ? get<{ packages?: PackageRow[] }>('/panel/hub/api/updates/system') : undefined,
      ]);
    await panelLoad;
    setVersions({
      xray: latestStable(xray ?? []),
      original: inv?.components.some((c) => c.id === 'sudoku-original' && c.installed)
        ? latestStable(originalVerified ?? [])
        : original?.latest,
      sudoku: latestStable(sudoku ?? []),
      mtg: latestStable(mtg ?? []),
      acme: acme?.latest,
    });
    setGeo(files);
    setPackages(sys?.packages);
  }, [loadInventory, onInfo]);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Load remote release data on mount.
    void load();
  }, [load]);
  useEffect(() => {
    let live = true;
    const poll = async () => {
      const [c, a, b, p] = await Promise.all([
        get<Check>('/panel/hub/api/updates/check'),
        get<Job>('/panel/hub/api/updates/component-status'),
        inventory?.native ? get<Job>('/panel/hub/api/updates/core-status') : undefined,
        get<Job>('/panel/api/server/getUpdateStatus'),
      ]);
      if (live) {
        if (c) setCheck(c);
        if (a) setComponentJob(a);
        if (b) setCoreJob(b);
        if (p?.runId) setPanelJob(p);
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [inventory?.native]);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Reload remote release data after durable jobs finish.
    if (check?.finishedAt || componentJob?.finishedAt || coreJob?.finishedAt) void load();
  }, [check?.finishedAt, componentJob?.finishedAt, coreJob?.finishedAt, load]);

  const loadSystemInventory = useCallback(async () => {
    await loadInventory();
    const sys = await get<{ packages?: PackageRow[] }>('/panel/hub/api/updates/system');
    setPackages(sys?.packages);
  }, [loadInventory]);

  async function checkAll() {
    setChecking(true);
    try {
      const r = await HttpUtil.post<Check>('/panel/hub/api/updates/check');
      if (r.success && r.obj) setCheck(r.obj);
    } finally {
      setChecking(false);
    }
  }
  const busy =
    !!starting ||
    check?.state === 'running' ||
    componentJob?.state === 'running' ||
    coreJob?.state === 'running' ||
    panelJob?.state === 'pending';
  function install(id: string, version: string) {
    modal.confirm({
      title: tr('updateSystemConfirm', 'Install update?'),
      content: tr('updateSystemWarning', 'Services may temporarily be unavailable.'),
      onOk: async () => {
        setStarting(id);
        setActionError(undefined);
        try {
          const core = id === 'sudoku' || id === 'mtg' || id === 'original';
          const r = await HttpUtil.post<Job>(
            core ? '/panel/hub/api/updates/core' : '/panel/hub/api/updates/component',
            core
              ? { kind: id === 'original' ? 'sudoku-original' : id, version, confirm: true }
              : { component: id, version },
            headers,
          );
          if (!r.success) setActionError(id);
          else if (core)
            setCoreJob({ state: 'running', component: id === 'original' ? 'sudoku-original' : id });
          else setComponentJob(r.obj ?? { state: 'running', component: id });
        } catch {
          setActionError(id);
        } finally {
          setStarting(undefined);
        }
      },
    });
  }
  const item = (id: string) => inventory?.components.find((c) => c.id === id);
  const fail2ban = packages?.find((p) => p.name.split(':')[0] === 'fail2ban');
  type Row = {
    key: string;
    name: string;
    installed?: string;
    sourceVersion?: string;
    latest?: string;
    present?: boolean;
    update?: boolean;
    managed?: string;
    children?: ReactNode;
    job?: Job;
    checked?: boolean;
  };
  function row(r: Row) {
    const job = r.job;
    const difference =
      r.latest && r.installed ? compareReleaseVersions(r.latest, r.installed) : undefined;
    const available = r.update ?? difference === 1;
    const state =
      starting === r.key || job?.state === 'running' || job?.state === 'pending'
        ? 'running'
        : actionError === r.key || (r.key === 'panel' && panelCheckFailed) || job?.state === 'failed'
          ? 'error'
          : r.present === false
            ? 'absent'
            : available
              ? 'available'
              : job?.state === 'success' && (r.key !== 'panel' || !!r.latest)
                ? 'success'
                : r.checked || difference !== undefined
                  ? 'current'
                  : r.managed && r.installed
                    ? 'managed'
                    : 'unknown';
    const states = {
      running: {
        label: tr('updateInProgress', 'Updating…'),
        icon: <LoadingOutlined aria-hidden />,
      },
      error: { label: tr('updateError', 'Error'), icon: <ExclamationCircleOutlined aria-hidden /> },
      absent: {
        label: tr('updateNotInstalled', 'Not installed'),
        icon: <ClockCircleOutlined aria-hidden />,
      },
      available: {
        label: tr('updateAvailableLabel', 'Update available'),
        icon: <ExclamationCircleOutlined aria-hidden />,
      },
      success: { label: t('success'), icon: <CheckCircleOutlined aria-hidden /> },
      current: {
        label: tr('updateCurrent', 'Up to date'),
        icon: <CheckCircleOutlined aria-hidden />,
      },
      unknown: {
        label: tr('updateNotChecked', 'Not checked'),
        icon: <ClockCircleOutlined aria-hidden />,
      },
      managed: { label: r.managed, icon: <ClockCircleOutlined aria-hidden /> },
    } as const;
    return {
      key: r.key,
      label: (
        <div className="uc-row">
          <div className="uc-name">
            <strong>{r.name}</strong>
            <span>{r.sourceVersion || r.installed || '—'}</span>
          </div>
          <div className="uc-state" data-state={state}>
            {states[state].icon}
            <span>
              {states[state].label}
              {available && r.latest && <small>{r.latest}</small>}
            </span>
          </div>
        </div>
      ),
      children: r.children ?? (
        <div className="uc-details">
          <Typography.Text type="secondary">
            {tr('sudokuInstalled', 'Installed')}: {r.sourceVersion || r.installed || '—'}
            {r.latest && (
              <>
                {' '}
                · {tr('updateAvailableVersion', 'Available')}: {r.latest}
              </>
            )}
          </Typography.Text>
          {job?.error && <Alert type="error" title={job.error} />}
          {r.managed && <Typography.Text type="secondary">{r.managed}</Typography.Text>}
          {available && r.present !== false && !r.managed && r.latest && (
            <Button type="primary" disabled={busy} onClick={() => install(r.key, r.latest!)}>
              {t('update')}
            </Button>
          )}
        </div>
      ),
    };
  }
  function category(name: string, rows: Row[]) {
    return (
      <section className="uc-category">
        <h3>{name}</h3>
        <Collapse
          ghost
          expandIconPlacement="end"
          activeKey={active}
          onChange={(keys) =>
            setActive((prev) => [...prev.filter((k) => !rows.some((r) => r.key === k)), ...keys])
          }
          items={rows.map(row)}
        />
      </section>
    );
  }
  const panelManaged = tr('acmePanelManaged', 'Updated with Connect Hub');
  const geoAvailable = geo?.some(
    (f) =>
      !f.error &&
      !!f.latestVersion &&
      (!f.installed || (!!f.installedVersion && f.latestVersion !== f.installedVersion)),
  );
  return (
    <Modal
      open
      title={tr('updateCenter', 'Updates')}
      onCancel={onClose}
      footer={null}
      width={600}
      style={{ top: 24 }}
      styles={{ body: { maxHeight: 'calc(100dvh - 112px)', overflowY: 'auto' } }}
    >
      {context}
      <div className="uc-center">
        <Space wrap className="uc-toolbar">
          <Button
            icon={<ReloadOutlined aria-hidden />}
            loading={checking || check?.state === 'running'}
            disabled={busy && check?.state !== 'running'}
            onClick={() => void checkAll()}
          >
            {tr('checkAllUpdates', 'Check all')}
          </Button>
          <Typography.Text type="secondary">
            {tr('updateLastCheck', 'Last checked')}:{' '}
            {check?.finishedAt
              ? new Date(check.finishedAt * 1000).toLocaleString(i18n.language)
              : '—'}
          </Typography.Text>
        </Space>
        {check?.errors && Object.keys(check.errors).length > 0 && (
          <Alert type="warning" title={Object.keys(check.errors).join(', ')} description={check.errors.panel} />
        )}
        {category(tr('updateCategoryPanel', 'Control panel'), [
          {
            key: 'panel',
            name: 'Connect Hub',
            installed: info.currentVersion || window.X_UI_CUR_VER,
            latest: info.latestVersion,
            update: info.updateAvailable,
            checked: !!info.latestVersion,
            job: panelJob,
            children: (
              <PanelUpdateSection
                info={info}
                devChannelEnable={devChannelEnable}
                onClose={onClose}
                onBusy={onBusy}
              />
            ),
          },
        ])}
        {category(tr('updateCategoryNetwork', 'Network components'), [
          {
            key: 'xray',
            name: 'Xray Core',
            installed: status.xray.version,
            latest: versions.xray,
            job: componentJob?.component === 'xray' ? componentJob : undefined,
          },
          {
            key: 'original',
            name: 'Sudoku',
            installed: item('sudoku-original')?.version,
            present: inventory ? (item('sudoku-original')?.installed ?? false) : undefined,
            latest: versions.original,
            managed:
              inventory && !inventory.native && item('sudoku-original')?.installed
                ? tr('updateNativeRequired', 'Native installation required')
                : undefined,
            job: coreJob?.component === 'sudoku-original' ? coreJob : undefined,
          },
          {
            key: 'sudoku',
            name: 'Sudoku Connect',
            installed: item('sudoku')?.version,
            sourceVersion: item('sudoku')?.sourceVersion,
            present: item('sudoku')?.installed,
            latest: versions.sudoku,
            managed:
              inventory && !inventory.native
                ? tr('updateNativeRequired', 'Native installation required')
                : undefined,
            job: coreJob?.component === 'sudoku' ? coreJob : undefined,
          },
          {
            key: 'mtg',
            name: 'MTG / MTProto',
            installed: item('mtg')?.version,
            present: item('mtg')?.installed,
            latest: versions.mtg,
            managed:
              inventory && !inventory.native
                ? tr('updateNativeRequired', 'Native installation required')
                : undefined,
            job: coreJob?.component === 'mtg' ? coreJob : undefined,
          },
          {
            key: 'geofiles',
            name: 'GeoFiles',
            installed: geo
              ? String(geo.filter((f) => f.installed).length) + ' / ' + geo.length
              : undefined,
            update: geoAvailable,
            checked:
              !!geo?.length && !geo.some((f) => f.error || !f.latestVersion || !f.installedVersion),
            job: componentJob?.component === 'geofiles' ? componentJob : undefined,
            children: (
              <div className="uc-details">
                <Button
                  type="primary"
                  disabled={busy || !geo?.length}
                  onClick={() => install('geofiles', '')}
                >
                  {tr('geofilesUpdateAll', 'Update all')}
                </Button>
                {componentJob?.component === 'geofiles' && componentJob.error && (
                  <Alert type="error" title={componentJob.error} />
                )}
                {geo?.map((f) => (
                  <div className="uc-file" key={f.file}>
                    <div className="uc-name">
                      <strong>{f.file}</strong>
                      <span>
                        {f.installedVersion || '—'} → {f.latestVersion || '—'}
                      </span>
                      <small title={f.source}>{f.source}</small>
                    </div>
                    <span
                      className="uc-file-status"
                      data-state={
                        f.error
                          ? 'error'
                          : f.latestVersion && f.latestVersion === f.installedVersion
                            ? 'current'
                            : !f.latestVersion || (!f.installedVersion && f.installed)
                              ? 'unknown'
                              : 'available'
                      }
                    >
                      {f.error
                        ? tr('updateError', 'Error')
                        : !f.latestVersion
                          ? tr('updateNotChecked', 'Not checked')
                          : f.latestVersion === f.installedVersion
                            ? tr('updateCurrent', 'Up to date')
                            : !f.installedVersion && f.installed
                              ? tr('updateNotChecked', 'Not checked')
                              : tr('updateAvailableLabel', 'Update available')}
                    </span>
                    <Button
                      disabled={busy}
                      icon={<ReloadOutlined aria-hidden />}
                      aria-label={t('update') + ' ' + f.file}
                      onClick={() => install('geofiles', f.file)}
                    />
                  </div>
                ))}
              </div>
            ),
          },
          {
            key: 'nginx',
            name: 'nginx',
            installed: item('nginx')?.version,
            present: item('nginx')?.installed,
            managed: panelManaged,
          },
        ])}
        {category(tr('updateCategorySecurity', 'Security'), [
          {
            key: 'fail2ban',
            name: 'Fail2ban',
            installed: item('fail2ban')?.version,
            present: item('fail2ban')?.installed,
            latest: fail2ban?.available,
            update: !!fail2ban,
            checked: !!packages,
            managed: tr('updateSystemManaged', 'Updated with operating system packages'),
          },
          {
            key: 'acme',
            name: 'acme.sh',
            installed: item('acme')?.version,
            present: item('acme')?.installed,
            latest: versions.acme,
            managed: panelManaged,
          },
        ])}
        <section className="uc-category uc-os">
          <h3>{tr('updateCategoryOS', 'Operating system')}</h3>
          <div className="uc-os-info">
            <strong>{inventory?.os.PRETTY_NAME || '—'}</strong>
            <Typography.Text type="secondary">
              Linux {inventory?.kernel || '—'} · {inventory?.architecture || '—'}
            </Typography.Text>
          </div>
          {inventory?.native && ['debian', 'ubuntu'].includes(inventory.os.ID) && (
            <SystemUpdatesSection
              rebootRequired={inventory.rebootRequired}
              externalBusy={busy}
              onRefresh={loadSystemInventory}
            />
          )}
        </section>
      </div>
    </Modal>
  );
}
