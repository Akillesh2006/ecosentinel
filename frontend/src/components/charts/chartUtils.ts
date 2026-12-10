export interface TimedPoint {
  timestampMs: number;
  value: number;
}

export interface ThresholdSpec {
  id: string;
  label: string;
  value: number;
  color: string;
  dashArray?: string;
}

export interface AxisTick {
  x: number;
  label: string;
}

/** Default interval above which adjacent hourly readings are broken instead of interpolated (90 min). */
export const DEFAULT_GAP_BREAK_MS = 90 * 60 * 1000;

/**
 * Derive a defensible gap-break threshold from backend metadata or confirmed multi-interval cadence.
 *
 * Assumptions & Metadata-Poor Uncertainty:
 * 1. Explicit `interval` ("HH:MM:SS") or `period_label` ("15m", "30m", "hour", "8h", "day")
 *    authoritatively sets expected sampling cadence; threshold = 1.5x expected cadence
 *    (with NO 90-minute floor for sub-hourly feeds so 30-60m sub-hourly gaps remain broken).
 * 2. When `expected_observations` and `[requested_from_utc, requested_to_utc]` are present,
 *    cadence is `windowSpan / expected_observations` and threshold = 1.5x cadence.
 * 3. For metadata-poor feeds (uncertain cadence without authoritative backend metadata),
 *    only clusters of >= 2 positive deltas within 2.5x of the shortest positive interval establish
 *    a median cadence. When fewer than 2 intervals cluster — e.g. ambiguous two-delta series
 *    such as [1h, 10h] or [2h, 20h], or mixed irregular series like [1m, 60m, 60m], [1h, 4h, 12h],
 *    or [1h, 5h, 5h, 5h] — no regular cadence can be inferred safely without metadata. In those
 *    cases, retaining the conservative 1.5 * minDelta threshold deliberately prefers over-fragmenting
 *    valid intervals rather than risking bridging uncertain or genuinely missing gaps; authoritative
 *    `interval` or `period_label` metadata overrides this safely.
 * 4. For unknown single-pair intervals (< 20h) without metadata, falls back to 90 min so a
 *    missing multi-hour interval is never hidden.
 */
export function computeAdaptiveGapThresholdMs(
  measurementsData: {
    requested_from_utc?: string | null;
    requested_to_utc?: string | null;
    expected_observations?: number | null;
    measurements?: Array<{ period_label?: string | null; interval?: string | null }>;
  } | null | undefined,
  sortedPoints: Array<{ timestampMs: number }>
): number {
  const sample = measurementsData?.measurements?.find((m) => m.period_label || m.interval);
  const periodLower = (sample?.period_label || '').trim().toLowerCase();

  // 1a. Explicit HH:MM:SS interval metadata (supports sub-hourly, hourly, multi-hour, daily)
  if (sample?.interval) {
    const parts = sample.interval.split(':').map(Number);
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      const intervalMs = (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
      if (intervalMs > 0) {
        return Math.round(intervalMs * 1.5);
      }
    }
  }

  // 1b. Explicit period_label metadata
  if (periodLower) {
    const minMatch = periodLower.match(/^(\d+)\s*(?:m|min|mins|minute|minutes)$/);
    if (minMatch) {
      const mins = Number(minMatch[1]);
      if (mins > 0) return Math.round(mins * 60 * 1000 * 1.5);
    }
    const hrMatch = periodLower.match(/^(\d+)\s*(?:h|hr|hrs|hour|hours)$/);
    if (hrMatch) {
      const hrs = Number(hrMatch[1]);
      if (hrs > 0) return Math.round(hrs * 3600 * 1000 * 1.5);
    }
    if (periodLower === 'day' || periodLower === 'daily' || periodLower === '24h') {
      return 36 * 3600 * 1000;
    }
    if (periodLower === '8h' || periodLower === '8-hour') {
      return 12 * 3600 * 1000;
    }
    if (periodLower === 'hour' || periodLower === 'hourly') {
      return DEFAULT_GAP_BREAK_MS;
    }
  }

  // 2. Requested window + expected_observations metadata
  const reqFrom = parseTimestampMs(measurementsData?.requested_from_utc);
  const reqTo = parseTimestampMs(measurementsData?.requested_to_utc);
  const expected = measurementsData?.expected_observations;
  if (
    Number.isFinite(reqFrom) &&
    Number.isFinite(reqTo) &&
    reqTo > reqFrom &&
    typeof expected === 'number' &&
    expected > 1
  ) {
    const expectedIntervalMs = (reqTo - reqFrom) / expected;
    return Math.round(expectedIntervalMs * 1.5);
  }

  // 3. Metadata-poor fallback from confirmed positive inter-observation deltas
  if (sortedPoints.length >= 2) {
    const ordered = [...sortedPoints]
      .filter((p) => Number.isFinite(p.timestampMs))
      .sort((a, b) => a.timestampMs - b.timestampMs);
    const deltas: number[] = [];
    for (let i = 1; i < ordered.length; i++) {
      const d = ordered[i].timestampMs - ordered[i - 1].timestampMs;
      if (d > 0) deltas.push(d);
    }

    if (deltas.length === 1) {
      // Single pair without metadata: only treat >= 20h as daily; avoid bridging shorter unknown gaps
      if (deltas[0] >= 20 * 3600 * 1000) {
        return Math.round(deltas[0] * 1.5);
      }
      return DEFAULT_GAP_BREAK_MS;
    }

    if (deltas.length >= 2) {
      const sortedDeltas = [...deltas].sort((a, b) => a - b);
      const minDelta = sortedDeltas[0];
      const clustered = sortedDeltas.filter((d) => d <= minDelta * 2.5);
      // Never promote a large outlier delta into the cadence baseline when fewer than 2 intervals cluster.
      const typicalCadence =
        clustered.length >= 2
          ? clustered[Math.floor(clustered.length / 2)]
          : minDelta;
      if (typicalCadence > 0) {
        return Math.round(typicalCadence * 1.5);
      }
    }
  }

  return DEFAULT_GAP_BREAK_MS;
}

