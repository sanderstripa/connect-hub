import { SafetyOutlined } from '@ant-design/icons';
import { Badge, Card } from 'antd';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import SecurityChart from './SecurityChart';
import { dateFormatter, securityPath, useSecurityOverview } from './monitor';
import './security.css';

export default function SecurityCard() {
  const { t, i18n } = useTranslation();
  const { data, isPending } = useSecurityOverview();
  const number = new Intl.NumberFormat(i18n.language);
  const change = data?.change;
  const grewFromZero = data?.previousDay === 0 && (data.day ?? 0) > 0;
  const state = data?.fail2ban.state ?? 'unavailable';
  const date =
    data?.last &&
    dateFormatter(i18n.language, data.timeZone, { dateStyle: 'medium', timeStyle: 'short' }).format(
      data.last * 1000,
    );
  return (
    <Card className="ov-security">
      <Link to={securityPath} className="ov-security-link">
        <header className="ov-keys-head">
          <h2>
            <SafetyOutlined aria-hidden />
            {t('sshSecurity.title')}
          </h2>
          <Badge
            status={state === 'active' ? 'success' : 'default'}
            text={`Fail2ban · ${t(`sshSecurity.state.${state}`)}`}
          />
        </header>
        <div className="ov-security-metrics">
          <div>
            <div className="ssh-caption">{t('sshSecurity.day')}</div>
            <strong>{data?.day == null ? '—' : number.format(data.day)}</strong>
            {change != null && (
              <span className="ov-security-change" data-trend={Math.sign(change)}>
                {new Intl.NumberFormat(i18n.language, {
                  style: 'percent',
                  signDisplay: 'exceptZero',
                  maximumFractionDigits: 1,
                }).format(change / 100)}
              </span>
            )}
            {grewFromZero && (
              <span className="ov-security-change" data-trend="1">
                {t('sshSecurity.increaseFromZero')}
              </span>
            )}
          </div>
          <div>
            <div className="ssh-caption">{t('sshSecurity.bannedDay')}</div>
            <strong>{data?.bannedDay == null ? '—' : number.format(data.bannedDay)}</strong>
          </div>
        </div>
        <div className="ov-security-last">
          <div className="ssh-caption">{t('sshSecurity.last')}</div>
          <span>{date || '—'}</span>
        </div>
        {data?.chart?.length ? (
          <SecurityChart
            compact
            points={data.chart}
            timeZone={data.timeZone}
            locale={i18n.language}
            period="24h"
          />
        ) : (
          <p className="ssh-caption">{t(isPending ? 'loading' : 'sshSecurity.noLogs')}</p>
        )}
        {data?.chart?.length && !data.available ? (
          <span className="ssh-caption">{t('sshSecurity.stale')}</span>
        ) : null}
      </Link>
    </Card>
  );
}
