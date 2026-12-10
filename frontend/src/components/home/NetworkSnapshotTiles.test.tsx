import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NetworkSnapshotTiles } from './NetworkSnapshotTiles';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../../types';

const baseStation: LocationDetail = {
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
  datetime_last_local: '2026-11-24 12:00:00 IST',
};

const baseMeasurements: LocationMeasurementsResponse = {
  location_id: 8118,
  station_name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  provider_name: 'CPCB',
  parameter: 'pm25',
  parameter_display_name: 'PM2.5',
  units: 'µg/m³',
  sensor_id: 101,
  sensor_datetime_last_local: '2026-11-24 12:00:00 IST',
  requested_from_utc: '2026-11-23T06:30:00Z',
  requested_to_utc: '2026-11-24T06:30:00Z',
  retrieved_at_utc: '2026-11-24T06:35:00Z',
  total_observations: 1,
  expected_observations: 24,
  missing_percentage: 95.8,
  is_stale: false,
  data_integrity_notice: 'Physical observations',
  measurements: [
    {
      value: 120,
      parameter: 'pm25',
      units: 'µg/m³',
      period_label: 'hour',
      datetime_from_utc: '2026-11-24T05:30:00Z',
      datetime_to_utc: '2026-11-24T06:30:00Z',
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
  calculation_timestamp_utc: '2026-11-24T06:35:00Z',
  window_start_utc: '2026-11-23T06:30:00Z',
  window_end_utc: '2026-11-24T06:30:00Z',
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
  calculated_average: 120,
  freshness_state: 'fresh',
  freshness_message: 'Fresh telemetry',
  standard_threshold: 60,
  standard_unit: 'µg/m³',
  status: 'above_reference',
  status_label: 'Above Reference',
  ratio_to_standard: 2.0,
  screening_limitations: '',
  regulatory_disclaimer: '',
  spatial_disclaimer: '',
  advisories: [],
};

describe('NetworkSnapshotTiles — Sensor Freshness Status', () => {
  it('displays Stale (>24h) and never Active / Recent when stale station has no measurements', () => {
    const staleLocation: LocationDetail = { ...baseStation, is_stale: true };

    const { rerender } = render(
      <NetworkSnapshotTiles selectedLocation={staleLocation} measurementsData={null} assessmentData={null} />
    );
    expect(screen.getAllByText('Stale (>24h)').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Active / Recent')).not.toBeInTheDocument();

    // Also when measurements payload is empty
    rerender(
      <NetworkSnapshotTiles
        selectedLocation={staleLocation}
        measurementsData={{ ...baseMeasurements, is_stale: false, measurements: [], total_observations: 0 }}
        assessmentData={null}
      />
    );
    expect(screen.getAllByText('Stale (>24h)').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Active / Recent')).not.toBeInTheDocument();
  });

  it('displays Stale (>24h) when stale station has measurements', () => {
    render(
      <NetworkSnapshotTiles
        selectedLocation={{ ...baseStation, is_stale: true }}
        measurementsData={{ ...baseMeasurements, is_stale: true }}
        assessmentData={{ ...baseAssessment, freshness_state: 'stale', status: 'stale_data', calculated_average: null }}
      />
    );

    expect(screen.getAllByText('Stale (>24h)').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Active / Recent')).not.toBeInTheDocument();
  });

  it('displays Active / Recent for a current station with fresh telemetry', () => {
    render(
      <NetworkSnapshotTiles
        selectedLocation={baseStation}
        measurementsData={baseMeasurements}
        assessmentData={baseAssessment}
      />
    );

    expect(screen.getAllByText('Active / Recent').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Stale (>24h)')).not.toBeInTheDocument();
  });

  it('keeps historical and unavailable states distinct from active and stale states', () => {
    const { rerender } = render(
      <NetworkSnapshotTiles
        selectedLocation={{ ...baseStation, is_stale: true }}
        measurementsData={{ ...baseMeasurements, is_stale: true }}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'historical',
          status: 'historical_data',
          calculated_average: null,
        }}
      />
    );
    expect(screen.getAllByText('Historical Archive').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Active / Recent')).not.toBeInTheDocument();
    expect(screen.queryByText('Stale (>24h)')).not.toBeInTheDocument();

    rerender(
      <NetworkSnapshotTiles
        selectedLocation={{ ...baseStation, is_stale: false }}
        measurementsData={null}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'unavailable',
          status: 'unavailable',
          calculated_average: null,
        }}
      />
    );
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Active / Recent')).not.toBeInTheDocument();
  });
});
