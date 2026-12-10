import { useState } from 'react';
import { Tooltip } from 'antd';
import { dateFormatter, type Period, type Point } from './monitor';

export default function SecurityChart({
  points,
  timeZone,
  locale,
  period,
  compact = false,
}: {
  points: Point[];
  timeZone: string;
  locale: string;
  period: Period;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const number = new Intl.NumberFormat(locale);
  const detailed = dateFormatter(locale, timeZone, { dateStyle: 'medium', timeStyle: 'short' });
  const axis = dateFormatter(
    locale,
    timeZone,
    period === '24h' ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' },
  );
  const max = Math.max(1, ...points.map((point) => point.count));
  const tooltip = (point: Point) =>
    `${detailed.format(point.at * 1000)} · ${number.format(point.count)}`;
  return (
    <div className={`ssh-chart${compact ? ' is-compact' : ''}`}>
      <div className="ssh-chart-bars">
        {points.map((point) => {
          const bar = (
            <span className="ssh-chart-bar" style={{ height: `${(point.count / max) * 100}%` }} />
          );
          return compact ? (
            <span key={point.at} className="ssh-chart-slot" title={tooltip(point)}>
              {bar}
            </span>
          ) : (
            <Tooltip key={point.at} title={tooltip(point)} trigger={['hover', 'focus']}>
              <button
                type="button"
                className="ssh-chart-slot"
                aria-label={tooltip(point)}
                aria-pressed={selected === point.at}
                onClick={() => setSelected((value) => (value === point.at ? null : point.at))}
              >
                {bar}
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className="ssh-chart-axis" aria-hidden="true">
        {points
          .filter((_, index) => index % Math.ceil(points.length / 4) === 0)
          .map((point) => (
            <span key={point.at}>{axis.format(point.at * 1000)}</span>
          ))}
      </div>
      {!compact && selected !== null && (
        <output aria-live="polite">
          {points.filter((point) => point.at === selected).map(tooltip)}
        </output>
      )}
    </div>
  );
}