/** Parse an ISO timestamp string to epoch milliseconds, returning NaN when invalid. */
export function parseTimestampMs(iso?: string | null): number {
  if (!iso) return NaN;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}

/**
 * Resolve a chart X-axis domain `[domainMinTs, domainMaxTs]` from validated
 * `[requestedFromUtc, requestedToUtc]` bounds merged with observed bounds.
 * Falls back safely to `[minObsMs, maxObsMs]` when either requested bound is
 * missing, unparseable, or inverted (`to <= from`).
 */
export function resolveRequestedTimeDomain(
  requestedFromUtc: string | null | undefined,
  requestedToUtc: string | null | undefined,
  minObsMs: number,
  maxObsMs: number
): { domainMinTs: number; domainMaxTs: number; hasValidRequestedDomain: boolean } {
  const reqFromMs = parseTimestampMs(requestedFromUtc);
  const reqToMs = parseTimestampMs(requestedToUtc);
  const hasValidRequestedDomain =
    Number.isFinite(reqFromMs) && Number.isFinite(reqToMs) && reqToMs > reqFromMs;
  return {
    domainMinTs: hasValidRequestedDomain ? Math.min(reqFromMs, minObsMs) : minObsMs,
    domainMaxTs: hasValidRequestedDomain ? Math.max(reqToMs, maxObsMs) : maxObsMs,
    hasValidRequestedDomain,
  };
}

/**
 * Sort chronological points ascending by timestamp and break into contiguous segments
 * whenever adjacent timestamps exceed `maxGapMs`. Never interpolates missing intervals.
 */
export function segmentChronologicalSeries<T extends { timestampMs: number }>(
  points: T[],
  maxGapMs: number = DEFAULT_GAP_BREAK_MS
): T[][] {
  const validSorted = [...points]
    .filter((p) => Number.isFinite(p.timestampMs))
    .sort((a, b) => a.timestampMs - b.timestampMs);

  if (validSorted.length === 0) return [];

  const segments: T[][] = [];
  let current: T[] = [validSorted[0]];

  for (let i = 1; i < validSorted.length; i++) {
    const prev = validSorted[i - 1];
    const curr = validSorted[i];
    if (curr.timestampMs - prev.timestampMs > maxGapMs) {
      segments.push(current);
      current = [curr];
    } else {
      current.push(curr);
    }
  }
  segments.push(current);
  return segments;
}

/** Compute balanced SVG Y-axis bounds and clean tick values. */
export function computeYDomain(
  values: number[],
  extraReferenceValues: number[] = [],
  tickCount: number = 4
): { minVal: number; maxVal: number; ticks: number[] } {
  const finiteValues = values.filter((v) => Number.isFinite(v));
  const rawMin = finiteValues.length > 0 ? Math.min(...finiteValues) : 0;
  const rawMax = finiteValues.length > 0 ? Math.max(...finiteValues) : 10;

  const baseMin = rawMin < 0 ? rawMin : 0;
  const relevantRefs = extraReferenceValues.filter(
    (ref) => Number.isFinite(ref) && ref <= Math.max(rawMax * 2.2, 20)
  );
  const candidateMax = Math.max(rawMax, ...relevantRefs, baseMin + 1);
  const paddedMax = candidateMax * 1.12;

  const span = Math.max(paddedMax - baseMin, 1e-6);
  const roughStep = span / Math.max(1, tickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / magnitude;
  let niceFraction = 1;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const step = niceFraction * magnitude;
  const minVal = baseMin === 0 ? 0 : Math.floor(baseMin / step) * step;
  const maxVal = Math.max(minVal + step, Math.ceil(paddedMax / step) * step);

  const ticks: number[] = [];
  const count = Math.min(8, Math.round((maxVal - minVal) / step));
  for (let i = 0; i <= count; i++) {
    ticks.push(Number((minVal + i * step).toFixed(4)));
  }

  return { minVal, maxVal, ticks };
}

/** Format an epoch ms value into compact IST clock/date label for X-axis ticks. */
export function formatAxisTickIst(ms: number, totalSpanMs: number): string {
  const d = new Date(ms);
  if (totalSpanMs > 36 * 3600 * 1000) {
    const datePart = d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
    });
    const timePart = d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${datePart}, ${timePart}`;
  }
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Format a numeric tick cleanly for compact Y-axis display. */
export function formatAxisValue(val: number): string {
  if (Math.abs(val) >= 100) return String(Math.round(val));
  if (Math.abs(val) >= 10) return val % 1 === 0 ? String(val) : val.toFixed(1);
  return val % 1 === 0 ? String(val) : val.toFixed(2);
}

/** Build evenly spaced X-axis ticks between `minTs` and `maxTs`. */
export function buildXTicks(
  minTs: number,
  maxTs: number,
  plotLeft: number,
  plotWidth: number,
  desiredCount: number = 5
): AxisTick[] {
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return [];
  const span = maxTs - minTs;
  if (span <= 0) {
    return [{ x: plotLeft + plotWidth / 2, label: formatAxisTickIst(minTs, 0) }];
  }
  const count = Math.max(2, desiredCount);
  const ticks: AxisTick[] = [];
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const ts = minTs + frac * span;
    ticks.push({
      x: plotLeft + frac * plotWidth,
      label: formatAxisTickIst(ts, span),
    });
  }
  return ticks;
}

