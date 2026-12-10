import React, { useId, useState } from 'react';
import type { MeasurementPoint } from '../types';
import { Card, CardDescription, CardHeader, CardTitle } from './ui/Card';
import { EmptyState } from './ui/EmptyState';
import {
  ChartAxes,
  ChartContainer,
  ChartLegend,
  ChartTooltip,
  ThresholdLines,
  buildXTicks,
  computeAdaptiveGapThresholdMs,
  computeYDomain,
  parseTimestampMs,
  resolveRequestedTimeDomain,
  segmentChronologicalSeries,
  type LegendEntry,
  type ThresholdSpec,
} from './charts';
import chartStyles from './charts/Charts.module.css';

export interface AirQualityChartProps {
  measurements: MeasurementPoint[];
  units: string;
  parameterDisplayName: string;
  stationName: string;
  cpcbLimit?: number | null;
  cpcbUnit?: string | null;
  whoGuideline?: number | null;
  whoUnit?: string | null;
  parameterCode?: string;
  expectedObservations?: number | null;
  requestedFromUtc?: string | null;
  requestedToUtc?: string | null;
}

const VIEW_W = 760;
const VIEW_H = 266;
const PAD_L = 54;
const PAD_R = 24;
const PAD_T = 24;
const PAD_B = 40;

/**
 * Interactive gap-aware SVG time-series chart for station pollutant telemetry.
 * Sorts valid readings chronologically, applies adaptive interval-aware gap breaks without
 * interpolation, overlays unit-compatible CPCB/WHO benchmarks, and displays dual IST/UTC tooltips.
 */
