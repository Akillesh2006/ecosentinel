import React, { useMemo } from 'react';
import { ArrowRight, Radio } from 'lucide-react';
import type {
  HealthState,
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
  TimeRangePreset,
} from '../../types';
import { deriveAssessmentVerdict } from '../../utils/verdict';
import {
  computeAdaptiveGapThresholdMs,
  parseTimestampMs,
  resolveRequestedTimeDomain,
  segmentChronologicalSeries,
} from '../charts/chartUtils';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { CountUpValue } from '../ui/CountUpValue';
import { Skeleton } from '../ui/Skeleton';
import { HeroStationFinder } from './HeroStationFinder';
import styles from './Home.module.css';

export interface HomeHeroReadingProps {
  selectedLocation?: LocationDetail | null;
  measurementsData?: LocationMeasurementsResponse | null;
  assessmentData?: RiskAssessmentResponse | null;
  timeRange?: TimeRangePreset;
  isLoadingMeasurements?: boolean;
  health?: HealthState;
  onExploreStations: () => void;
}

interface SparklineSegment {
  linePath: string;
  areaPath: string;
}

interface SparklineDot {
  cx: number;
  cy: number;
}

function deriveTrendLabels(
  timeRange: TimeRangePreset | undefined,
  measurements: LocationMeasurementsResponse | null,
  paramCode: string
): { trendLabel: string; ariaLabel: string } {
  const reqFrom = parseTimestampMs(measurements?.requested_from_utc);
  const reqTo = parseTimestampMs(measurements?.requested_to_utc);
  let spanMs = Number.isFinite(reqFrom) && Number.isFinite(reqTo) && reqTo > reqFrom ? reqTo - reqFrom : 0;

  if (spanMs === 0 && measurements?.measurements?.length) {
    const times = measurements.measurements
      .map((m) => parseTimestampMs(m.datetime_to_utc || m.datetime_from_utc))
      .filter((t) => Number.isFinite(t));
    if (times.length >= 2) {
      spanMs = Math.max(...times) - Math.min(...times);
    }
  }

  if (timeRange === '30d' || spanMs > 14 * 24 * 3600 * 1000) {
    return { trendLabel: '30-day trend', ariaLabel: '30-day concentration sparkline' };
  }
  if (timeRange === '7d' || spanMs > 36 * 3600 * 1000) {
    return { trendLabel: '7-day trend', ariaLabel: '7-day concentration sparkline' };
  }
  if (
    spanMs > 0 &&
    spanMs <= 10 * 3600 * 1000 &&
    (paramCode === 'co' || paramCode === 'o3')
  ) {
    return { trendLabel: '8-hour trend', ariaLabel: '8-hour concentration sparkline' };
  }
  return { trendLabel: '24-hour trend', ariaLabel: '24-hour concentration sparkline' };
}

/**
 * Data-first Home hero card featuring a 72px Space Grotesk count-up reading,
 * status-tinted ambient gradient, verdict pill, CPCB multiplier, and gap-preserving sparkline.
 */
