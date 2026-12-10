
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../types';

export type FreshnessCategory = 'historical' | 'stale' | 'unavailable' | 'fresh';

export interface ResolvedFreshness {
  category: FreshnessCategory;
  /** True when fresh observations exist within 3–24h of reference clock. */
  isDelayed: boolean;
  /** Elapsed hours between latest sensor timestamp and reference clock, or null if unknown. */
  diffHours: number | null;
  /** True when at least one non-stale sensor timestamp exists. */
  hasTimestamp: boolean;
  /** True when explicitly marked unavailable (distinct from having no ingested data). */
  isExplicitUnavailable: boolean;
}

/**
 * Resolve observation freshness across components using unified precedence:
 * 1. Historical
 * 2. Stale
 * 3. Unavailable / no verified current evidence
 * 4. Fresh
 *
 * Never infers `fresh` merely because `is_stale` is false without positive freshness metadata
 * or a valid timestamp within 24 hours of the reference clock.
 */
export function resolveFreshness(params: {
  locationDetail?: LocationDetail | null;
  measurementsData?: LocationMeasurementsResponse | null;
  assessmentData?: RiskAssessmentResponse | null;
  nowMs?: number;
}): ResolvedFreshness {
  const { locationDetail, measurementsData, assessmentData, nowMs } = params;

  const freshnessLower = assessmentData?.freshness_state?.trim().toLowerCase() ?? '';
  const statusLower = assessmentData?.status?.trim().toLowerCase() ?? '';

  const timestampUtc =
    measurementsData?.sensor_datetime_last_utc ||
    assessmentData?.sensor_datetime_last_utc ||
    locationDetail?.datetime_last_utc ||
    null;

  const parsedSensorMs = timestampUtc ? new Date(timestampUtc).getTime() : NaN;
  const hasTimestamp = Number.isFinite(parsedSensorMs);

  const retrievedMs = measurementsData?.retrieved_at_utc
    ? new Date(measurementsData.retrieved_at_utc).getTime()
    : NaN;
  const refNowMs = Number.isFinite(retrievedMs) ? retrievedMs : (nowMs ?? Date.now());
  const diffHours = hasTimestamp ? (refNowMs - parsedSensorMs) / (3600 * 1000) : null;

  const isExplicitUnavailable =
    freshnessLower === 'unavailable' || statusLower === 'unavailable';

  // 1. Historical
  if (
    freshnessLower === 'historical' ||
    statusLower === 'historical_data' ||
    (!isExplicitUnavailable && diffHours !== null && diffHours > 720.0)
  ) {
    return {
      category: 'historical',
      isDelayed: false,
      diffHours,
      hasTimestamp,
      isExplicitUnavailable,
    };
  }

  // 2. Stale
  if (
    freshnessLower === 'stale' ||
    statusLower === 'stale_data' ||
    Boolean(locationDetail?.is_stale) ||
    Boolean(measurementsData?.is_stale) ||
    (!isExplicitUnavailable && diffHours !== null && diffHours > 24.0)
  ) {
    return {
      category: 'stale',
      isDelayed: false,
      diffHours,
      hasTimestamp,
      isExplicitUnavailable,
    };
  }

  // 3. Unavailable / no verified current evidence
  const hasVerifiedFresh =
    freshnessLower === 'fresh' ||
    (diffHours !== null && diffHours <= 24.0);

  if (isExplicitUnavailable || !hasVerifiedFresh) {
    return {
      category: 'unavailable',
      isDelayed: false,
      diffHours,
      hasTimestamp,
      isExplicitUnavailable,
    };
  }

  // 4. Fresh (distinguishing within 3h vs 3–24h delayed)
  const isDelayed = diffHours !== null && diffHours > 3.0;
  return {
    category: 'fresh',
    isDelayed,
    diffHours,
    hasTimestamp,
    isExplicitUnavailable: false,
  };
}