export const AirQualityChart: React.FC<AirQualityChartProps> = ({
  measurements,
  units,
  parameterDisplayName,
  stationName,
  cpcbLimit,
  cpcbUnit,
  whoGuideline,
  whoUnit,
  parameterCode,
  expectedObservations,
  requestedFromUtc,
  requestedToUtc,
}) => {
  const gradId = useId().replace(/:/g, '');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const validPoints = measurements
    .filter((m) => !m.is_missing && m.value !== null && Number.isFinite(m.value))
    .map((m) => ({
      raw: m,
      timestampMs: parseTimestampMs(m.datetime_to_utc || m.datetime_from_utc),
      value: m.value as number,
    }))
    .filter((p) => Number.isFinite(p.timestampMs));

  if (validPoints.length === 0) {
    return (
      <Card padding="md" variant="default">
        <EmptyState
          title="No measurement data points available to plot"
          description={`No non-missing ${parameterDisplayName} readings exist in this window for ${stationName}.`}
        />
      </Card>
    );
  }

  const maxGapMs = computeAdaptiveGapThresholdMs(
    {
      measurements,
      expected_observations: expectedObservations,
      requested_from_utc: requestedFromUtc,
      requested_to_utc: requestedToUtc,
    },
    validPoints
  );
  const segments = segmentChronologicalSeries(validPoints, maxGapMs);
  const gapCount = Math.max(0, segments.length - 1);
  const sortedPoints = segments.flat();

  // Preserve requested observation window X-domain when valid so leading/trailing gaps remain visible
  const minObsMs = sortedPoints[0].timestampMs;
  const maxObsMs = sortedPoints[sortedPoints.length - 1].timestampMs;
  const { domainMinTs, domainMaxTs } = resolveRequestedTimeDomain(
    requestedFromUtc,
    requestedToUtc,
    minObsMs,
    maxObsMs
  );
  const tsSpan = Math.max(1, domainMaxTs - domainMinTs);

  const candidateThresholds: ThresholdSpec[] = [];
  if (
    cpcbLimit !== null &&
    cpcbLimit !== undefined &&
    Number.isFinite(cpcbLimit) &&
    (!cpcbUnit || cpcbUnit === units)
  ) {
    candidateThresholds.push({
      id: 'cpcb',
      label: `CPCB ${cpcbLimit} ${units}`,
      value: cpcbLimit,
      color: 'var(--eco-status-elevated-text)',
      dashArray: '6 4',
    });
  }
  const paramLower = (parameterCode || '').toLowerCase();
  if (
    paramLower !== 'co' &&
    whoGuideline !== null &&
    whoGuideline !== undefined &&
    Number.isFinite(whoGuideline) &&
    (!whoUnit || whoUnit === units)
  ) {
    candidateThresholds.push({
      id: 'who',
      label: `WHO ${whoGuideline} ${units}`,
      value: whoGuideline,
      color: 'var(--eco-status-anomaly-text)',
      dashArray: '3 3',
    });
  }

  const { minVal, maxVal, ticks: yTicks } = computeYDomain(
    sortedPoints.map((p) => p.value),
    candidateThresholds.map((t) => t.value)
  );
  const valSpan = Math.max(1e-6, maxVal - minVal);

  const plotW = VIEW_W - PAD_L - PAD_R;
  const plotH = VIEW_H - PAD_T - PAD_B;
  const plotBottom = PAD_T + plotH;

  const xToPx = (ms: number) =>
    domainMaxTs === domainMinTs
      ? PAD_L + plotW / 2
      : PAD_L + ((ms - domainMinTs) / tsSpan) * plotW;
  const yToPx = (val: number) => PAD_T + plotH - ((val - minVal) / valSpan) * plotH;

  const thresholds = candidateThresholds.filter((t) => {
    if (!Number.isFinite(t.value)) return false;
    const y = yToPx(t.value);
    return y >= PAD_T - 2 && y <= plotBottom - 4;
  });

  const xTicks = buildXTicks(domainMinTs, domainMaxTs, PAD_L, plotW, 5);
  const activePoint = selectedIndex !== null ? sortedPoints[selectedIndex] : null;

  const legendItems: LegendEntry[] = [
    {
      id: 'measured',
      label: `Observed ${parameterDisplayName} (${units})`,
      color: 'var(--eco-teal)',
      kind: 'line',
    },
  ];
  thresholds.forEach((t) => {
    legendItems.push({
      id: t.id,
      label: t.label,
      color: t.color,
      kind: 'dashed',
    });
  });

  const ariaLabel = `Time series chart of ${parameterDisplayName} at ${stationName}`;

  return (
    <Card padding="md" variant="default">
      <CardHeader>
        <div>
          <CardTitle>{parameterDisplayName} Hourly Telemetry Profile</CardTitle>
          <CardDescription>
            Click any observation point to inspect recorded timestamp details.
          </CardDescription>
        </div>
      </CardHeader>

      <ChartContainer
        ariaLabel={ariaLabel}
        viewBoxWidth={VIEW_W}
        viewBoxHeight={VIEW_H}
        tooltip={
          activePoint ? (
            <ChartTooltip
              valueLabel={
                activePoint.value % 1 === 0
                  ? String(activePoint.value)
                  : Number(activePoint.value.toFixed(2)).toString()
              }
              units={units}
              localTime={activePoint.raw.datetime_to_local || activePoint.raw.datetime_from_local}
              utcTime={activePoint.raw.datetime_to_utc || activePoint.raw.datetime_from_utc}
            />
          ) : undefined
        }
        footer={<ChartLegend items={legendItems} gapCount={gapCount} />}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--eco-teal)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--eco-teal)" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`${gradId}-stroke`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--eco-teal)" />
            <stop offset="100%" stopColor="var(--eco-lime)" />
          </linearGradient>
        </defs>

        <ChartAxes
          plotLeft={PAD_L}
          plotRight={VIEW_W - PAD_R}
          plotTop={PAD_T}
          plotBottom={plotBottom}
          yTicks={yTicks}
          yToPx={yToPx}
          xTicks={xTicks}
          yAxisUnit={units}
        />

        <ThresholdLines
          thresholds={thresholds}
          plotLeft={PAD_L}
          plotRight={VIEW_W - PAD_R}
          plotTop={PAD_T}
          plotBottom={plotBottom}
          yToPx={yToPx}
        />

        {segments.map((seg, sIdx) => {
          const pts = seg.map((p) => `${xToPx(p.timestampMs).toFixed(1)},${yToPx(p.value).toFixed(1)}`);
          const firstX = xToPx(seg[0].timestampMs).toFixed(1);
          const lastX = xToPx(seg[seg.length - 1].timestampMs).toFixed(1);
          const areaPts = `${pts.join(' ')} ${lastX},${plotBottom} ${firstX},${plotBottom}`;
          return (
            <g key={`seg-${sIdx}`}>
              {seg.length > 1 && <polygon points={areaPts} fill={`url(#${gradId})`} />}
              {seg.length > 1 && (
                <polyline
                  points={pts.join(' ')}
                  fill="none"
                  stroke={`url(#${gradId}-stroke)`}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={chartStyles.animatedStroke}
                />
              )}
            </g>
          );
        })}

        {activePoint && (
          <line
            x1={xToPx(activePoint.timestampMs)}
            y1={PAD_T}
            x2={xToPx(activePoint.timestampMs)}
            y2={plotBottom}
            stroke="var(--eco-teal-border)"
            strokeWidth={1.2}
            strokeDasharray="3 3"
          />
        )}

        {sortedPoints.map((pt, idx) => {
          const cx = xToPx(pt.timestampMs);
          const cy = yToPx(pt.value);
          const isSelected = selectedIndex === idx;
          return (
            <circle
              key={`pt-${idx}`}
              cx={cx}
              cy={cy}
              r={isSelected ? 5.5 : 3.6}
              fill={isSelected ? 'var(--eco-lime)' : 'var(--eco-teal-text)'}
              stroke="var(--eco-bg-canvas)"
              strokeWidth={1.5}
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedIndex(isSelected ? null : idx)}
            />
          );
        })}
      </ChartContainer>
    </Card>
  );
};
