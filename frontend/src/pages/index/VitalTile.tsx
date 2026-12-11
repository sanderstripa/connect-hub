import { useId } from 'react';
import type { ReactNode } from 'react';
import { Card } from 'antd';

import ResourceChart from './ResourceChart';
import type { ResourcePoint } from './useOverviewHistory';
import OverviewRangeSelect from './OverviewRangeSelect';
import type { OverviewRange } from './OverviewRangeSelect';

interface VitalTileProps {
  available?: boolean;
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

const ignoreRangeChange = () => undefined;

export default function VitalTile({
  available = true,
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

      <div className="ov-tile-value">
        <span className="ov-tile-number">{available ? percent.toFixed(1) : '—'}</span>
        {available && <span className="ov-tile-unit">%</span>}
      </div>

      <div className="ov-tile-detail">{available ? detail : '—'}</div>

      {extraContent}

      <div className="ov-tile-foot">
        <span dir="auto">{available ? footLeft : '—'}</span>
        <span dir="auto">{available ? footRight : '—'}</span>
      </div>

      <div className="ov-range-toolbar">
        <OverviewRangeSelect value={range} onChange={onRangeChange} />
      </div>
      <div className="ov-tile-chart">
        <ResourceChart data={data} label={label} height={isMobile ? (extraContent ? 66 : 78) : 98} />
      </div>
    </Card>
  );
}
