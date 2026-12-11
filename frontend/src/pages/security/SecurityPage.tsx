import { Guard, useGuard } from './Guard';
import { useState } from 'react';
import { CopyOutlined, SafetyOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Input,
  Pagination,
  Segmented,
  Select,
  Spin,
  Tag,
  message,
} from 'antd';
import { useTranslation } from 'react-i18next';
import {
  countryFlag,
  countryName as localizedCountryName,
} from '@/pages/xray/outbounds/outbounds-tab-helpers';
import { ClipboardManager } from '@/utils';
import SecurityChart from './SecurityChart';
import { dateFormatter, periods, useSecurityDetails, type Filters, type Period } from './monitor';
import './security.css';

const initialFilters: Filters = {
  period: '24h',
  tablePeriod: 'all',
  ip: '',
  sort: 'count',
  blocked: '',
  page: 1,
};

export default function SecurityPage() {
  const { t, i18n } = useTranslation();
  const [filters, setFilters] = useState(initialFilters);
  const [messageApi, messageContext] = message.useMessage();
  const { data, isPending, isError } = useSecurityDetails(filters);
  const guard = useGuard();
  const stats = data?.stats;
  const fail2ban = stats?.fail2ban;
  const number = new Intl.NumberFormat(i18n.language);
  const percent = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const date = dateFormatter(i18n.language, stats?.timeZone ?? 'UTC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const countryName = (code: string) =>
    localizedCountryName(code, i18n.language) || t('sshSecurity.unknownCountry');
  const timestamp = (at?: number) => (at ? date.format(at * 1000) : '—');
  const count = (value?: number | null) => (value == null ? '—' : number.format(value));
  const periodOptions = periods.map((value) => ({
    value,
    label: t(`sshSecurity.period.${value}`),
  }));
  const columns = [
    'sshSecurity.ip',
    'sshSecurity.country',
    'sshSecurity.attempts',
    'sshSecurity.first',
    'sshSecurity.last',
    'sshSecurity.blockStatus',
  ];
  const metrics = [
    ['sshSecurity.day', count(stats?.day)],
    ['sshSecurity.week', count(stats?.week)],
    ['sshSecurity.month', count(stats?.month)],
    ['sshSecurity.total', count(stats?.total)],
    ['sshSecurity.unique', count(stats?.unique)],
    ['sshSecurity.banned', count(stats?.banned)],
    ['sshSecurity.currentlyBlocked', count(fail2ban?.current)],
    ['sshSecurity.last', timestamp(stats?.last)],
  ];
  const blockTag = (blocked: boolean | null) =>
    blocked === null ? (
      '—'
    ) : (
      <Tag color={blocked ? 'warning' : 'default'}>
        {t(blocked ? 'sshSecurity.blocked' : 'sshSecurity.unblocked')}
      </Tag>
    );
  function tableFilter(update: Partial<Filters>) {
    setFilters((previous) => ({ ...previous, ...update, page: 1 }));
  }
  async function copyIP(ip: string) {
    if (await ClipboardManager.copyText(ip)) {
      void messageApi.success(t('sshSecurity.copied'));
    } else {
      void messageApi.error(t('somethingWentWrong'));
    }
  }
  function rowValues(row: NonNullable<typeof data>['rows'][number]) {
    const { info } = row;
    const locality = [...new Set([info?.city, info?.region].filter(Boolean))].join(', ');
    return [
      <div className="ssh-ip-entry" key="ip">
        <div className="ssh-ip">
          <bdi dir="ltr">{row.ip}</bdi>
          <Button
            type="text"
            size="small"
            icon={<CopyOutlined aria-hidden />}
            aria-label={t('sshSecurity.copyIP')}
            onClick={() => void copyIP(row.ip)}
          />
        </div>
        {info?.asn && (
          <div className="ssh-caption">
            <bdi>AS{info.asn}</bdi>
            {info.organization && (
              <>
                {' '}
                · <bdi>{info.organization}</bdi>
              </>
            )}
          </div>
        )}
        {info?.network && (
          <div className="ssh-caption">
            <bdi dir="ltr">{info.network}</bdi>
          </div>
        )}
      </div>,
      <div key="country">
        <span aria-hidden>{countryFlag(row.country)}</span> {countryName(row.country)}
        {locality && <div className="ssh-caption">{locality}</div>}
        {info?.timeZone && <div className="ssh-caption">{info.timeZone}</div>}
      </div>,
      count(row.count),
      timestamp(row.first),
      timestamp(row.last),
      <div key="guard">{blockTag(row.blocked)}{guard.state?.ssh && <Button size="small" onClick={() => guard.select(row.ip)}>Fail2ban</Button>}</div>,
    ];
  }

  return (
    <section className="settings-editor ssh-security-page">
      {messageContext}
      <h1>
        <SafetyOutlined aria-hidden /> {t('sshSecurity.title')}
      </h1>
      {isError && <Alert type="error" title={t('sshSecurity.unavailable')} />}
      {!isPending && stats && !stats.available && (
        <Alert type="warning" title={t(stats.start ? 'sshSecurity.stale' : 'sshSecurity.noLogs')} />
      )}
      <Card className="settings-content-card">
        <dl className="ssh-metrics">
          {metrics.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {stats?.start ? (
          <p className="ssh-caption">{t('sshSecurity.since', { date: timestamp(stats.start) })}</p>
        ) : null}
      </Card>
      <Card className="settings-content-card" title={t('sshSecurity.activity')}>
        <Segmented<Period>
          value={filters.period}
          options={periodOptions}
          onChange={(period) => setFilters((previous) => ({ ...previous, period }))}
        />
        {data?.chart?.length ? (
          <SecurityChart
            key={filters.period}
            points={data.chart}
            timeZone={stats?.timeZone ?? 'UTC'}
            locale={i18n.language}
            period={filters.period}
          />
        ) : (
          <p>{t(isPending ? 'loading' : 'noData')}</p>
        )}
      </Card>
      <Card className="settings-content-card" title={t('sshSecurity.byIP')}>
        <div className="ssh-filters">
          <Input.Search
            allowClear
            maxLength={45}
            aria-label={t('sshSecurity.search')}
            placeholder={t('sshSecurity.search')}
            onSearch={(ip) => tableFilter({ ip: ip.trim() })}
          />
          <Select
            aria-label={t('sshSecurity.periodLabel')}
            value={filters.tablePeriod}
            options={periodOptions}
            onChange={(tablePeriod) => tableFilter({ tablePeriod })}
          />
          <Select
            aria-label={t('sshSecurity.sort')}
            value={filters.sort}
            options={[
              { value: 'count', label: t('sshSecurity.attempts') },
              { value: 'last', label: t('sshSecurity.last') },
            ]}
            onChange={(sort) => tableFilter({ sort })}
          />
          <Select
            aria-label={t('sshSecurity.blockStatus')}
            value={filters.blocked}
            options={[
              { value: '', label: t('sshSecurity.anyStatus') },
              { value: 'yes', label: t('sshSecurity.blocked') },
              { value: 'no', label: t('sshSecurity.unblocked') },
            ]}
            onChange={(blocked) => tableFilter({ blocked })}
          />
        </div>
        {isPending ? (
          <Spin />
        ) : data?.rows.length ? (
          <>
            <div className="ssh-table">
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column} scope="col">
                        {t(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.ip}>
                      {rowValues(row).map((value, i) => (
                        <td key={columns[i]}>{value}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="ssh-ip-list">
              {data.rows.map((row) => {
                const [address, ...fields] = rowValues(row);
                return (
                  <li key={row.ip}>
                    {address}
                    <dl>
                      {fields.map((value, i) => (
                        <div key={columns[i + 1]}>
                          <dt>{t(columns[i + 1])}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
            <Pagination
              current={data.page}
              pageSize={data.pageSize}
              total={data.totalRows}
              showSizeChanger={false}
              responsive
              onChange={(page) => setFilters((previous) => ({ ...previous, page }))}
            />
          </>
        ) : (
          <p>{t('noData')}</p>
        )}
      </Card>
      <Card className="settings-content-card" title={t('sshSecurity.geography')}>
        {stats?.countries?.length ? (
          <ul className="ssh-countries">
            {[...stats.countries]
              .sort(
                (a, b) =>
                  b.attempts - a.attempts || countryName(a.code).localeCompare(countryName(b.code)),
              )
              .map((country) => (
                <li key={country.code}>
                  <strong>
                    <span aria-hidden>{countryFlag(country.code)}</span> {countryName(country.code)}
                  </strong>
                  <span>{t('sshSecurity.countryIPs', { count: number.format(country.ips) })}</span>
                  <span>
                    {t('sshSecurity.countryAttempts', { count: number.format(country.attempts) })}
                  </span>
                  <span>{percent.format(country.attempts / (stats.total || 1))}</span>
                </li>
              ))}
          </ul>
        ) : (
          <p>{t('noData')}</p>
        )}
      </Card>
      {stats?.countries?.length ? (
        <a className="ssh-caption" href="https://db-ip.com/" target="_blank" rel="noreferrer">
          IP Geolocation by DB-IP
        </a>
      ) : null}
      <Card className="settings-content-card" title="Fail2ban">
        <Guard {...guard} />
        <dl className="ssh-metrics">
          <div>
            <dt>{t('sshSecurity.installed')}</dt>
            <dd>
              {t(
                fail2ban?.installed == null
                  ? 'sshSecurity.unavailable'
                  : fail2ban.installed
                    ? 'sshSecurity.yes'
                    : 'sshSecurity.no',
              )}
            </dd>
          </div>
          <div>
            <dt>{t('sshSecurity.service')}</dt>
            <dd>{t(`sshSecurity.state.${fail2ban?.service ?? 'unavailable'}`)}</dd>
          </div>
          <div>
            <dt>{t('sshSecurity.protection')}</dt>
            <dd>{t(`sshSecurity.state.${fail2ban?.state ?? 'unavailable'}`)}</dd>
          </div>
          <div>
            <dt>{t('sshSecurity.currentlyBlocked')}</dt>
            <dd>{count(fail2ban?.current)}</dd>
          </div>
        </dl>
        {!!fail2ban?.jails?.length && (
          <ul className="ssh-countries">
            {fail2ban.jails.map((jail) => (
              <li key={jail.name}>
                <strong>{jail.name}</strong>
                <span>
                  {t('sshSecurity.banTime')}{' '}
                  {jail.banTime === '-1'
                    ? t('sshSecurity.indefinite')
                    : jail.banTime
                      ? t('sshSecurity.seconds', { count: jail.banTime })
                      : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
