import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HomeHeroReading } from './HomeHeroReading';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  MeasurementPoint,
  RiskAssessmentResponse,
} from '../../types';

const baseLocation: LocationDetail = {
  id: 8118,
  name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  country_code: 'IN',
  country_name: 'India',
  provider_name: 'CPCB',
  owner_name: 'DPCC',
  is_monitor: true,
  is_mobile: false,
  is_stale: false,
  available_parameters: ['pm25'],
  coordinates: { latitude: 28.6476, longitude: 77.3158 },
  instruments: ['BAM-1020'],
  licenses: [],
  sensors: [],
};

function makePoint(isoUtc: string, value: number): MeasurementPoint {
  return {
    value,
    parameter: 'pm25',
    units: 'µg/m³',
    period_label: 'hour',
    interval: '01:00:00',
    datetime_from_utc: isoUtc,
    datetime_to_utc: isoUtc,
    is_missing: false,
  };
}

function makeMeasurements(
  points: MeasurementPoint[],
  overrides: Partial<LocationMeasurementsResponse> = {}
): LocationMeasurementsResponse {
  return {
    location_id: 8118,
    station_name: 'Anand Vihar, Delhi - DPCC',
    locality: 'Delhi',
    provider_name: 'CPCB',
    parameter: 'pm25',
    parameter_display_name: 'PM2.5',
    units: 'µg/m³',
    sensor_id: 101,
    requested_from_utc: '2026-11-24T00:00:00Z',
    requested_to_utc: '2026-11-25T00:00:00Z',
    retrieved_at_utc: '2026-11-25T00:05:00Z',
    total_observations: points.length,
    expected_observations: 24,
    missing_percentage: 0,
    is_stale: false,
    data_integrity_notice: 'Physical observations',
    measurements: points,
    ...overrides,
  };
}

const baseAssessment: RiskAssessmentResponse = {
  location_id: 8118,
  station_name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  sensor_id: 101,
  parameter: 'pm25',
  parameter_display_name: 'PM2.5',
  units: 'µg/m³',
  calculation_timestamp_utc: '2026-11-25T00:05:00Z',
  window_start_utc: '2026-11-24T00:00:00Z',
  window_end_utc: '2026-11-25T00:00:00Z',
  averaging_period_hours: 24,
  averaging_period_label: '24-hour',
  valid_observations: 24,
  expected_observations: 24,
  missing_observations: 0,
  excluded_observations: 0,
  completeness_percentage: 100,
  is_completeness_satisfied: true,
  completeness_rule_label: '75%',
  data_quality_warnings: [],
  calculated_average: 112.4,
  freshness_state: 'fresh',
  freshness_message: 'Fresh',
  standard_threshold: 60,
  standard_unit: 'µg/m³',
  status: 'above_reference',
  status_label: 'Above Reference',
  ratio_to_standard: 1.87,
  screening_limitations: '',
  regulatory_disclaimer: '',
  spatial_disclaimer: '',
  advisories: [],
};

