import { useId, useMemo } from 'react';
import type { ReactNode } from 'react';
import { Card, theme } from 'antd';

import { Sparkline } from '@/components/viz';
import { useChartTheme } from '@/hooks/useTheme';
import { mean, peak } from './useOverviewHistory';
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
  data: number[];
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
  const { token } = theme.useToken();
  const { isDark, colors } = useChartTheme();
  const labelId = useId();
  const meanColor = token.colorTextTertiary;

  const referenceLines = useMemo(
    () => (data.length > 1 ? [{ y: mean(data), dash: '3 4', color: meanColor }] : []),
    [data, meanColor],
  );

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
        <Sparkline
          data={data}
          height={extraContent ? 27 : isMobile ? 39 : 61}
          strokeWidth={1.5}
          fillOpacity={0}
          presentation="dots"
          showGrid={false}
          showMarker={false}
          valueMax={peak(data) > 0 ? null : 100}
          stroke={isDark ? colors.chartSecondary : "#26272a"}
          referenceLines={referenceLines}
          yFormatter={(v) => `${v.toFixed(0)}%`}
          name1={label}
        />
      </div>
    </Card>
  );
}
