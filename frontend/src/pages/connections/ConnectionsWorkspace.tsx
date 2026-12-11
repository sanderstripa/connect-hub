import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button, Empty, Space, Tag } from 'antd';
import { DownOutlined, PlusOutlined, SettingOutlined, MoreOutlined } from '@ant-design/icons';
import { SizeFormatter } from '@/utils';
import { readStreamHints, networkLabel } from '@/pages/inbounds/list/helpers';
import { buildRowActionsMenu } from '@/pages/inbounds/list/RowActions';
import type { DBInboundRecord, ClientCountEntry, GeneralAction } from '@/pages/inbounds/list/types';
import ClientsPage from '@/pages/clients/ClientsPage';
import type { MenuProps } from 'antd';
import { Dropdown } from 'antd';

interface Props {
  inbounds: DBInboundRecord[];
  counts: Record<number, ClientCountEntry>;
  subEnable: boolean;
  onAdd: () => void;
  onAction: (key: string, inbound: DBInboundRecord) => void;
  onGeneral: (key: GeneralAction) => void;
}

function isActive(row: DBInboundRecord, now: number) {
  return (
    row.enable &&
    (!row.expiryTime || row.expiryTime > now) &&
    (!row.total || row.up + row.down < row.total)
  );
}

function protocolLabel(row: DBInboundRecord) {
  const { network } = readStreamHints(row.streamSettings);
  return [row.protocol.toUpperCase(), network && networkLabel(network)].filter(Boolean).join(' · ');
}