describe('HomeHeroReading Component', () => {
  it('renders independent sparkline segments across detected gaps without interpolating across missing hours', () => {
    const gapped = makeMeasurements([
      makePoint('2026-11-24T02:00:00Z', 80),
      makePoint('2026-11-24T03:00:00Z', 90),
      // 6-hour missing gap (03:00 -> 09:00)
      makePoint('2026-11-24T09:00:00Z', 120),
      makePoint('2026-11-24T10:00:00Z', 130),
    ]);

    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        measurementsData={gapped}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );

    const svg = container.querySelector('svg[aria-label*="sparkline"]')!;
    const linePaths = svg.querySelectorAll('path[fill="none"]');
    expect(linePaths).toHaveLength(2);
    expect(svg.querySelectorAll('circle')).toHaveLength(0);
  });

  it('positions sparkline points proportionally to timestamps within the requested time window', () => {
    // 24h window [00:00Z..24:00Z], viewBox width = 320.
    // Readings at 12:00Z and 18:00Z should begin at x = 160 (midpoint) and end at x = 240.
    const lateHalfWindow = makeMeasurements([
      makePoint('2026-11-24T12:00:00Z', 70),
      makePoint('2026-11-24T18:00:00Z', 110),
      makePoint('2026-11-24T18:00:00Z', 110), // ensure gap threshold stays hourly via explicit interval
    ]);
    // Adjust to two 1h-spaced points at 12:00Z and 13:00Z (160.0 and 173.3) -> clear proportionality!
    lateHalfWindow.measurements = [
      makePoint('2026-11-24T12:00:00Z', 70),
      makePoint('2026-11-24T13:00:00Z', 110),
    ];

    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        measurementsData={lateHalfWindow}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );

    const svg = container.querySelector('svg[aria-label*="sparkline"]')!;
    const linePath = svg.querySelector('path[fill="none"]')!;
    const d = linePath.getAttribute('d') || '';
    // Expect M 160.0 ... L 173.3 ... (not snapped to x = 0.0 or stretched to x = 320.0)
    const match = d.match(/^M\s+([\d.]+)\s+[\d.]+\s+L\s+([\d.]+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeCloseTo(160, 0);
    expect(Number(match![2])).toBeCloseTo(173.3, 0);
  });

  it('renders an honest discrete dot without synthetic connecting lines for a single observation point', () => {
    const singlePoint = makeMeasurements([
      makePoint('2026-11-24T06:00:00Z', 95), // 6/24 * 320 = 80.0
    ]);

    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        measurementsData={singlePoint}
        assessmentData={{
          ...baseAssessment,
          calculated_average: null,
          status: 'insufficient_data',
          is_completeness_satisfied: false,
          completeness_percentage: 4.2,
          valid_observations: 1,
        }}
        onExploreStations={vi.fn()}
      />
    );

    const svg = container.querySelector('svg[aria-label*="sparkline"]')!;
    expect(svg.querySelectorAll('path[fill="none"]')).toHaveLength(0);
    const dots = svg.querySelectorAll('circle');
    expect(dots).toHaveLength(1);
    expect(Number(dots[0].getAttribute('cx'))).toBeCloseTo(80, 0);
  });

  it('displays clear unavailable, insufficient-data, stale, and historical headings when average is null', () => {
    // 1. Insufficient data
    const { rerender } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        assessmentData={{
          ...baseAssessment,
          calculated_average: null,
          status: 'insufficient_data',
          is_completeness_satisfied: false,
        }}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      /Insufficient data for Anand Vihar, Delhi - DPCC/i
    );

    // 2. Historical archive
    rerender(
      <HomeHeroReading
        selectedLocation={baseLocation}
        assessmentData={{
          ...baseAssessment,
          calculated_average: null,
          freshness_state: 'historical',
          status: 'historical_data',
        }}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      /Historical archive at Anand Vihar, Delhi - DPCC/i
    );

    // 3. Stale telemetry without assessment
    rerender(
      <HomeHeroReading
        selectedLocation={{ ...baseLocation, is_stale: true }}
        assessmentData={null}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      /Stale telemetry at Anand Vihar, Delhi - DPCC/i
    );

    // 4. Average unavailable on current station when assessment is absent
    rerender(
      <HomeHeroReading
        selectedLocation={baseLocation}
        assessmentData={null}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      /Average unavailable for Anand Vihar, Delhi - DPCC/i
    );
  });

  it('falls back safely to observed bounds when requested time bounds are invalid or inverted', () => {
    const invertedWindow = makeMeasurements(
      [
        makePoint('2026-11-24T04:00:00Z', 50),
        makePoint('2026-11-24T05:00:00Z', 100),
      ],
      {
        requested_from_utc: '2026-11-25T00:00:00Z',
        requested_to_utc: '2026-11-24T00:00:00Z', // inverted!
      }
    );

    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        measurementsData={invertedWindow}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );

    const svg = container.querySelector('svg[aria-label*="sparkline"]')!;
    const linePath = svg.querySelector('path[fill="none"]')!;
    const d = linePath.getAttribute('d') || '';
    expect(d).not.toContain('NaN');
    const match = d.match(/^M\s+([\d.]+)\s+[\d.]+\s+L\s+([\d.]+)/);
    expect(match).not.toBeNull();
    // Safe fallback maps 04:00Z -> 0.0 and 05:00Z -> 320.0
    expect(Number(match![1])).toBeCloseTo(0, 0);
    expect(Number(match![2])).toBeCloseTo(320, 0);
  });
});
