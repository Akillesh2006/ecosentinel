import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  DEFAULT_GAP_BREAK_MS,
  computeAdaptiveGapThresholdMs,
  resolveRequestedTimeDomain,
  segmentChronologicalSeries,
} from './chartUtils';
import { AirQualityChart } from '../AirQualityChart';
import { OverviewPreviewChart } from '../home/OverviewPreviewChart';
import type { MeasurementPoint } from '../../types';

const HOUR_MS = 3600 * 1000;
const MIN_MS = 60 * 1000;

function makePoint(isoUtc: string, value: number, extra: Partial<MeasurementPoint> = {}): MeasurementPoint {
  return {
    value,
    parameter: 'pm25',
    units: 'µg/m³',
    period_label: extra.period_label ?? '',
    interval: extra.interval ?? null,
    datetime_from_utc: isoUtc,
    datetime_to_utc: isoUtc,
    is_missing: false,
    ...extra,
  };
}

describe('computeAdaptiveGapThresholdMs & segmentation regressions', () => {
  it('1. breaks [1h, 10h] metadata-poor series at the 10-hour interval in both threshold and rendered chart', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 40 },
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 45 },
      // 10-hour missing gap
      { timestampMs: Date.parse('2026-11-24T11:00:00Z'), value: 70 },
    ];

    const threshold = computeAdaptiveGapThresholdMs(null, pts);
    expect(threshold).toBeLessThan(10 * HOUR_MS);
    expect(segmentChronologicalSeries(pts, threshold)).toHaveLength(2);

    const measurements: MeasurementPoint[] = [
      makePoint('2026-11-24T00:00:00Z', 40),
      makePoint('2026-11-24T01:00:00Z', 45),
      makePoint('2026-11-24T11:00:00Z', 70),
    ];
    const { container } = render(
      <AirQualityChart
        measurements={measurements}
        units="µg/m³"
        parameterDisplayName="PM2.5"
        stationName="Gap Station"
      />
    );
    // Only the contiguous 1h pair renders a polyline; the 10h jump remains broken
    expect(container.querySelectorAll('polyline')).toHaveLength(1);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
  });

  it('2. breaks [2h, 20h] metadata-poor series at the 20-hour interval in both threshold and rendered chart', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 30 },
      { timestampMs: Date.parse('2026-11-24T02:00:00Z'), value: 35 },
      // 20-hour missing gap
      { timestampMs: Date.parse('2026-11-24T22:00:00Z'), value: 85 },
    ];

    const threshold = computeAdaptiveGapThresholdMs(null, pts);
    expect(threshold).toBeLessThan(20 * HOUR_MS);
    expect(segmentChronologicalSeries(pts, threshold)).toHaveLength(2);

    const measurements: MeasurementPoint[] = [
      makePoint('2026-11-24T00:00:00Z', 30),
      makePoint('2026-11-24T02:00:00Z', 35),
      makePoint('2026-11-24T22:00:00Z', 85),
    ];
    const { container } = render(
      <AirQualityChart
        measurements={measurements}
        units="µg/m³"
        parameterDisplayName="PM2.5"
        stationName="Gap Station"
      />
    );
    expect(container.querySelectorAll('polyline')).toHaveLength(1);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
  });

  it('3. keeps regular two-delta series connected without unnecessary splitting', () => {
    const regular3h = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T03:00:00Z'), value: 25 },
      { timestampMs: Date.parse('2026-11-24T06:00:00Z'), value: 30 },
    ];
    const threshold3h = computeAdaptiveGapThresholdMs(null, regular3h);
    expect(threshold3h).toBe(Math.round(3 * HOUR_MS * 1.5));
    expect(segmentChronologicalSeries(regular3h, threshold3h)).toHaveLength(1);

    const regular1h = [
      makePoint('2026-11-24T00:00:00Z', 20),
      makePoint('2026-11-24T01:00:00Z', 25),
      makePoint('2026-11-24T02:00:00Z', 30),
    ];
    const { container } = render(
      <AirQualityChart
        measurements={regular1h}
        units="µg/m³"
        parameterDisplayName="PM2.5"
        stationName="Regular Station"
      />
    );
    expect(container.querySelectorAll('polyline')).toHaveLength(1);
    expect(container.textContent).not.toMatch(/data gap/i);
  });

  it('4. preserves three-or-more-delta clustered cadence inference and breaks outliers', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T03:00:00Z'), value: 22 },
      { timestampMs: Date.parse('2026-11-24T06:00:00Z'), value: 26 },
      { timestampMs: Date.parse('2026-11-24T18:00:00Z'), value: 55 },
      { timestampMs: Date.parse('2026-11-24T21:00:00Z'), value: 50 },
    ];
    const threshold = computeAdaptiveGapThresholdMs(null, pts);
    expect(threshold).toBe(Math.round(3 * HOUR_MS * 1.5));
    const segments = segmentChronologicalSeries(pts, threshold);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toHaveLength(3);
    expect(segments[1]).toHaveLength(2);
  });

  it('5. preserves explicit 15-minute sub-hourly metadata without 90-minute floor', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 10 },
      { timestampMs: Date.parse('2026-11-24T00:15:00Z'), value: 12 },
      // 45-min gap (< 90 min, but > 22.5 min 15m threshold)
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 18 },
      { timestampMs: Date.parse('2026-11-24T01:15:00Z'), value: 20 },
    ];
    const threshold = computeAdaptiveGapThresholdMs(
      { measurements: [{ period_label: '15m', interval: '00:15:00' }] },
      pts
    );
    expect(threshold).toBe(Math.round(15 * MIN_MS * 1.5));
    expect(threshold).toBeLessThan(DEFAULT_GAP_BREAK_MS);
    expect(segmentChronologicalSeries(pts, threshold)).toHaveLength(2);
  });

  it('6. derives threshold from requested window and expected_observations metadata', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 40 },
      { timestampMs: Date.parse('2026-11-24T08:00:00Z'), value: 45 },
      // 16-hour gap (> 12h 8h*1.5 threshold)
      { timestampMs: Date.parse('2026-11-25T00:00:00Z'), value: 60 },
    ];
    const threshold = computeAdaptiveGapThresholdMs(
      {
        requested_from_utc: '2026-11-24T00:00:00Z',
        requested_to_utc: '2026-11-25T00:00:00Z',
        expected_observations: 3, // 24h / 3 = 8h cadence -> 12h threshold
      },
      pts
    );
    expect(threshold).toBe(12 * HOUR_MS);
    expect(segmentChronologicalSeries(pts, threshold)).toHaveLength(2);
  });

  it('7. keeps consecutive daily observations connected while breaking missing multi-day intervals', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-01T00:00:00Z'), value: 35 },
      { timestampMs: Date.parse('2026-11-02T00:00:00Z'), value: 38 },
      // Missing Nov 3 & Nov 4 (72h > 36h)
      { timestampMs: Date.parse('2026-11-05T00:00:00Z'), value: 62 },
      { timestampMs: Date.parse('2026-11-06T00:00:00Z'), value: 64 },
    ];
    const threshold = computeAdaptiveGapThresholdMs(
      { measurements: [{ period_label: 'day' }] },
      pts
    );
    expect(threshold).toBe(36 * HOUR_MS);
    const segments = segmentChronologicalSeries(pts, threshold);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toHaveLength(2);
    expect(segments[1]).toHaveLength(2);
  });

  it('8. handles out-of-order and duplicate timestamps safely', () => {
    const unorderedWithDupes = [
      { timestampMs: Date.parse('2026-11-24T11:00:00Z'), value: 70 },
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 45 },
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 46 }, // duplicate
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 40 },
    ];

    const threshold = computeAdaptiveGapThresholdMs(null, unorderedWithDupes);
    expect(threshold).toBe(DEFAULT_GAP_BREAK_MS);
    const segments = segmentChronologicalSeries(unorderedWithDupes, threshold);
    expect(segments).toHaveLength(2);
    expect(segments[0].map((p) => p.value)).toEqual([40, 45, 46]);
    expect(segments[1].map((p) => p.value)).toEqual([70]);
  });

  it('9. keeps conservative smaller-cadence fallback for metadata-poor irregular [1m, 60m, 60m] and [1h, 4h, 12h], while respecting explicit hourly metadata', () => {
    const subMinuteMixed = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T00:01:00Z'), value: 21 }, // 1m delta
      { timestampMs: Date.parse('2026-11-24T01:01:00Z'), value: 30 }, // 60m delta
      { timestampMs: Date.parse('2026-11-24T02:01:00Z'), value: 35 }, // 60m delta
    ];
    // Without metadata, cannot verify 60m gaps aren't missed 1m observations -> stays conservative at 1.5m
    const conservativeThreshold = computeAdaptiveGapThresholdMs(null, subMinuteMixed);
    expect(conservativeThreshold).toBe(Math.round(1 * MIN_MS * 1.5));
    expect(segmentChronologicalSeries(subMinuteMixed, conservativeThreshold)).toHaveLength(3);

    // With explicit authoritative 1h metadata, hourly cadence is preserved cleanly
    const explicitHourlyThreshold = computeAdaptiveGapThresholdMs(
      { measurements: [{ interval: '01:00:00', period_label: 'hour' }] },
      subMinuteMixed
    );
    expect(explicitHourlyThreshold).toBe(DEFAULT_GAP_BREAK_MS);
    expect(segmentChronologicalSeries(subMinuteMixed, explicitHourlyThreshold)).toHaveLength(1);

    // Irregular [1h, 4h, 12h] without clusters uses 1.5h, never 4h or 12h
    const unclusteredMixed = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 22 }, // 1h
      { timestampMs: Date.parse('2026-11-24T05:00:00Z'), value: 30 }, // 4h
      { timestampMs: Date.parse('2026-11-24T17:00:00Z'), value: 45 }, // 12h
    ];
    const unclusteredThreshold = computeAdaptiveGapThresholdMs(null, unclusteredMixed);
    expect(unclusteredThreshold).toBe(DEFAULT_GAP_BREAK_MS);
    expect(segmentChronologicalSeries(unclusteredMixed, unclusteredThreshold)).toHaveLength(3);

    // [1h, 5h, 5h, 5h] without metadata retains conservative 1.5h (preferring over-fragmentation over bridging uncertain gaps),
    // whereas explicit 5h metadata preserves continuity across the 5h intervals.
    const oneThenThreeFives = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 25 }, // 1h
      { timestampMs: Date.parse('2026-11-24T06:00:00Z'), value: 40 }, // 5h
      { timestampMs: Date.parse('2026-11-24T11:00:00Z'), value: 45 }, // 5h
      { timestampMs: Date.parse('2026-11-24T16:00:00Z'), value: 50 }, // 5h
    ];
    const metadataPoorThreshold = computeAdaptiveGapThresholdMs(null, oneThenThreeFives);
    expect(metadataPoorThreshold).toBe(DEFAULT_GAP_BREAK_MS);
    expect(segmentChronologicalSeries(oneThenThreeFives, metadataPoorThreshold)).toHaveLength(4);

    const explicitFiveHourThreshold = computeAdaptiveGapThresholdMs(
      { measurements: [{ interval: '05:00:00', period_label: '5h' }] },
      oneThenThreeFives
    );
    expect(explicitFiveHourThreshold).toBe(Math.round(5 * HOUR_MS * 1.5));
    expect(segmentChronologicalSeries(oneThenThreeFives, explicitFiveHourThreshold)).toHaveLength(1);
  });

  it('10. resolveRequestedTimeDomain validates inverted, incomplete, and valid bounds across chart components', () => {
    const obsMin = Date.parse('2026-11-24T05:00:00Z');
    const obsMax = Date.parse('2026-11-24T08:00:00Z');

    // Valid requested bounds
    const valid = resolveRequestedTimeDomain(
      '2026-11-24T00:00:00Z',
      '2026-11-25T00:00:00Z',
      obsMin,
      obsMax
    );
    expect(valid.hasValidRequestedDomain).toBe(true);
    expect(valid.domainMinTs).toBe(Date.parse('2026-11-24T00:00:00Z'));
    expect(valid.domainMaxTs).toBe(Date.parse('2026-11-25T00:00:00Z'));

    // Inverted bounds (to <= from) fall back safely to observed bounds
    const inverted = resolveRequestedTimeDomain(
      '2026-11-25T00:00:00Z',
      '2026-11-24T00:00:00Z',
      obsMin,
      obsMax
    );
    expect(inverted.hasValidRequestedDomain).toBe(false);
    expect(inverted.domainMinTs).toBe(obsMin);
    expect(inverted.domainMaxTs).toBe(obsMax);

    // Partial/incomplete bounds (one side null) fall back safely
    const incomplete = resolveRequestedTimeDomain('2026-11-24T00:00:00Z', null, obsMin, obsMax);
    expect(incomplete.hasValidRequestedDomain).toBe(false);
    expect(incomplete.domainMinTs).toBe(obsMin);
    expect(incomplete.domainMaxTs).toBe(obsMax);

    // OverviewPreviewChart with inverted requested bounds renders valid finite circle coordinates
    const { container } = render(
      <OverviewPreviewChart
        measurementsData={{
          location_id: 8118,
          station_name: 'Test Station',
          provider_name: 'CPCB',
          parameter: 'pm25',
          parameter_display_name: 'PM2.5',
          units: 'µg/m³',
          sensor_id: 1,
          requested_from_utc: '2026-11-25T00:00:00Z',
          requested_to_utc: '2026-11-24T00:00:00Z',
          retrieved_at_utc: '2026-11-24T09:00:00Z',
          total_observations: 2,
          expected_observations: 24,
          is_stale: false,
          data_integrity_notice: 'Physical',
          measurements: [
            makePoint('2026-11-24T05:00:00Z', 40),
            makePoint('2026-11-24T08:00:00Z', 60),
          ],
        }}
        onExploreStations={() => {}}
      />
    );
    const circles = container.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    expect(Number(circles[0].getAttribute('cx'))).toBeCloseTo(54, 1);
    expect(Number(circles[1].getAttribute('cx'))).toBeCloseTo(736, 1);
  });
});
