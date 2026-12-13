import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Collapse, Modal, Radio, Spin, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';

import { HttpUtil } from '@/utils';
import { activateOnKey } from '@/utils/a11y';
import type { Status } from '@/models/status';
import GeodataSection from './GeodataSection';
import './VersionModal.css';
import { featuredXrayVersions, type CoreRelease } from './update-versions';

interface GeoInfo { file: string; source: string; installed: boolean; installedVersion?: string; latestVersion?: string; lastUpdated?: number; error?: string }

interface UpdateJob { state: string; component?: string; error?: string }

interface BusyEvent {
  busy: boolean;
  tip?: string;
}

interface VersionModalProps {
  open: boolean;
  status: Status;
  onClose: () => void;
  onBusy: (e: BusyEvent) => void;
}

const GEOFILES = [
  'geosite.dat',
  'geoip.dat',
  'geosite_IR.dat',
  'geoip_IR.dat',
  'geosite_RU.dat',
  'geoip_RU.dat',
];

export default function XrayUpdateSection({ open, status, onClose, onBusy }: VersionModalProps) {
  const { t } = useTranslation();
  const [modal, modalContextHolder] = Modal.useModal();
  const [activeKey, setActiveKey] = useState<string | string[]>('1');
  const [versions, setVersions] = useState<CoreRelease[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [allVersions, setAllVersions] = useState(false);
  const [job, setJob] = useState<UpdateJob>();
  const [geo, setGeo] = useState<GeoInfo[]>([]);

  const fetchVersions = useCallback(async () => {
    try {
      const msg = await HttpUtil.get<CoreRelease[]>('/panel/api/server/getXrayVersion?details=true');
      if (msg?.success) { setVersions(msg.obj || []); setFailed(false); } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setLoading(true);
  }

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- The fetch settles the loading state after the request.
    if (open) void fetchVersions();
  }, [open, fetchVersions]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void HttpUtil.get<GeoInfo[]>('/panel/hub/api/updates/geofiles?check=true').then(result => {
      if (live && result.success) setGeo(result.obj ?? []);
    }).catch(() => {});
    return () => { live = false; };
  }, [open, job?.state]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    async function refresh() {
      try {
        const result = await HttpUtil.get<UpdateJob>('/panel/hub/api/updates/component-status', undefined, { silent: true });
        if (live && result.success) setJob(result.obj ?? undefined);
      } catch { /* keep existing state during connection loss */ }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => { live = false; clearInterval(timer); };
  }, [open]);

  function switchXrayVersion(version: string) {
    modal.confirm({
      title: t('pages.index.xraySwitchVersionDialog'),
      content: t('pages.index.xraySwitchVersionDialogDesc').replace('#version#', version),
      okText: t('confirm'),
      cancelText: t('cancel'),
      onOk: async () => {
        const result = await HttpUtil.post<UpdateJob>('/panel/hub/api/updates/component', { component: 'xray', version }, { headers: { 'Content-Type': 'application/json' } });
        if (result.success && result.obj) setJob(result.obj);
      },
    });
  }

  function updateGeofile(fileName: string) {
    const isSingle = !!fileName;
    modal.confirm({
      title: t('pages.index.geofileUpdateDialog'),
      content: isSingle
        ? t('pages.index.geofileUpdateDialogDesc').replace('#filename#', fileName)
        : t('pages.index.geofilesUpdateDialogDesc'),
      okText: t('confirm'),
      cancelText: t('cancel'),
      onOk: async () => {
        const result = await HttpUtil.post<UpdateJob>('/panel/hub/api/updates/component', { component: 'geofiles', version: fileName }, { headers: { 'Content-Type': 'application/json' } });
        if (result.success && result.obj) setJob(result.obj);
      },
    });
  }

  const activeKeyStr = Array.isArray(activeKey) ? activeKey[0] : activeKey;

  return (
    <section>
      {modalContextHolder}
      {job?.state === 'running' && <Alert type="info" title={t('loading')} />}
      {job?.state === 'failed' && <Alert type="error" title={job.error || t('somethingWentWrong')} />}
      <Spin aria-live="off" spinning={loading}>
        <Collapse
          accordion
          activeKey={activeKey}
          onChange={setActiveKey}
          items={[
            {
              key: '1',
              label: 'Xray',
              children: (
                <>
                  <Alert
                    type="warning"
                    className="mb-12"
                    title={t('pages.index.xraySwitchClickDesk')}
                    showIcon
                  />
                  <p>{t('pages.index.sudokuInstalled')}: {status.xray.version || '—'}</p>
                  {failed && <Alert type="error" title={t('somethingWentWrong')} />}
                  <div className="version-list">
                    {(allVersions ? versions : featuredXrayVersions(versions, `v${status?.xray?.version}`)).map(({ version, prerelease }, index) => (
                      <div key={version} className="version-list-item">
                        <span><Tag color={index % 2 === 0 ? 'purple' : 'green'}>{version}</Tag><Tag>{prerelease ? 'Pre-release' : 'Release'}</Tag></span>
                        <Radio
                          checked={version === `v${status?.xray?.version}`}
                          disabled={job?.state === 'running' || version === `v${status?.xray?.version}`}
                          onClick={() => switchXrayVersion(version)}
                        />
                      </div>
                    ))}
                  </div>
                  <Button type="link" onClick={() => setAllVersions(!allVersions)}>{allVersions ? t('pages.index.lessVersions', { defaultValue: 'Fewer versions' }) : t('pages.index.allVersions', { defaultValue: 'All versions' })}</Button>
                </>
              ),
            },
            {
              key: '2',
              label: 'Geofiles',
              children: (
                <>
                  <div className="version-list">
                    {GEOFILES.map((file, index) => {
                      const info = geo.find(item => item.file === file);
                      return <div key={file} className="version-list-item">
                        <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                          <Tag color={index % 2 === 0 ? 'purple' : 'green'}>{file}</Tag>
                          {info && <p>{info.source}<br />{info.installedVersion || '—'} → {info.latestVersion || '—'} {info.lastUpdated ? new Date(info.lastUpdated * 1000).toLocaleString() : ''}</p>}
                          {info?.error && <Tag color="error">{t('somethingWentWrong')}</Tag>}
                        </div>
                        <Tooltip title={t('update')}>
                          <ReloadOutlined
                            className="reload-icon"
                            role="button"
                            tabIndex={0}
                            aria-label={t('update')}
                            onClick={() => { if (job?.state !== 'running') updateGeofile(file); }}
                            onKeyDown={activateOnKey(() => { if (job?.state !== 'running') updateGeofile(file); })}
                          />
                        </Tooltip>
                      </div>;
                    })}
                  </div>
                  <div className="actions-row">
                    <Button disabled={job?.state === 'running'} onClick={() => updateGeofile('')}>
                      {t('pages.index.geofilesUpdateAll')}
                    </Button>
                  </div>
                </>
              ),
            },
            {
              key: '3',
              label: t('pages.index.geodataTitle'),
              children: (
                <GeodataSection active={activeKeyStr === '3'} onBusy={onBusy} onClose={onClose} />
              ),
            },
          ]}
        />
      </Spin>
    </section>
  );
}
