import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OverviewPreviewChart } from './OverviewPreviewChart';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../../types';

const station: LocationDetail = {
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
  instruments: ['BAM'],
  licenses: [],
  sensors: [],
};

const sampleMeasurements: LocationMeasurementsResponse = {
  location_id: 8118,
  station_name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  provider_name: 'CPCB',
  parameter: 'pm25',
  parameter_display_name: 'PM2.5',
  units: 'µg/m³',
  sensor_id: 101,
  sensor_datetime_last_utc: '2026-11-24T06:00:00Z',
  requested_from_utc: '2026-11-23T07:00:00Z',
  requested_to_utc: '2026-11-24T07:00:00Z',
  retrieved_at_utc: '2026-11-24T07:05:00Z',
  total_observations: 2,
  expected_observations: 24,
  is_stale: false,
  data_integrity_notice: 'Physical observations',
  measurements: [
    {
      value: 55,
      parameter: 'pm25',
      units: 'µg/m³',
      period_label: 'hour',
      interval: '01:00:00',
      datetime_from_utc: '2026-11-24T04:00:00Z',
      datetime_to_utc: '2026-11-24T05:00:00Z',
      is_missing: false,
    },
    {
      value: 75,
      parameter: 'pm25',
      units: 'µg/m³',
      period_label: 'hour',
      interval: '01:00:00',
      datetime_from_utc: '2026-11-24T05:00:00Z',
      datetime_to_utc: '2026-11-24T06:00:00Z',
      is_missing: false,
    },
  ],
};

const baseAssessment: RiskAssessmentResponse = {
  location_id: 8118,
  station_name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  sensor_id: 101,
  parameter: 'pm25',
  parameter_display_name: 'PM2.5',
  units: 'µg/m³',
  calculation_timestamp_utc: '2026-11-24T07:05:00Z',
  window_start_utc: '2026-11-23T07:00:00Z',
  window_end_utc: '2026-11-24T07:00:00Z',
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
  calculated_average: 65,
  freshness_state: 'fresh',
  freshness_message: 'Fresh',
  standard_threshold: 60,
  standard_unit: 'µg/m³',
  secondary_benchmark_threshold: 15,
  secondary_benchmark_unit: 'µg/m³',
  status: 'above_reference',
  status_label: 'Above Reference',
  ratio_to_standard: 1.08,
  screening_limitations: '',
  regulatory_disclaimer: '',
  spatial_disclaimer: '',
  advisories: [],
};

describe('OverviewPreviewChart — Stream Freshness & Benchmark Consistency', () => {
  it('distinguishes current, stale, historical, and unavailable streams without inferring current from !is_stale', () => {
    // 1. Current
    const { rerender } = render(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={sampleMeasurements}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByText('Verified Stream')).toBeInTheDocument();

    // 2. Stale
    rerender(
      <OverviewPreviewChart
        selectedLocation={{ ...station, is_stale: true }}
        measurementsData={{ ...sampleMeasurements, is_stale: true }}
        assessmentData={{ ...baseAssessment, freshness_state: 'stale', status: 'stale_data', calculated_average: null }}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByText('Stale Window')).toBeInTheDocument();
    expect(screen.queryByText('Verified Stream')).not.toBeInTheDocument();

    // 3. Historical (must never say Verified Stream even if measurementsData.is_stale is false)
    rerender(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={{ ...sampleMeasurements, is_stale: false }}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'historical',
          status: 'historical_data',
          calculated_average: null,
        }}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByText('Historical Archive')).toBeInTheDocument();
    expect(screen.queryByText('Verified Stream')).not.toBeInTheDocument();

    // 4. Unavailable: explicit unavailable assessment AND bare !is_stale without freshness metadata
    rerender(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={{
          ...sampleMeasurements,
          is_stale: false,
          sensor_datetime_last_utc: null,
        }}
        assessmentData={null}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByText('Freshness Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Verified Stream')).not.toBeInTheDocument();

    rerender(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={{ ...sampleMeasurements, is_stale: false }}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'unavailable',
          status: 'unavailable',
          calculated_average: null,
        }}
        onExploreStations={vi.fn()}
      />
    );
    expect(screen.getByText('Freshness Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Verified Stream')).not.toBeInTheDocument();
  });

  it('never reports benchmark unavailable when compatible visible benchmark lines render', () => {
    const { container } = render(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={sampleMeasurements}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );

    const overlayGroup = container.querySelector('g[aria-label="Guideline threshold overlays"]')!;
    expect(overlayGroup.querySelectorAll('line')).toHaveLength(2);
    expect(container.textContent).toContain('CPCB 60');
    expect(container.textContent).toContain('WHO 15');
    expect(container.textContent).not.toMatch(/Benchmark unavailable/i);
  });

  it('keeps benchmark unavailable state and legend accurate when compatible visible thresholds are absent', () => {
    const { container } = render(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={{
          ...sampleMeasurements,
          measurements: [
            { ...sampleMeasurements.measurements[0], value: 8 },
            { ...sampleMeasurements.measurements[1], value: 10 },
          ],
        }}
        assessmentData={{
          ...baseAssessment,
          standard_threshold: 100, // outside 2.2 * rawMax (22)
          secondary_benchmark_threshold: null,
        }}
        onExploreStations={vi.fn()}
      />
    );

    const overlayGroup = container.querySelector('g[aria-label="Guideline threshold overlays"]')!;
    expect(overlayGroup.querySelectorAll('line')).toHaveLength(0);
    expect(container.textContent).not.toContain('CPCB 100');
    expect(container.textContent).toMatch(/above plotted scale/i);
  });

  it('positions the WHO 15 label above the threshold line to avoid overlapping dots at 15', () => {
    const { container } = render(
      <OverviewPreviewChart
        selectedLocation={station}
        measurementsData={{
          ...sampleMeasurements,
          measurements: [
            { ...sampleMeasurements.measurements[0], value: 15 },
            { ...sampleMeasurements.measurements[1], value: 15.2 },
          ],
        }}
        assessmentData={baseAssessment}
        onExploreStations={vi.fn()}
      />
    );

    const overlayGroup = container.querySelector('g[aria-label="Guideline threshold overlays"]')!;
    const whoText = Array.from(overlayGroup.querySelectorAll('text')).find((el) =>
      el.textContent?.includes('WHO 15')
    );
    expect(whoText).toBeTruthy();
    const whoLine = overlayGroup.querySelectorAll('line')[0];
    expect(whoLine).toBeTruthy();
    expect(Number(whoText!.getAttribute('y'))).toBeLessThan(Number(whoLine.getAttribute('y1')));
  });
});