export const HomeHeroReading: React.FC<HomeHeroReadingProps> = ({
  selectedLocation,
  measurementsData,
  assessmentData,
  timeRange,
  isLoadingMeasurements = false,
  health,
  onExploreStations,
}) => {
  const safeMeasurements = useMemo(() => {
    if (!measurementsData) return null;
    if (selectedLocation && measurementsData.location_id !== selectedLocation.id) {
      return null;
    }
    return measurementsData;
  }, [measurementsData, selectedLocation]);

  const safeAssessment = useMemo(() => {
    if (!assessmentData) return null;
    if (selectedLocation && assessmentData.location_id !== selectedLocation.id) {
      return null;
    }
    if (safeMeasurements && assessmentData.location_id !== safeMeasurements.location_id) {
      return null;
    }
    if (
      safeMeasurements &&
      assessmentData.parameter.toLowerCase() !== safeMeasurements.parameter.toLowerCase()
    ) {
      return null;
    }
    return assessmentData;
  }, [assessmentData, safeMeasurements, selectedLocation]);

  const verdict = useMemo(() => {
    const derived = deriveAssessmentVerdict(safeAssessment);
    if (derived) return derived;
    if (selectedLocation) {
      return {
        tone: 'muted' as const,
        chipLabel: 'Average Unavailable',
        headline: 'Governed compliance assessment is pending or unavailable for this station.',
      };
    }
    return {
      tone: 'muted' as const,
      chipLabel: 'Awaiting Data',
      headline: 'Select a monitoring station to view live compliance.',
    };
  }, [safeAssessment, selectedLocation]);

  const avg = safeAssessment?.calculated_average;
  const hasAvg = typeof avg === 'number' && Number.isFinite(avg);
  const ratio = safeAssessment?.ratio_to_standard;
  const units = safeAssessment?.units || safeMeasurements?.units || 'µg/m³';
  const paramLabel =
    safeAssessment?.parameter_display_name || safeMeasurements?.parameter_display_name || 'PM2.5';
  const paramCode = (safeAssessment?.parameter || safeMeasurements?.parameter || '').toLowerCase();
  const avgPeriodLabel =
    safeAssessment?.averaging_period_label ||
    (paramCode === 'co' || paramCode === 'o3' ? '8-hour' : '24-hour');

  const { trendLabel, ariaLabel: sparklineAriaLabel } = useMemo(
    () => deriveTrendLabels(timeRange, safeMeasurements, paramCode),
    [timeRange, safeMeasurements, paramCode]
  );

  // Derive independent timestamp-proportional SVG segments preserving missing intervals
  const sparkline = useMemo(() => {
    const rawPts = (safeMeasurements?.measurements || [])
      .filter((m) => !m.is_missing && typeof m.value === 'number' && Number.isFinite(m.value) && m.value >= 0)
      .map((m) => ({
        value: m.value,
        timestampMs: parseTimestampMs(m.datetime_to_utc || m.datetime_from_utc),
      }))
      .filter((p) => Number.isFinite(p.timestampMs));

    const maxGapMs = computeAdaptiveGapThresholdMs(safeMeasurements, rawPts);
    const segments = segmentChronologicalSeries(rawPts, maxGapMs);
    const allPts = segments.flat();
    if (allPts.length === 0) return null;

    const minObsMs = allPts[0].timestampMs;
    const maxObsMs = allPts[allPts.length - 1].timestampMs;
    const { domainMinTs, domainMaxTs } = resolveRequestedTimeDomain(
      safeMeasurements?.requested_from_utc,
      safeMeasurements?.requested_to_utc,
      minObsMs,
      maxObsMs
    );
    const tsSpan = domainMaxTs - domainMinTs;

    const unitMatches =
      safeAssessment?.standard_threshold !== null &&
      safeAssessment?.standard_threshold !== undefined &&
      (!safeMeasurements?.units ||
        (safeAssessment.standard_unit || safeAssessment.units) === safeMeasurements.units);
    const cpcbLimit = unitMatches ? safeAssessment!.standard_threshold : null;

    const width = 320;
    const height = 96;
    const padY = 10;
    const values = allPts.map((p) => p.value);
    const minV = Math.min(...values);
    const maxV = Math.max(...values, cpcbLimit ?? 0);
    const range = Math.max(1, maxV - minV);

    const xToPx = (ms: number) =>
      tsSpan <= 0 ? width / 2 : ((ms - domainMinTs) / tsSpan) * width;
    const yToPx = (v: number) =>
      height - padY - ((v - minV) / range) * (height - padY * 2);

    const segmentPaths: SparklineSegment[] = [];
    const singleDots: SparklineDot[] = [];

    for (const seg of segments) {
      if (seg.length === 1) {
        singleDots.push({
          cx: Number(xToPx(seg[0].timestampMs).toFixed(1)),
          cy: Number(yToPx(seg[0].value).toFixed(1)),
        });
        continue;
      }

      const coords = seg.map((p) => ({
        x: xToPx(p.timestampMs),
        y: yToPx(p.value),
      }));
      const linePath = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
      const firstX = coords[0].x.toFixed(1);
      const lastX = coords[coords.length - 1].x.toFixed(1);
      const areaPath = `${linePath} L ${lastX} ${height} L ${firstX} ${height} Z`;
      segmentPaths.push({ linePath, areaPath });
    }

    const cpcbY =
      typeof cpcbLimit === 'number'
        ? height - padY - ((cpcbLimit - minV) / range) * (height - padY * 2)
        : null;

    return { width, height, segmentPaths, singleDots, cpcbY };
  }, [safeMeasurements, safeAssessment]);

  const statusToneClass =
    verdict.tone === 'anomaly'
      ? styles.heroAnomaly
      : verdict.tone === 'elevated'
      ? styles.heroElevated
      : verdict.tone === 'normal'
      ? styles.heroNormal
      : styles.heroNeutral;

  const isBackendWaking = Boolean(health && !health.data);

  const unavailableHeading = (() => {
    if (!selectedLocation) return 'Select a monitoring station';
    if (safeAssessment?.status === 'insufficient_data') {
      return `Insufficient data for ${selectedLocation.name}`;
    }
    if (safeAssessment?.status === 'historical_data' || safeAssessment?.freshness_state === 'historical') {
      return `Historical archive at ${selectedLocation.name}`;
    }
    if (
      safeAssessment?.status === 'stale_data' ||
      safeAssessment?.freshness_state === 'stale' ||
      safeMeasurements?.is_stale ||
      selectedLocation.is_stale
    ) {
      return `Stale telemetry at ${selectedLocation.name}`;
    }
    return `Average unavailable for ${selectedLocation.name}`;
  })();

  return (
    <div className={`${styles.hero} ${statusToneClass}`}>
      <div className={styles.heroGrid}>
        <div className={styles.heroReadingLayout}>
          <div className={styles.heroReadingLeft}>
            <div className={styles.eyebrowRow}>
              <Badge tone={verdict.tone} dot>
                {verdict.chipLabel}
              </Badge>
              <span className={styles.heroLocationMeta}>
                {selectedLocation
                  ? `${selectedLocation.locality || 'India'} · ${selectedLocation.name}`
                  : 'India Ambient Monitoring Network'}
              </span>
            </div>

            {isLoadingMeasurements && !hasAvg ? (
              <div className={styles.heroSkeletonStack}>
                <Skeleton width="180px" height="64px" />
                <Skeleton width="280px" height="20px" />
              </div>
            ) : hasAvg ? (
              <>
                <div className={styles.heroValueRow}>
                  <CountUpValue
                    value={avg}
                    decimals={1}
                    className={`${styles.heroDisplayValue} eco-tabular`}
                  />
                  <div className={styles.heroUnitCol}>
                    <span className={styles.heroParamTag}>{paramLabel}</span>
                    <span className={styles.heroUnitLabel}>
                      {units} ({avgPeriodLabel} avg)
                    </span>
                  </div>
                </div>

                <div className={styles.heroMetaPills}>
                  {typeof ratio === 'number' &&
                    Number.isFinite(ratio) &&
                    safeAssessment?.standard_threshold !== null &&
                    safeAssessment?.standard_threshold !== undefined && (
                      <span className={`${styles.multiplierPill} eco-tabular`}>
                        {ratio.toFixed(2)}× CPCB limit ({safeAssessment.standard_threshold} {units})
                      </span>
                    )}
                  <span className={styles.heroOneLiner}>{verdict.headline}</span>
                </div>
              </>
            ) : isBackendWaking && !selectedLocation ? (
              <div className={styles.calmEmptyBox}>
                <p className={styles.heroTitle}>Waking the data service…</p>
                <p className={styles.heroSubtitle}>
                  Live station readings appear automatically as soon as the API responds.
                </p>
              </div>
            ) : selectedLocation ? (
              <div className={styles.calmEmptyBox}>
                <h2 className={styles.heroTitle}>{unavailableHeading}</h2>
                <p className={styles.heroSubtitle}>{verdict.headline}</p>
              </div>
            ) : (
              <div className={styles.calmEmptyBox}>
                <h2 className={styles.heroTitle}>Select a monitoring station</h2>
                <p className={styles.heroSubtitle}>
                  Search any Indian city below to inspect verified hourly air-quality telemetry.
                </p>
              </div>
            )}
          </div>

          <div className={styles.heroReadingRight}>
            {sparkline ? (
              <div className={styles.sparklineCard}>
                <div className={styles.sparklineHeader}>
                  <span>{trendLabel}</span>
                  <span className="eco-mono">{safeMeasurements?.total_observations ?? 0} pts</span>
                </div>
                <svg
                  viewBox={`0 0 ${sparkline.width} ${sparkline.height}`}
                  className={styles.sparklineSvg}
                  aria-label={sparklineAriaLabel}
                >
                  <defs>
                    <linearGradient id="heroSparkFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--eco-teal)" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="var(--eco-teal)" stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="heroSparkStroke" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="var(--eco-teal)" />
                      <stop offset="100%" stopColor="var(--eco-lime)" />
                    </linearGradient>
                  </defs>
                  {sparkline.cpcbY !== null &&
                    sparkline.cpcbY >= 4 &&
                    sparkline.cpcbY <= sparkline.height - 4 && (
                      <line
                        x1="0"
                        y1={sparkline.cpcbY}
                        x2={sparkline.width}
                        y2={sparkline.cpcbY}
                        stroke="var(--eco-status-elevated)"
                        strokeWidth="1"
                        strokeDasharray="4 4"
                        opacity="0.7"
                      />
                    )}
                  {sparkline.segmentPaths.map((seg, idx) => (
                    <g key={`spark-seg-${idx}`}>
                      <path d={seg.areaPath} fill="url(#heroSparkFill)" />
                      <path
                        d={seg.linePath}
                        fill="none"
                        stroke="url(#heroSparkStroke)"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={styles.sparklineDraw}
                      />
                    </g>
                  ))}
                  {sparkline.singleDots.map((dot, idx) => (
                    <circle
                      key={`spark-dot-${idx}`}
                      cx={dot.cx}
                      cy={dot.cy}
                      r={2.8}
                      fill="var(--eco-teal-text)"
                      stroke="var(--eco-bg-canvas)"
                      strokeWidth="1"
                    />
                  ))}
                </svg>
              </div>
            ) : (
              <div className={styles.heroActions}>
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={<Radio size={15} />}
                  rightIcon={<ArrowRight size={14} />}
                  onClick={onExploreStations}
                >
                  Explore Stations
                </Button>
              </div>
            )}
          </div>
        </div>

        <HeroStationFinder onGoToStations={onExploreStations} />
      </div>
    </div>
  );
};
