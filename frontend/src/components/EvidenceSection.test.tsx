import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EvidenceSection } from './EvidenceSection';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../types';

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

const baseMeasurements: LocationMeasurementsResponse = {
  location_id: 8118,
  station_name: 'Anand Vihar, Delhi - DPCC',
  locality: 'Delhi',
  provider_name: 'CPCB',
  parameter: 'pm25',
  parameter_display_name: 'PM2.5',
  units: 'µg/m³',
  sensor_id: 101,
  sensor_datetime_last_utc: '2026-11-24T05:00:00Z',
  requested_from_utc: '2026-11-23T06:00:00Z',
  requested_to_utc: '2026-11-24T06:00:00Z',
  retrieved_at_utc: '2026-11-24T06:05:00Z',
  total_observations: 24,
  expected_observations: 24,
  missing_percentage: 0,
  is_stale: false,
  data_integrity_notice: 'Physical observations',
  measurements: [
    {
      value: 110,
      parameter: 'pm25',
      units: 'µg/m³',
      period_label: 'hour',
      datetime_from_utc: '2026-11-24T04:00:00Z',
      datetime_to_utc: '2026-11-24T05:00:00Z',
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
  calculation_timestamp_utc: '2026-11-24T06:05:00Z',
  window_start_utc: '2026-11-23T06:00:00Z',
  window_end_utc: '2026-11-24T06:00:00Z',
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
  calculated_average: 110,
  freshness_state: 'fresh',
  freshness_message: 'Fresh',
  standard_threshold: 60,
  standard_unit: 'µg/m³',
  status: 'above_reference',
  status_label: 'Above Reference',
  screening_limitations: '',
  regulatory_disclaimer: '',
  spatial_disclaimer: '',
  advisories: [],
};

describe('EvidenceSection — Unified Data Freshness Labels', () => {
  it('distinguishes fresh, stale, historical, and unavailable states under conflicting metadata', () => {
    // 1. Fresh (explicit fresh + recent sensor timestamp)
    const { rerender } = render(
      <EvidenceSection
        locationDetail={baseLocation}
        measurementsData={baseMeasurements}
        assessmentData={baseAssessment}
        onNavigate={vi.fn()}
      />
    );
    expect(screen.getByText('✓ Fresh')).toBeInTheDocument();

    // 2. Historical overrides !is_stale on both location and measurements
    rerender(
      <EvidenceSection
        locationDetail={baseLocation}
        measurementsData={baseMeasurements}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'historical',
          status: 'historical_data',
          calculated_average: null,
        }}
        onNavigate={vi.fn()}
      />
    );
    expect(screen.getByText('Historical Archive (>30d old)')).toBeInTheDocument();
    expect(screen.queryByText('✓ Fresh')).not.toBeInTheDocument();

    // 3. Stale locationDetail overrides !measurements.is_stale and fresh assessment
    rerender(
      <EvidenceSection
        locationDetail={{ ...baseLocation, is_stale: true }}
        measurementsData={baseMeasurements}
        assessmentData={baseAssessment}
        onNavigate={vi.fn()}
      />
    );
    expect(screen.getByText('⚠ Stale (> 24h old)')).toBeInTheDocument();
    expect(screen.queryByText('✓ Fresh')).not.toBeInTheDocument();

    // 4. Explicit unavailable assessment and bare !is_stale without sensor timestamp/assessment -> Freshness Unavailable
    rerender(
      <EvidenceSection
        locationDetail={baseLocation}
        measurementsData={baseMeasurements}
        assessmentData={{
          ...baseAssessment,
          freshness_state: 'unavailable',
          status: 'unavailable',
          calculated_average: null,
        }}
        onNavigate={vi.fn()}
      />
    );
    expect(screen.getByText('Freshness Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('✓ Fresh')).not.toBeInTheDocument();

    rerender(
      <EvidenceSection
        locationDetail={baseLocation}
        measurementsData={{
          ...baseMeasurements,
          is_stale: false,
          sensor_datetime_last_utc: null,
        }}
        assessmentData={null}
        onNavigate={vi.fn()}
      />
    );
    expect(screen.getByText('Freshness Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('✓ Fresh')).not.toBeInTheDocument();
  });
});
