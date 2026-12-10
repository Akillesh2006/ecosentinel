import React, { useId, useState } from 'react';
import { Radio, ArrowRight } from 'lucide-react';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../../types';
import { Card, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { SkeletonChart } from '../ui/Skeleton';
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
} from '../charts';
import styles from './Home.module.css';
import chartStyles from '../charts/Charts.module.css';

export interface OverviewPreviewChartProps {
  selectedLocation?: LocationDetail | null;
  measurementsData?: LocationMeasurementsResponse | null;
  assessmentData?: RiskAssessmentResponse | null;
  isLoadingMeasurements?: boolean;
  onExploreStations: () => void;
}

const VIEW_W = 760;
const VIEW_H = 244;
const PAD_L = 54;
const PAD_R = 24;
const PAD_T = 24;
const PAD_B = 40;

/**
 * Verified OpenAQ observation preview chart on the Home workspace.
 * Displays an explicit empty or loading state when telemetry is unavailable,
 * never renders hardcoded sample points, and breaks polylines cleanly at >90m gaps.
 */
export const OverviewPreviewChart: React.FC<OverviewPreviewChartProps> = ({
  selectedLocation,
  measurementsData,
  assessmentData,
  isLoadingMeasurements = false,
  onExploreStations,
}) => {
  const gradId = useId().replace(/:/g, '');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  if (isLoadingMeasurements) {
    return (
      <Card padding="md" variant="default">
        <CardHeader>
          <div>
            <CardTitle>Loading verified observations...</CardTitle>
            <CardDescription>
              Retrieving timestamped telemetry from OpenAQ v3 for {selectedLocation?.name || 'selected station'}.
            </CardDescription>
          </div>
          <Badge tone="info" dot>
            Fetching
          </Badge>
        </CardHeader>
        <SkeletonChart label="Fetching OpenAQ telemetry" />
      </Card>
    );
  }

  const safeMeasurements =
    measurementsData && (!selectedLocation || measurementsData.location_id === selectedLocation.id)
      ? measurementsData
      : null;

  const validPoints = (safeMeasurements?.measurements || [])
    .filter((m) => !m.is_missing && m.value !== null && Number.isFinite(m.value))
    .map((m) => {
      const ts = parseTimestampMs(m.datetime_to_utc || m.datetime_from_utc);
      return {
        raw: m,
        timestampMs: ts,
        value: m.value as number,
      };
    })
    .filter((p) => Number.isFinite(p.timestampMs));

  if (!safeMeasurements || validPoints.length === 0) {
    return (
      <Card padding="md" variant="default">
        <CardHeader>
          <div>
            <CardTitle>Verified Observation Preview</CardTitle>
            <CardDescription>
              Hourly physical sensor measurements render here once a station is loaded.
            </CardDescription>
          </div>
          <Badge tone="muted">No Active Stream</Badge>
        </CardHeader>
        <EmptyState
          icon={<Radio size={24} />}
          title="No verified observations available"
          description="Select an Indian monitoring station in the Stations workspace to retrieve live or historical OpenAQ v3 telemetry."
          actions={
            <Button variant="primary" size="sm" rightIcon={<ArrowRight size={14} />} onClick={onExploreStations}>
              Open Stations Workspace
            </Button>
          }
        />
      </Card>
    );
  }

  const maxGapMs = computeAdaptiveGapThresholdMs(safeMeasurements, validPoints);
  const segments = segmentChronologicalSeries(validPoints, maxGapMs);
  const gapCount = Math.max(0, segments.length - 1);
  const sortedPoints = segments.flat();

  // Preserve full requested window X-domain when valid so missing gaps stay visually true
  const reqToMs = parseTimestampMs(safeMeasurements.requested_to_utc);
  const minObsMs = sortedPoints[0].timestampMs;
  const maxObsMs = sortedPoints[sortedPoints.length - 1].timestampMs;
  const { domainMinTs, domainMaxTs } = resolveRequestedTimeDomain(
    safeMeasurements.requested_from_utc,
    safeMeasurements.requested_to_utc,
    minObsMs,
    maxObsMs
  );
  const tsSpan = Math.max(1, domainMaxTs - domainMinTs);

  const paramLower = safeMeasurements.parameter.toLowerCase();
  const matchedAssessment =
    assessmentData &&
    (!selectedLocation || assessmentData.location_id === selectedLocation.id) &&
    assessmentData.location_id === safeMeasurements.location_id &&
    assessmentData.parameter?.toLowerCase() === paramLower
      ? assessmentData
      : null;

  const candidateThresholds: ThresholdSpec[] = [];
  if (
    matchedAssessment?.standard_threshold !== null &&
    matchedAssessment?.standard_threshold !== undefined &&
    Number.isFinite(matchedAssessment.standard_threshold) &&
    (matchedAssessment.standard_unit || matchedAssessment.units) === safeMeasurements.units
  ) {
    candidateThresholds.push({
      id: 'cpcb',
      label: `CPCB ${matchedAssessment.standard_threshold}`,
      value: matchedAssessment.standard_threshold,
      color: 'var(--eco-status-elevated-text)',
      dashArray: '6 4',
    });
  }
  if (
    paramLower !== 'co' &&
    matchedAssessment?.secondary_benchmark_threshold !== null &&
    matchedAssessment?.secondary_benchmark_threshold !== undefined &&
    Number.isFinite(matchedAssessment.secondary_benchmark_threshold) &&
    (matchedAssessment.secondary_benchmark_unit || matchedAssessment.units) === safeMeasurements.units
  ) {
    candidateThresholds.push({
      id: 'who',
      label: `WHO ${matchedAssessment.secondary_benchmark_threshold}`,
      value: matchedAssessment.secondary_benchmark_threshold,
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
  const yToPx = (v: number) => PAD_T + plotH - ((v - minVal) / valSpan) * plotH;

  // Keep only benchmarks actually drawn within the visible Y plot range
  const thresholds = candidateThresholds.filter((t) => {
    if (!Number.isFinite(t.value)) return false;
    const y = yToPx(t.value);
    return y >= PAD_T - 2 && y <= plotBottom - 4;
  });

  const xTicks = buildXTicks(domainMinTs, domainMaxTs, PAD_L, plotW, 5);
  const activePoint = selectedIndex !== null ? sortedPoints[selectedIndex] : null;

  const legendItems: LegendEntry[] = [
    {
      id: 'series',
      label: `${safeMeasurements.parameter_display_name} (${safeMeasurements.units})`,
      color: 'var(--eco-teal)',
      kind: 'line',
    },
  ];
  thresholds.forEach((t) => {
    legendItems.push({ id: t.id, label: t.label, color: t.color, kind: 'dashed' });
  });

  const ariaLabel = `${safeMeasurements.parameter_display_name} verified observation time-series chart for ${safeMeasurements.station_name}`;

  const benchmarkUnavailable = thresholds.length === 0;
  const benchmarkUnavailableMessage = !benchmarkUnavailable
    ? ''
    : candidateThresholds.length > 0
      ? ' Reference benchmark lies above plotted scale.'
      : ' Benchmark unavailable until unit-matched assessment is loaded.';

  const freshnessState = matchedAssessment?.freshness_state?.toLowerCase();
  const assessmentStatus = matchedAssessment?.status;
  const integrityText = `${safeMeasurements.data_integrity_notice || ''} ${safeMeasurements.stale_message || ''}`.toLowerCase();
  const retrievedMs = parseTimestampMs(safeMeasurements.retrieved_at_utc);
  const referenceNowMs = Number.isFinite(retrievedMs) ? retrievedMs : Date.now();
  const sensorLastMs = parseTimestampMs(
    safeMeasurements.sensor_datetime_last_utc ||
      matchedAssessment?.sensor_datetime_last_utc ||
      selectedLocation?.datetime_last_utc
  );
  const sensorAgeMs = Number.isFinite(sensorLastMs) ? referenceNowMs - sensorLastMs : NaN;
  const windowAgeMs =
    Number.isFinite(reqToMs) && Number.isFinite(retrievedMs) ? retrievedMs - reqToMs : NaN;

  const isHistoricalStream =
    freshnessState === 'historical' ||
    assessmentStatus === 'historical_data' ||
    integrityText.includes('historical') ||
    integrityText.includes('archive') ||
    (Number.isFinite(sensorAgeMs) && sensorAgeMs > 30 * 24 * 3600 * 1000) ||
    (!freshnessState && Number.isFinite(windowAgeMs) && windowAgeMs > 30 * 24 * 3600 * 1000);

  const isStaleStream =
    !isHistoricalStream &&
    Boolean(
      freshnessState === 'stale' ||
        assessmentStatus === 'stale_data' ||
        safeMeasurements.is_stale ||
        selectedLocation?.is_stale ||
        (Number.isFinite(sensorAgeMs) && sensorAgeMs > 24 * 3600 * 1000)
    );

  const isExplicitUnavailableStream =
    freshnessState === 'unavailable' || assessmentStatus === 'unavailable';

  // Do not infer current status merely from `!is_stale`; require explicit fresh metadata
  // or a verified recent sensor timestamp relative to retrieval time.
  const hasVerifiedCurrentStream =
    !isHistoricalStream &&
    !isStaleStream &&
    !isExplicitUnavailableStream &&
    (freshnessState === 'fresh' ||
      (Number.isFinite(sensorAgeMs) && sensorAgeMs <= 24 * 3600 * 1000));

  const streamBadge: { label: string; tone: 'normal' | 'elevated' | 'historical' | 'muted' } =
    isHistoricalStream
      ? { label: 'Historical Archive', tone: 'historical' }
      : isStaleStream
      ? { label: 'Stale Window', tone: 'elevated' }
      : hasVerifiedCurrentStream
      ? { label: 'Verified Stream', tone: 'normal' }
      : { label: 'Freshness Unavailable', tone: 'muted' };

  return (
    <Card padding="md" variant="default">
      <CardHeader>
        <div>
          <CardTitle>
            {safeMeasurements.station_name} — {safeMeasurements.parameter_display_name} Verified Trend
          </CardTitle>
          <CardDescription>
            Showing {validPoints.length} physical observations ({safeMeasurements.units}). Missing intervals remain broken without interpolation.
            {benchmarkUnavailableMessage}
          </CardDescription>
        </div>
        <div className={styles.previewHeaderMeta}>
          <Badge tone={streamBadge.tone}>{streamBadge.label}</Badge>
          <Button variant="ghost" size="sm" rightIcon={<ArrowRight size={14} />} onClick={onExploreStations}>
            Full Telemetry
          </Button>
        </div>
      </CardHeader>

      <ChartContainer
        ariaLabel={ariaLabel}
        viewBoxWidth={VIEW_W}
        viewBoxHeight={VIEW_H}
        tooltip={
          activePoint ? (
            <ChartTooltip
              valueLabel={activePoint.value.toFixed(2)}
              units={safeMeasurements.units}
              localTime={activePoint.raw.datetime_to_local || activePoint.raw.datetime_from_local}
              utcTime={activePoint.raw.datetime_to_utc || activePoint.raw.datetime_from_utc}
            />
          ) : undefined
        }
        footer={<ChartLegend items={legendItems} gapCount={gapCount} />}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--eco-teal)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--eco-teal)" stopOpacity="0.02" />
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
          yAxisUnit={safeMeasurements.units}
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
          const coordPairs = seg.map((p) => `${xToPx(p.timestampMs).toFixed(1)},${yToPx(p.value).toFixed(1)}`);
          const firstX = xToPx(seg[0].timestampMs).toFixed(1);
          const lastX = xToPx(seg[seg.length - 1].timestampMs).toFixed(1);
          const areaPoints = `${coordPairs.join(' ')} ${lastX},${plotBottom} ${firstX},${plotBottom}`;
          return (
            <g key={`seg-${sIdx}`}>
              {seg.length > 1 && <polygon points={areaPoints} fill={`url(#${gradId})`} />}
              {seg.length > 1 && (
                <polyline
                  points={coordPairs.join(' ')}
                  fill="none"
                  stroke="var(--eco-teal)"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={chartStyles.animatedStroke}
                />
              )}
            </g>
          );
        })}

        {sortedPoints.map((pt, idx) => {
          const cx = xToPx(pt.timestampMs);
          const cy = yToPx(pt.value);
          const isSelected = selectedIndex === idx;
          return (
            <circle
              key={`pt-${idx}`}
              cx={cx}
              cy={cy}
              r={isSelected ? 5.2 : 3.4}
              fill={isSelected ? 'var(--eco-lime)' : 'var(--eco-teal-text)'}
              stroke="var(--eco-bg-canvas)"
              strokeWidth={1.4}
              style={{ cursor: 'pointer' }}
              onClick={() => setSelectedIndex(isSelected ? null : idx)}
            />
          );
        })}
      </ChartContainer>
    </Card>
  );
};