export default function ConnectionsWorkspace({
  inbounds,
  counts,
  subEnable,
  onAdd,
  onAction,
  onGeneral,
}: Props) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const location = useLocation();
  const initial = () =>
    location.hash === '#keys'
      ? ('all' as const)
      : Number(new URLSearchParams(location.search).get('inbound')) || null;
  const [choice, setChoice] = useState<number | 'all' | null>(initial);
  const [routeKey, setRouteKey] = useState(location.key);
  if (routeKey !== location.key) {
    setRouteKey(location.key);
    setChoice(initial());
  }
  const selected = inbounds.find((row) => row.id === choice) ?? inbounds[0] ?? null;
  const all = choice === 'all';
  const visible = inbounds;
  const stream = readStreamHints(selected?.streamSettings);
  const stats = selected && counts[selected.id];
  const selectInbound = (id: number) => {
    setChoice(id);
    document
      .getElementById(`inbound-card-${id}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  };
  const general: MenuProps['items'] = [
    { key: 'import', label: t('import') },
    { key: 'export', label: t('pages.inbounds.export') },
    { key: 'subs', label: t('subscription.title'), disabled: !subEnable },
    { key: 'resetInbounds', label: t('pages.inbounds.resetAllTrafficTitle'), danger: true },
  ];
  return (
    <div className="connections-workspace">
      <aside id="connection-inbounds" className="inbound-browser" aria-label={t('menu.inbounds')}>
        <div className="inbound-browser-tools">
          <strong>
            {t('connections.inboundListTitle', t('menu.inbounds'))} · {inbounds.length}
          </strong>
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden />}
            onClick={onAdd}
            aria-label={t('connections.addInbound')}
            title={t('connections.addInbound')}
          />
        </div>
        <div className="inbound-card-list">
          {visible.map((row) => {
            const active = isActive(row, now);
            const online = counts[row.id]?.online?.length;
            return (
              <button
                type="button"
                key={row.id}
                id={`inbound-card-${row.id}`}
                className={'inbound-card' + (!all && selected?.id === row.id ? ' is-selected' : '')}
                aria-pressed={!all && selected?.id === row.id}
                onClick={() => selectInbound(row.id)}
              >
                <span className="inbound-card-title">
                  {row.remark || `Inbound ${row.id}`}
                  <i
                    className={active ? 'state-active' : 'state-inactive'}
                    aria-label={t(active ? 'enabled' : 'disabled')}
                  />
                </span>
                <span className="inbound-card-meta">
                  {protocolLabel(row)} · {row.port} · {t(active ? 'enabled' : 'disabled')}
                </span>
                <span className="inbound-card-stats">
                  <span>
                    {counts[row.id]
                      ? t('connections.keyCount', { count: counts[row.id].clients })
                      : '—'}
                    {online != null && (
                      <>
                        {' '}
                        · {t('online')} {online}
                      </>
                    )}
                  </span>
                  <span>
                    ↑ {SizeFormatter.sizeFormat(row.up)} · ↓ {SizeFormatter.sizeFormat(row.down)}
                  </span>
                </span>
              </button>
            );
          })}
          {!visible.length && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noData')} />
          )}
        </div>
        {visible.length > 1 && (
          <div className="inbound-position" aria-label={t('menu.inbounds')}>
            {visible.map((row) => (
              <button
                type="button"
                key={row.id}
                aria-label={row.remark || `Inbound ${row.id}`}
                aria-pressed={!all && selected?.id === row.id}
                onClick={() => selectInbound(row.id)}
              />
            ))}
          </div>
        )}
        <Dropdown
          trigger={['click']}
          menu={{ items: general, onClick: ({ key }) => onGeneral(key as GeneralAction) }}
        >
          <Button block icon={<DownOutlined aria-hidden />} iconPlacement="end">
            {t('pages.inbounds.generalActions')}
          </Button>
        </Dropdown>
      </aside>
      <section
        id="connection-keys"
        className="connections-pane"
        aria-label={all ? t('connections.allKeys') : selected?.remark || t('menu.inbounds')}
      >
        <header className="connections-pane-header">
          <div>
            <h2>
              {all
                ? t('connections.allKeys')
                : selected
                  ? selected.remark || `Inbound ${selected.id}`
                  : t('connections.chooseInbound')}
            </h2>
            {all ? (
              <p>{t('connections.allKeysHint')}</p>
            ) : (
              selected && (
                <Space size={8} wrap>
                  <span
                    className={
                      isActive(selected, now) ? 'network-state connected' : 'network-state'
                    }
                  >
                    {t(isActive(selected, now) ? 'enabled' : 'disabled')}
                  </span>
                  <Tag>{protocolLabel(selected)}</Tag>
                  {(stream.isReality || stream.isTls) && (
                    <span>{stream.isReality ? 'REALITY' : 'TLS'}</span>
                  )}
                  <span>
                    {t('pages.inbounds.port')} {selected.port}
                  </span>
                </Space>
              )
            )}
          </div>
          {!all && selected && (
            <Space>
              <Button
                type="text"
                className="connection-icon-action"
                title={t('menu.settings')}
                aria-label={t('menu.settings')}
                icon={<SettingOutlined aria-hidden />}
                onClick={() => onAction('edit', selected)}
              ></Button>
              <Dropdown
                menu={{
                  items: buildRowActionsMenu({
                    record: selected,
                    subEnable,
                    hasClients: (counts[selected.id]?.clients ?? 0) > 0,
                    t,
                  }),
                  onClick: ({ key }) => onAction(key, selected),
                }}
              >
                <Button
                  type="text"
                  className="connection-icon-action"
                  title={t('more')}
                  aria-label={t('more')}
                  icon={<MoreOutlined rotate={90} aria-hidden />}
                />
              </Dropdown>
            </Space>
          )}
          {!all && selected && (
            <dl className="inbound-metrics">
              <div>
                <dt>{t('connections.keyListTitle', t('connections.keys'))}</dt>
                <dd>{stats?.clients ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('online')}</dt>
                <dd>{stats?.online?.length ?? '—'}</dd>
              </div>
              <div>
                <dt>↑ {t('pages.index.sent')}</dt>
                <dd>{SizeFormatter.sizeFormat(selected.up)}</dd>
              </div>
              <div>
                <dt>↓ {t('pages.index.received')}</dt>
                <dd>{SizeFormatter.sizeFormat(selected.down)}</dd>
              </div>
            </dl>
          )}
        </header>
        {all || selected ? (
          <ClientsPage
            key={all ? 'all' : selected!.id}
            embedded
            explorer
            inboundOnline={all ? undefined : stats?.online}
            inboundId={all ? undefined : selected!.id}
          />
        ) : (
          <Empty description={t('connections.chooseInbound')} />
        )}
      </section>
    </div>
  );
}
