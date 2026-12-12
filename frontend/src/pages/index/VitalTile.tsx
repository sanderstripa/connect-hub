import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { WarningOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Card } from 'antd';

import ResourceChart from './ResourceChart';
import type { ResourcePoint } from './useOverviewHistory';
import OverviewRangeSelect from './OverviewRangeSelect';
import type { OverviewRange } from './OverviewRangeSelect';

interface VitalTileProps {
  available?: boolean;
  resource?: 'cpu' | 'memory' | 'swap' | 'disk';
  icon: ReactNode;
  label: string;
  percent: number;
  detail: string;
  extraContent?: ReactNode;
  footLeft: ReactNode;
  footRight: ReactNode;
  data: ResourcePoint[];
  isMobile: boolean;
  range?: OverviewRange;
  onRangeChange?: (range: OverviewRange) => void;
}

const warningLabels = {
  cpu: { warning: 'resourceWarnings.cpu.warning', critical: 'resourceWarnings.cpu.critical' },
  memory: { warning: 'resourceWarnings.memory.warning', critical: 'resourceWarnings.memory.critical' },
  swap: { warning: 'resourceWarnings.swap.warning', critical: 'resourceWarnings.swap.critical' },
  disk: { warning: 'resourceWarnings.disk.warning', critical: 'resourceWarnings.disk.critical' },
} as const;

const ignoreRangeChange = () => undefined;

export default function VitalTile({
  available = true,
  resource,
  icon,
  label,
  percent,
  detail,
  extraContent,
  footLeft,
  footRight,
  data,
  isMobile,
  range = 2,
  onRangeChange = ignoreRangeChange,
}: VitalTileProps) {
  const labelId = useId();
  const { t } = useTranslation();
  const thresholds = resource === 'memory' ? [85, 95] : resource === 'swap' ? [50, 85] : [80, 95];
  const [cpuLevel, setCpuLevel] = useState(0);
  const cpuHigh = resource === 'cpu' && available && percent >= thresholds[0];
  const cpuVeryHigh = resource === 'cpu' && available && percent >= thresholds[1];
  useEffect(() => {
    const timer = window.setTimeout(() => setCpuLevel(cpuHigh ? 1 : 0), cpuHigh ? 60_000 : 0);
    return () => window.clearTimeout(timer);
  }, [cpuHigh]);
  const [cpuCritical, setCpuCritical] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCpuCritical(cpuVeryHigh), cpuVeryHigh ? 60_000 : 0);
    return () => window.clearTimeout(timer);
  }, [cpuVeryHigh]);
  const sustained = (threshold: number) => percent >= threshold &&
    (resource !== 'cpu' || (threshold === thresholds[1] ? cpuCritical : cpuLevel > 0));
  const severity = available && resource ? sustained(thresholds[1]) ? 'critical' : sustained(thresholds[0]) ? 'warning' : undefined : undefined;
  const color = severity === 'critical' ? '#ff4d4f' : severity === 'warning' ? '#fa8c16' : undefined;

  return (
    <Card
      hoverable
      className="ov-tile"
      styles={{ body: { padding: 0 } }}
      role="group"
      aria-labelledby={labelId}
    >
      <div className="ov-tile-head">
        <span className="ov-tile-icon">{icon}</span>
        <span className="ov-kicker" id={labelId}>
          {label}
        </span>
      </div>

      <div className="ov-tile-value" style={{ color }}>
        <span className="ov-tile-number" style={{ color }}>{available ? percent.toFixed(1) : '—'}</span>
        {available && <span className="ov-tile-unit" style={{ color }}>%</span>}
      </div>

      <div className="ov-tile-detail">{available ? detail : '—'}</div>

      {severity && resource && <div role="status" style={{ color, fontSize: 12 }}><WarningOutlined aria-hidden /> {t(warningLabels[resource][severity])}</div>}
      {extraContent}

      <div className="ov-tile-foot">
        <span dir="auto">{available ? footLeft : '—'}</span>
        <span dir="auto">{available ? footRight : '—'}</span>
      </div>

      <div className="ov-range-toolbar">
        <OverviewRangeSelect value={range} onChange={onRangeChange} />
      </div>
      <div className="ov-tile-chart">
        <ResourceChart data={data} label={label} color={color} height={isMobile ? (extraContent ? 66 : 78) : 98} />
      </div>
    </Card>
  );
}
