import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ResourcePoint } from './useOverviewHistory';

const TICKS = [100, 75, 50, 25, 0];
const DEFAULT_HEIGHT = 98;
const TOP = 8;
const LEFT = 34;
const timeLabel = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function ResourceChart({ data, label, height = DEFAULT_HEIGHT, color = "var(--accent)" }: { data: ResourcePoint[]; label: string; height?: number; color?: string }) {
  const gradient = useId();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(260);
  const [active, setActive] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    setWidth(Math.max(80, el.clientWidth));
    const observer = new ResizeObserver(() => setWidth(Math.max(80, el.clientWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const bottom = height - 20;
  const right = width - 8;
  const first = data[0];
  const last = data[data.length - 1];
  const span = last && first ? last.t - first.t : 0;
  const x = (point: ResourcePoint) => span > 0 ? LEFT + (point.t - first.t) / span * (right - LEFT) : right;
  const y = (value: number) => bottom - value / 100 * (bottom - TOP);
  const line = data.map((point, i) => (i ? 'L' : 'M') + x(point) + ',' + y(point.v)).join(' ');
  const area = first && last && data.length > 1 ? line + ' L' + x(last) + ',' + bottom + ' L' + x(first) + ',' + bottom + ' Z' : '';
  const selected = active == null ? undefined : data[Math.min(active, data.length - 1)];
  return (
    <div ref={container} className="resource-chart" dir="ltr">
      <svg width={width} height={height} viewBox={'0 0 ' + width + ' ' + height}
        role="img" aria-label={last ? label + ': ' + last.v + '%' : label + ': —'}
        onPointerMove={(event) => {
          if (!data.length) return;
          const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
          const index = data.reduce((best, point, i) => Math.abs(x(point) - offset) < Math.abs(x(data[best]) - offset) ? i : best, 0);
          setActive(index);
        }}
        onPointerDown={(event) => {
          const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
          if (data.length) setActive(data.reduce((best, point, i) => Math.abs(x(point) - offset) < Math.abs(x(data[best]) - offset) ? i : best, 0));
        }}
        onPointerLeave={() => setActive(null)}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {TICKS.map((tick) => <g key={tick}>
          <text x={LEFT - 4} y={y(tick)} textAnchor="end" dominantBaseline="middle">{tick}%</text>
          <line x1={LEFT} x2={right} y1={y(tick)} y2={y(tick)} className="resource-chart-grid" />
        </g>)}
        {first && last && [first, ...(span > 0 && width > 210 ? [data[Math.floor(data.length / 2)]] : []), ...(span > 0 ? [last] : [])].filter((point, i, all) => all.indexOf(point) === i).map((point) => (
          <text key={point.t} x={x(point)} y={height - 4} textAnchor={point === last ? 'end' : point === first ? 'start' : 'middle'}>{timeLabel(point.t)}</text>
        ))}
        {area && <path d={area} fill={'url(#' + gradient + ')'} />}
        {line && <path d={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />}
        {last && <circle cx={x(last)} cy={y(last.v)} r="3" fill={color} />}
        {selected && <circle cx={x(selected)} cy={y(selected.v)} r="4" fill={color} stroke="var(--bg-card)" />}
      </svg>
      {selected && <output className="resource-chart-tooltip">{new Date(selected.t * 1000).toLocaleString()} · {selected.v}%</output>}
    </div>
  );
}

