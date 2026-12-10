import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OverviewSection } from './OverviewSection';
import { Header } from './Header';
import { AirQualityChart } from './AirQualityChart';
import { HomeHeroReading } from './home/HomeHeroReading';
import { OverviewPreviewChart } from './home/OverviewPreviewChart';
import { StationProvider, useStationContext } from '../context/StationContext';
import { App } from '../App';
import { computeAdaptiveGapThresholdMs, segmentChronologicalSeries } from './charts/chartUtils';
import * as api from '../services/api';
import type {
  LocationDetail,
  LocationMeasurementsResponse,
  RiskAssessmentResponse,
} from '../types';

describe('OverviewSection — Scientific Integrity & Data Governance Regression Tests', () => {
  const renderOverview = async (ui: React.ReactElement) => {
    const utils = render(ui);
    await act(async () => {
      await Promise.resolve();
    });
    return utils;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(api, 'fetchProviderStatus').mockResolvedValue({
      data: {
        provider: 'OpenAQ v3',
        is_configured: true,
        is_reachable: true,
        base_url: 'https://api.openaq.org/v3',
        message: 'Connected',
        key_instructions: 'Key configured',
      },
      error: null,
    });
  });

  const baseLocation: LocationDetail = {
    id: 9911,
    name: 'Test Station Alpha',
    locality: 'Test City',
    country_code: 'IN',
    country_name: 'India',
    provider_name: 'CPCB',
    owner_name: 'CPCB',
    is_monitor: true,
    is_mobile: false,
    is_stale: false,
    available_parameters: ['pm25', 'o3', 'co'],
    coordinates: { latitude: 19.07, longitude: 72.88 },
    instruments: ['Reference Monitor'],
    licenses: [],
    sensors: [],
  };

  it('1. renders NO fabricated Overview KPIs when API data is absent', async () => {
    const { container } = await renderOverview(<OverviewSection onNavigate={vi.fn()} />);
    const text = container.textContent || '';

    expect(text).not.toMatch(/38\s*of\s*42\s*online/i);
    expect(text).not.toContain('120.5');
    expect(text).not.toContain('2.01×');
    expect(text).not.toContain('100%');
    expect(text).not.toContain('3 hours flagged');
    expect(text).not.toContain('#8118');
    expect(text).not.toContain('28.65° Lat');
    expect(text).not.toContain('CPCB / DPCC');
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  });

  it('2. does NOT compute a fallback mean when backend calculated_average is null', async () => {
    const incompleteMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      locality: 'Test City',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 3,
      expected_observations: 24,
      missing_percentage: 87.5,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 100,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T01:00:00Z',
          datetime_to_utc: '2026-11-24T02:00:00Z',
          is_missing: false,
        },
        {
          value: 200,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T02:00:00Z',
          datetime_to_utc: '2026-11-24T03:00:00Z',
          is_missing: false,
        },
        {
          value: 300,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T03:00:00Z',
          datetime_to_utc: '2026-11-24T04:00:00Z',
          is_missing: false,
        },
      ],
    };

    const incompleteAssessment: RiskAssessmentResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      locality: 'Test City',
      sensor_id: 1,
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      calculation_timestamp_utc: '2026-11-25T00:05:00Z',
      window_start_utc: '2026-11-24T00:00:00Z',
      window_end_utc: '2026-11-25T00:00:00Z',
      averaging_period_hours: 24,
      averaging_period_label: '24-hour',
      valid_observations: 3,
      expected_observations: 24,
      missing_observations: 21,
      excluded_observations: 0,
      completeness_percentage: 12.5,
      is_completeness_satisfied: false,
      completeness_rule_label: '75% gate',
      data_quality_warnings: [],
      calculated_average: null,
      freshness_state: 'fresh',
      freshness_message: 'Fresh',
      standard_name: 'CPCB NAAQS (2009)',
      standard_threshold: 60,
      standard_unit: 'µg/m³',
      secondary_benchmark_name: 'WHO AQG (2021)',
      secondary_benchmark_threshold: 15,
      secondary_benchmark_unit: 'µg/m³',
      status: 'insufficient_data',
      status_label: 'Insufficient Data',
      ratio_to_standard: null,
      screening_limitations: 'Incomplete window',
      regulatory_disclaimer: 'Screening only',
      spatial_disclaimer: 'Single station',
      advisories: [],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={incompleteMeasurements}
        assessmentData={incompleteAssessment}
      />
    );

    const text = container.textContent || '';
    // Arithmetic mean of 100, 200, 300 would be 200.0; must NOT be displayed as governed mean
    expect(text).not.toContain('200.0 µg/m³');
    expect(screen.getAllByText(/Unavailable/i).length).toBeGreaterThanOrEqual(1);
    expect(text).toContain('Incomplete (<75%)');
  });

  it('3. CO does NOT render a WHO threshold line when secondary_benchmark_threshold is null', async () => {
    const coMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'co',
      parameter_display_name: 'Carbon Monoxide (CO)',
      units: 'mg/m³',
      sensor_id: 3,
      requested_from_utc: '2026-11-24T16:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 8,
      expected_observations: 8,
      missing_percentage: 0,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 1.2,
          parameter: 'co',
          units: 'mg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T17:00:00Z',
          datetime_to_utc: '2026-11-24T18:00:00Z',
          is_missing: false,
        },
        {
          value: 1.4,
          parameter: 'co',
          units: 'mg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T18:00:00Z',
          datetime_to_utc: '2026-11-24T19:00:00Z',
          is_missing: false,
        },
      ],
    };

    const coAssessment: RiskAssessmentResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      sensor_id: 3,
      parameter: 'co',
      parameter_display_name: 'Carbon Monoxide (CO)',
      units: 'mg/m³',
      calculation_timestamp_utc: '2026-11-25T00:05:00Z',
      window_start_utc: '2026-11-24T16:00:00Z',
      window_end_utc: '2026-11-25T00:00:00Z',
      averaging_period_hours: 8,
      averaging_period_label: '8-hour',
      valid_observations: 8,
      expected_observations: 8,
      missing_observations: 0,
      excluded_observations: 0,
      completeness_percentage: 100,
      is_completeness_satisfied: true,
      completeness_rule_label: '75% gate',
      data_quality_warnings: [],
      calculated_average: 1.3,
      freshness_state: 'fresh',
      freshness_message: 'Fresh',
      standard_name: 'CPCB NAAQS (2009)',
      standard_threshold: 2.0,
      standard_unit: 'mg/m³',
      secondary_benchmark_name: null,
      secondary_benchmark_threshold: null,
      secondary_benchmark_unit: null,
      status: 'below_reference',
      status_label: 'Below Reference',
      ratio_to_standard: 0.65,
      screening_limitations: 'Screening only',
      regulatory_disclaimer: 'Screening only',
      spatial_disclaimer: 'Single station',
      advisories: [],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={coMeasurements}
        assessmentData={coAssessment}
      />
    );

    const text = container.textContent || '';
    expect(text).toContain('CPCB 8-hour (2 mg/m³)');
    expect(text).not.toMatch(/WHO\s*8-hour/i);
    expect(text).not.toMatch(/WHO\s*\(15/i);
  });

  it('4. O3 8/8 observations use the 8-hour completeness context rather than 24-hour', async () => {
    const o3Measurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'o3',
      parameter_display_name: 'Ozone (O₃)',
      units: 'µg/m³',
      sensor_id: 2,
      requested_from_utc: '2026-11-24T16:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 8,
      expected_observations: 8,
      missing_percentage: 0,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: Array.from({ length: 8 }).map((_, idx) => ({
        value: 45 + idx,
        parameter: 'o3',
        units: 'µg/m³',
        period_label: 'hour',
        datetime_from_utc: `2026-11-24T${String(16 + idx).padStart(2, '0')}:00:00Z`,
        datetime_to_utc: `2026-11-24T${String(17 + idx).padStart(2, '0')}:00:00Z`,
        is_missing: false,
      })),
    };

    const o3Assessment: RiskAssessmentResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      sensor_id: 2,
      parameter: 'o3',
      parameter_display_name: 'Ozone (O₃)',
      units: 'µg/m³',
      calculation_timestamp_utc: '2026-11-25T00:05:00Z',
      window_start_utc: '2026-11-24T16:00:00Z',
      window_end_utc: '2026-11-25T00:00:00Z',
      averaging_period_hours: 8,
      averaging_period_label: '8-hour',
      valid_observations: 8,
      expected_observations: 8,
      missing_observations: 0,
      excluded_observations: 0,
      completeness_percentage: 100,
      is_completeness_satisfied: true,
      completeness_rule_label: '75% gate',
      data_quality_warnings: [],
      calculated_average: 48.5,
      freshness_state: 'fresh',
      freshness_message: 'Fresh',
      standard_name: 'CPCB NAAQS (2009)',
      standard_threshold: 100,
      standard_unit: 'µg/m³',
      secondary_benchmark_name: 'WHO AQG (2021)',
      secondary_benchmark_threshold: 100,
      secondary_benchmark_unit: 'µg/m³',
      status: 'below_reference',
      status_label: 'Below Reference',
      ratio_to_standard: 0.485,
      screening_limitations: 'Screening only',
      regulatory_disclaimer: 'Screening only',
      spatial_disclaimer: 'Single station',
      advisories: [],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={o3Measurements}
        assessmentData={o3Assessment}
      />
    );

    const text = container.textContent || '';
    expect(text).toContain('8-hour Telemetry');
    expect(text).toContain('6/8h required');
    expect(text).toContain('gate 8/8 → Passed (≥75%)');
    expect(text).not.toContain('24-Hour Telemetry');
  });

  it('5. derives missing counts from expected_observations minus total_observations', async () => {
    const partialMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 19,
      expected_observations: 24,
      missing_percentage: 20.8,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: Array.from({ length: 19 }).map((_, idx) => ({
        value: 50,
        parameter: 'pm25',
        units: 'µg/m³',
        period_label: 'hour',
        datetime_from_utc: `2026-11-24T${String(idx).padStart(2, '0')}:00:00Z`,
        datetime_to_utc: `2026-11-24T${String(idx + 1).padStart(2, '0')}:00:00Z`,
        is_missing: false,
      })),
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={partialMeasurements}
      />
    );

    const text = container.textContent || '';
    // 24 - 19 = 5 missing
    expect(text).toContain('valid 19/24 h');
    expect(text).toContain('missing 5');
  });

  it('6. preserves leading and trailing gaps on the requested observation window x-axis domain', async () => {
    // Requested window is 00:00 to 24:00 (24 hours), but readings only exist at 12:00 (midpoint!)
    const midWindowMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 2,
      expected_observations: 24,
      missing_percentage: 91.7,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 80,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T12:00:00Z',
          datetime_to_utc: '2026-11-24T13:00:00Z',
          is_missing: false,
        },
        {
          value: 85,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T13:00:00Z',
          datetime_to_utc: '2026-11-24T14:00:00Z',
          is_missing: false,
        },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={midWindowMeasurements}
      />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]');
    expect(svg).toBeInTheDocument();
    const circles = svg!.querySelectorAll('circle');
    expect(circles.length).toBe(2);

    // Plot area runs from plotLeft=54 to plotRight=736 (plotW=682).
    // 13:00Z is at 13/24 (~54.2%) of [00:00..24:00] => x is ~423 (NOT snapped to left edge x=54).
    const firstCx = Number(circles[0].getAttribute('cx'));
    expect(firstCx).toBeGreaterThan(400);
    expect(firstCx).toBeLessThan(500);
  });

  it('7. displays distinct loading state when fetching instead of "No verified observations available"', async () => {
    await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={null}
        isLoadingMeasurements={true}
      />
    );

    expect(screen.getByText(/Loading verified observations/i)).toBeInTheDocument();
    expect(screen.queryByText(/No verified observations available/i)).not.toBeInTheDocument();
  });

  it('8. changing pollutant guard prevents pairing old observations with mismatched assessment', async () => {
    const pm25Measurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 1,
      expected_observations: 24,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 95,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T12:00:00Z',
          datetime_to_utc: '2026-11-24T13:00:00Z',
          is_missing: false,
        },
      ],
    };

    const pm10Assessment: RiskAssessmentResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      sensor_id: 4,
      parameter: 'pm10',
      parameter_display_name: 'PM10',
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
      completeness_rule_label: '75% gate',
      data_quality_warnings: [],
      calculated_average: 250.0,
      freshness_state: 'fresh',
      freshness_message: 'Fresh',
      standard_name: 'CPCB NAAQS (2009)',
      standard_threshold: 100,
      standard_unit: 'µg/m³',
      secondary_benchmark_name: 'WHO AQG (2021)',
      secondary_benchmark_threshold: 45,
      secondary_benchmark_unit: 'µg/m³',
      status: 'above_reference',
      status_label: 'Above Reference',
      ratio_to_standard: 2.5,
      screening_limitations: 'Screening only',
      regulatory_disclaimer: 'Screening only',
      spatial_disclaimer: 'Single station',
      advisories: [],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={pm25Measurements}
        assessmentData={pm10Assessment}
      />
    );

    const text = container.textContent || '';
    // Mismatched PM10 assessment (250.0, 2.5x) must NOT be paired with PM2.5 observations!
    expect(text).not.toContain('250.0');
    expect(text).not.toContain('2.50×');
  });

  it('9. chart renders ONLY genuine non-missing observation points', async () => {
    const mixedMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 2,
      expected_observations: 24,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 40,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T01:00:00Z',
          datetime_to_utc: '2026-11-24T02:00:00Z',
          is_missing: false,
        },
        {
          value: 0,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T02:00:00Z',
          datetime_to_utc: '2026-11-24T03:00:00Z',
          is_missing: true,
        },
        {
          value: 60,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T03:00:00Z',
          datetime_to_utc: '2026-11-24T04:00:00Z',
          is_missing: false,
        },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={mixedMeasurements}
      />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]');
    expect(svg).toBeInTheDocument();
    const circles = svg!.querySelectorAll('circle');
    // Only the 2 non-missing points should be plotted
    expect(circles.length).toBe(2);
  });

  it('10. renders NO fabricated network counts or qualified-finding metrics', async () => {
    const { container } = await renderOverview(<OverviewSection onNavigate={vi.fn()} />);
    const text = container.textContent || '';

    expect(text).not.toContain('Anand Vihar · M 4.8');
    expect(text).not.toContain('Delhi NCR · 5 Stations');
    expect(text).not.toContain('12 heavy-duty transit vehicles');
    expect(text).not.toContain('0.44 kg/day');
    expect(text).not.toContain('R K Puram, ITO');
  });

  it('11. does NOT present hardcoded network cluster counts or fabricated operational statuses as live data', async () => {
    const { container } = await renderOverview(<OverviewSection onNavigate={vi.fn()} />);
    const mapSvg = container.querySelector('svg[aria-label*="India"]');
    expect(mapSvg).toBeInTheDocument();
    const mapCard = mapSvg!.closest('section, div')!;
    const cardText = mapCard.textContent || '';

    for (const fabricatedCount of ['18 stations', '9 stations', '7 stations', '5 stations', '3 stations', '2 stations']) {
      expect(cardText.toLowerCase()).not.toContain(fabricatedCount);
    }
    expect(cardText.toLowerCase()).not.toContain('insufficient');
    expect(cardText.toLowerCase()).not.toContain('complete');
  });

  it('12. sorts descending or unsorted observations chronologically before rendering', async () => {
    const unsortedMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-24T05:00:00Z',
      retrieved_at_utc: '2026-11-24T05:05:00Z',
      total_observations: 3,
      expected_observations: 5,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        {
          value: 90,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T03:00:00Z',
          datetime_to_utc: '2026-11-24T04:00:00Z',
          is_missing: false,
        },
        {
          value: 30,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T01:00:00Z',
          datetime_to_utc: '2026-11-24T02:00:00Z',
          is_missing: false,
        },
        {
          value: 60,
          parameter: 'pm25',
          units: 'µg/m³',
          period_label: 'hour',
          datetime_from_utc: '2026-11-24T02:00:00Z',
          datetime_to_utc: '2026-11-24T03:00:00Z',
          is_missing: false,
        },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={unsortedMeasurements} />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]')!;
    const polyline = svg.querySelector('polyline');
    expect(polyline).toBeInTheDocument();
    const xs = polyline!
      .getAttribute('points')!
      .trim()
      .split(/\s+/)
      .map((pair) => Number(pair.split(',')[0]));
    expect(xs.length).toBe(3);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
  });

  it('13. segments hourly gaps (>90 min) into separate polylines without interpolation', async () => {
    const gappedHourly: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-24T10:00:00Z',
      retrieved_at_utc: '2026-11-24T10:05:00Z',
      total_observations: 4,
      expected_observations: 10,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        { value: 40, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
        { value: 45, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T02:00:00Z', datetime_to_utc: '2026-11-24T03:00:00Z', is_missing: false },
        { value: 70, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T07:00:00Z', datetime_to_utc: '2026-11-24T08:00:00Z', is_missing: false },
        { value: 75, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T08:00:00Z', datetime_to_utc: '2026-11-24T09:00:00Z', is_missing: false },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={gappedHourly} />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]')!;
    expect(svg.querySelectorAll('polyline')).toHaveLength(2);
  });

  it('14. keeps daily observations in 7-day and 30-day windows connected (not split by 90m rule)', async () => {
    const dailyMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-01T00:00:00Z',
      requested_to_utc: '2026-11-08T00:00:00Z',
      retrieved_at_utc: '2026-11-08T00:05:00Z',
      total_observations: 4,
      expected_observations: 7,
      is_stale: false,
      data_integrity_notice: 'Daily averages',
      measurements: [
        { value: 50, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-01T00:00:00Z', datetime_to_utc: '2026-11-02T00:00:00Z', is_missing: false },
        { value: 55, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-02T00:00:00Z', datetime_to_utc: '2026-11-03T00:00:00Z', is_missing: false },
        { value: 60, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-03T00:00:00Z', datetime_to_utc: '2026-11-04T00:00:00Z', is_missing: false },
        { value: 65, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-04T00:00:00Z', datetime_to_utc: '2026-11-05T00:00:00Z', is_missing: false },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={dailyMeasurements} />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]')!;
    expect(svg.querySelectorAll('polyline')).toHaveLength(1);
  });

  it('15. renders multi-day chart ticks with both date and time labels', async () => {
    const thirtyDayMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-01T00:00:00Z',
      requested_to_utc: '2026-12-01T00:00:00Z',
      retrieved_at_utc: '2026-12-01T00:05:00Z',
      total_observations: 2,
      expected_observations: 30,
      is_stale: false,
      data_integrity_notice: 'Daily averages',
      measurements: [
        { value: 50, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-01T00:00:00Z', datetime_to_utc: '2026-11-02T00:00:00Z', is_missing: false },
        { value: 65, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: '2026-11-30T00:00:00Z', datetime_to_utc: '2026-12-01T00:00:00Z', is_missing: false },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={thirtyDayMeasurements} />
    );

    const svgText = container.querySelector('svg[aria-label*="observation time-series chart"]')!.textContent || '';
    expect(svgText).toMatch(/\d{2}\s+(Nov|Dec),\s+\d{2}:\d{2}/);
  });

  it('16. does NOT display a 2 mg/m³ CO threshold while assessment is pending for CO in µg/m³', async () => {
    const coUgMeasurements: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'co',
      parameter_display_name: 'CO',
      units: 'µg/m³',
      sensor_id: 3,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-24T08:00:00Z',
      retrieved_at_utc: '2026-11-24T08:05:00Z',
      total_observations: 2,
      expected_observations: 8,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        { value: 1200, parameter: 'co', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
        { value: 1450, parameter: 'co', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T02:00:00Z', datetime_to_utc: '2026-11-24T03:00:00Z', is_missing: false },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={coUgMeasurements} assessmentData={null} />
    );

    const text = container.textContent || '';
    expect(text).not.toContain('2 mg/m³');
    expect(text).not.toContain('CPCB 2');
    expect(text).toMatch(/Benchmark unavailable/i);
  });

  it('17. omits CO benchmark line when units or assessment context are unknown', async () => {
    const coUnknownUnits: LocationMeasurementsResponse = {
      location_id: 9911,
      station_name: 'Test Station Alpha',
      provider_name: 'CPCB',
      parameter: 'co',
      parameter_display_name: 'CO',
      units: 'ppm',
      sensor_id: 3,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-24T08:00:00Z',
      retrieved_at_utc: '2026-11-24T08:05:00Z',
      total_observations: 2,
      expected_observations: 8,
      is_stale: false,
      data_integrity_notice: 'Physical observations',
      measurements: [
        { value: 0.9, parameter: 'co', units: 'ppm', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
        { value: 1.1, parameter: 'co', units: 'ppm', period_label: 'hour', datetime_from_utc: '2026-11-24T02:00:00Z', datetime_to_utc: '2026-11-24T03:00:00Z', is_missing: false },
      ],
    };

    const { container } = await renderOverview(
      <OverviewSection onNavigate={vi.fn()} selectedLocation={baseLocation} measurementsData={coUnknownUnits} assessmentData={null} />
    );

    const svg = container.querySelector('svg[aria-label*="observation time-series chart"]')!;
    expect(svg.querySelectorAll('line[stroke-dasharray]')).toHaveLength(0);
    expect(container.textContent).toMatch(/Benchmark unavailable/i);
  });

  it('18. displays a visible keyboard focus state on map clusters', async () => {
    const { container } = await renderOverview(<OverviewSection onNavigate={vi.fn()} />);
    const delhiHub = container.querySelector('g[aria-label="Inspect Delhi NCR monitoring hub"]')!;
    expect(delhiHub).toBeInTheDocument();

    fireEvent.focus(delhiHub);
    expect(container.querySelector('[data-testid="hub-focus-ring-delhi"]')).toBeInTheDocument();
  });

  it('19. activates map clusters with Enter and Space keys', async () => {
    const { container } = await renderOverview(<OverviewSection onNavigate={vi.fn()} />);
    const mapSvg = container.querySelector('svg[aria-label*="India"]')!;
    const jaipurHub = container.querySelector('g[aria-label="Inspect Jaipur monitoring hub"]')!;

    const initialViewBox = mapSvg.getAttribute('viewBox');
    fireEvent.keyDown(jaipurHub, { key: 'Enter' });
    const zoomedViewBox = mapSvg.getAttribute('viewBox');
    expect(zoomedViewBox).not.toBe(initialViewBox);

    fireEvent.keyDown(jaipurHub, { key: ' ' });
    expect(mapSvg.getAttribute('viewBox')).toBe(initialViewBox);
  });

  it('20. DOM-content check: Header renders station badge and parameter chip at 390px and 360px window.innerWidth (JSDOM, not real CSS layout)', () => {
    for (const width of [390, 360]) {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
      const { unmount } = render(
        <Header
          activeSection="overview"
          selectedLocation={baseLocation}
          selectedParameter="pm25"
        />
      );
      const badgeText = screen.getByText(/Selected: Test Station Alpha/i);
      expect(badgeText).toBeInTheDocument();
      expect(screen.getByText('PM2.5')).toBeInTheDocument();
      unmount();
    }
  });

  it('21. clears previous station measurements and assessment synchronously when switching stations', () => {
    const stationB: LocationDetail = {
      ...baseLocation,
      id: 7744,
      name: 'Station Beta',
      locality: 'Pune',
      available_parameters: ['pm25'],
    };

    const Probe: React.FC = () => {
      const ctx = useStationContext()!;
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              ctx.selectStationByDetail(baseLocation, 'pm25');
              ctx.setMeasurementsData({
                location_id: 9911,
                station_name: 'Test Station Alpha',
                provider_name: 'CPCB',
                parameter: 'pm25',
                parameter_display_name: 'PM2.5',
                units: 'µg/m³',
                sensor_id: 1,
                requested_from_utc: '2026-11-24T00:00:00Z',
                requested_to_utc: '2026-11-25T00:00:00Z',
                retrieved_at_utc: '2026-11-25T00:05:00Z',
                total_observations: 1,
                expected_observations: 24,
                is_stale: false,
                data_integrity_notice: 'Physical',
                measurements: [],
              });
              ctx.setAssessmentData({
                location_id: 9911,
                station_name: 'Test Station Alpha',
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
                calculated_average: 142.3,
                freshness_state: 'fresh',
                freshness_message: 'Fresh',
                status: 'above_reference',
                status_label: 'Above Reference',
                screening_limitations: '',
                regulatory_disclaimer: '',
                spatial_disclaimer: '',
                advisories: [],
              });
            }}
          >
            Load Alpha
          </button>
          <button type="button" onClick={() => ctx.selectStationByDetail(stationB, 'pm25')}>
            Switch Beta
          </button>
          <span data-testid="station-id">{ctx.selectedLocation?.id ?? 'none'}</span>
          <span data-testid="meas-id">{ctx.measurementsData?.location_id ?? 'none'}</span>
          <span data-testid="assess-avg">{ctx.assessmentData?.calculated_average ?? 'none'}</span>
        </div>
      );
    };

    render(
      <StationProvider>
        <Probe />
      </StationProvider>
    );

    fireEvent.click(screen.getByText('Load Alpha'));
    expect(screen.getByTestId('station-id')).toHaveTextContent('9911');
    expect(screen.getByTestId('meas-id')).toHaveTextContent('9911');
    expect(screen.getByTestId('assess-avg')).toHaveTextContent('142.3');

    fireEvent.click(screen.getByText('Switch Beta'));
    expect(screen.getByTestId('station-id')).toHaveTextContent('7744');
    expect(screen.getByTestId('meas-id')).toHaveTextContent('none');
    expect(screen.getByTestId('assess-avg')).toHaveTextContent('none');
  });

  it('22. does not retain previous station assessment when new station assessment request fails', async () => {
    const stationB: LocationDetail = { ...baseLocation, id: 8822, name: 'Station Beta' };
    vi.spyOn(api, 'checkBackendHealth').mockResolvedValue({
      data: { status: 'ok', app: 'EcoSentinel', version: '0.2.0', timestamp: '', environment: 'test', milestone: '9' },
      error: null,
      latencyMs: 5,
      timedOut: false,
    });
    vi.spyOn(api, 'fetchLocations').mockResolvedValue({
      data: [{ ...baseLocation, id: 9911, datetime_last_utc: '2026-11-25T00:00:00Z' }, { ...stationB, datetime_last_utc: '2026-11-25T00:00:00Z' }],
      error: null,
    });
    vi.spyOn(api, 'fetchLocationDetail').mockImplementation(async (id: number) => ({
      data: id === 9911 ? baseLocation : stationB,
      error: null,
    }));
    vi.spyOn(api, 'fetchMeasurements').mockImplementation(async (id: number) => ({
      data: {
        location_id: id,
        station_name: id === 9911 ? 'Test Station Alpha' : 'Station Beta',
        provider_name: 'CPCB',
        parameter: 'pm25',
        parameter_display_name: 'PM2.5',
        units: 'µg/m³',
        sensor_id: 1,
        requested_from_utc: '2026-11-24T00:00:00Z',
        requested_to_utc: '2026-11-25T00:00:00Z',
        retrieved_at_utc: '2026-11-25T00:05:00Z',
        total_observations: 1,
        expected_observations: 24,
        is_stale: false,
        data_integrity_notice: 'Physical',
        measurements: [
          { value: id === 9911 ? 120 : 40, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
        ],
      },
      error: null,
    }));
    vi.spyOn(api, 'fetchRiskAssessment').mockImplementation(async (id: number) => {
      if (id === 9911) {
        return {
          data: {
            location_id: 9911,
            station_name: 'Test Station Alpha',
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
            calculated_average: 188.4,
            freshness_state: 'fresh',
            freshness_message: 'Fresh',
            standard_threshold: 60,
            standard_unit: 'µg/m³',
            status: 'above_reference',
            status_label: 'Above Reference',
            ratio_to_standard: 3.14,
            screening_limitations: '',
            regulatory_disclaimer: '',
            spatial_disclaimer: '',
            advisories: [],
          },
          error: null,
        };
      }
      return { data: null, error: { error: 'ERR', message: 'Assessment failed', error_code: 'UPSTREAM_ERROR' } };
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/?station=9911']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(container.textContent).toContain('188.4');
    });

    // Trigger station switch via URL / palette button
    fireEvent.click(screen.getByRole('button', { name: /Open quick station and section search/i }));
    await waitFor(() => {
      expect(screen.getByText('Station Beta')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Station Beta'));

    await waitFor(() => {
      expect(container.textContent).toContain('Station Beta');
    });
    expect(container.textContent).not.toContain('188.4');
  });

  it('23. ignores slower out-of-order station detail race after a newer station selection', async () => {
    const stationB: LocationDetail = { ...baseLocation, id: 8833, name: 'Station Beta Fast' };
    let resolveAlpha!: (v: { data: LocationDetail; error: null }) => void;
    const slowAlphaPromise = new Promise<{ data: LocationDetail; error: null }>((res) => {
      resolveAlpha = res;
    });

    vi.spyOn(api, 'checkBackendHealth').mockResolvedValue({
      data: { status: 'ok', app: 'EcoSentinel', version: '0.2.0', timestamp: '', environment: 'test', milestone: '9' },
      error: null,
      latencyMs: 5,
      timedOut: false,
    });
    vi.spyOn(api, 'fetchLocations').mockResolvedValue({
      data: [
        { ...baseLocation, id: 9911, datetime_last_utc: '2026-11-25T00:00:00Z' },
        { ...stationB, id: 8833, datetime_last_utc: '2026-11-25T00:00:00Z' },
      ],
      error: null,
    });
    vi.spyOn(api, 'fetchLocationDetail').mockImplementation((id: number) => {
      if (id === 9911) return slowAlphaPromise;
      return Promise.resolve({ data: stationB, error: null });
    });
    vi.spyOn(api, 'fetchMeasurements').mockResolvedValue({ data: null, error: null });
    vi.spyOn(api, 'fetchRiskAssessment').mockResolvedValue({ data: null, error: null });

    const { container } = render(
      <MemoryRouter initialEntries={['/?station=9911']}>
        <App />
      </MemoryRouter>
    );

    // Open CommandPalette and select Station Beta BEFORE slow Alpha resolves
    fireEvent.click(screen.getByRole('button', { name: /Open quick station and section search/i }));
    await waitFor(() => {
      expect(screen.getByText('Station Beta Fast')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Station Beta Fast'));

    await waitFor(() => {
      expect(container.textContent).toContain('Station Beta Fast');
    });

    // Now resolve slow Alpha response — must be ignored!
    await act(async () => {
      resolveAlpha({ data: baseLocation, error: null });
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Station Beta Fast');
    expect(container.textContent).not.toContain('Selected: Test Station Alpha');
  });

  it('24. rejects mismatched location_id measurements and assessments across Overview components', async () => {
    const otherMeasurements: LocationMeasurementsResponse = {
      location_id: 5555,
      station_name: 'Wrong Foreign Station',
      provider_name: 'CPCB',
      parameter: 'pm25',
      parameter_display_name: 'PM2.5',
      units: 'µg/m³',
      sensor_id: 1,
      requested_from_utc: '2026-11-24T00:00:00Z',
      requested_to_utc: '2026-11-25T00:00:00Z',
      retrieved_at_utc: '2026-11-25T00:05:00Z',
      total_observations: 2,
      expected_observations: 24,
      is_stale: false,
      data_integrity_notice: 'Physical',
      measurements: [
        { value: 333, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
      ],
    };
    const otherAssessment: RiskAssessmentResponse = {
      location_id: 5555,
      station_name: 'Wrong Foreign Station',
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
      calculated_average: 333.3,
      freshness_state: 'fresh',
      freshness_message: 'Fresh',
      standard_threshold: 60,
      standard_unit: 'µg/m³',
      status: 'above_reference',
      status_label: 'Above Reference',
      ratio_to_standard: 5.55,
      screening_limitations: '',
      regulatory_disclaimer: '',
      spatial_disclaimer: '',
      advisories: [],
    };

    const { container } = await renderOverview(
      <OverviewSection
        onNavigate={vi.fn()}
        selectedLocation={baseLocation}
        measurementsData={otherMeasurements}
        assessmentData={otherAssessment}
      />
    );

    const text = container.textContent || '';
    expect(text).toContain('Test Station Alpha');
    expect(text).not.toContain('Wrong Foreign Station');
    expect(text).not.toContain('333.3');
    expect(text).not.toContain('5.55×');
  });

  it('25. uses 8-hour average label for O3 and CO in HomeHeroReading', () => {
    for (const [param, display] of [['o3', 'Ozone (O₃)'], ['co', 'CO']] as const) {
      const { container, unmount } = render(
        <HomeHeroReading
          selectedLocation={baseLocation}
          measurementsData={{
            location_id: 9911,
            station_name: 'Test Station Alpha',
            provider_name: 'CPCB',
            parameter: param,
            parameter_display_name: display,
            units: 'µg/m³',
            sensor_id: 2,
            requested_from_utc: '2026-11-24T16:00:00Z',
            requested_to_utc: '2026-11-25T00:00:00Z',
            retrieved_at_utc: '2026-11-25T00:05:00Z',
            total_observations: 2,
            expected_observations: 8,
            is_stale: false,
            data_integrity_notice: 'Physical',
            measurements: [
              { value: 50, parameter: param, units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T16:00:00Z', datetime_to_utc: '2026-11-24T17:00:00Z', is_missing: false },
              { value: 60, parameter: param, units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T17:00:00Z', datetime_to_utc: '2026-11-24T18:00:00Z', is_missing: false },
            ],
          }}
          assessmentData={{
            location_id: 9911,
            station_name: 'Test Station Alpha',
            parameter: param,
            parameter_display_name: display,
            units: 'µg/m³',
            calculation_timestamp_utc: '2026-11-25T00:05:00Z',
            window_start_utc: '2026-11-24T16:00:00Z',
            window_end_utc: '2026-11-25T00:00:00Z',
            averaging_period_hours: 8,
            averaging_period_label: '8-hour',
            valid_observations: 8,
            expected_observations: 8,
            missing_observations: 0,
            excluded_observations: 0,
            completeness_percentage: 100,
            is_completeness_satisfied: true,
            completeness_rule_label: '75%',
            data_quality_warnings: [],
            calculated_average: 55.0,
            freshness_state: 'fresh',
            freshness_message: 'Fresh',
            status: 'below_reference',
            status_label: 'Below Reference',
            screening_limitations: '',
            regulatory_disclaimer: '',
            spatial_disclaimer: '',
            advisories: [],
          }}
          onExploreStations={vi.fn()}
        />
      );
      expect(container.textContent).toContain('(8-hour avg)');
      expect(container.textContent).not.toContain('(24h avg)');
      unmount();
    }
  });

  it('26. uses 24-hour average label for PM2.5 in HomeHeroReading', () => {
    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        assessmentData={{
          location_id: 9911,
          station_name: 'Test Station Alpha',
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
          calculated_average: 88.0,
          freshness_state: 'fresh',
          freshness_message: 'Fresh',
          status: 'above_reference',
          status_label: 'Above Reference',
          screening_limitations: '',
          regulatory_disclaimer: '',
          spatial_disclaimer: '',
          advisories: [],
        }}
        onExploreStations={vi.fn()}
      />
    );
    expect(container.textContent).toContain('(24-hour avg)');
  });

  it('27. displays 7-day and 30-day trend labels on hero sparkline instead of 24h trend', () => {
    for (const [preset, fromIso, toIso, expectedTrend, expectedAria] of [
      ['7d', '2026-11-18T00:00:00Z', '2026-11-25T00:00:00Z', '7-day trend', '7-day concentration sparkline'],
      ['30d', '2026-10-26T00:00:00Z', '2026-11-25T00:00:00Z', '30-day trend', '30-day concentration sparkline'],
    ] as const) {
      const { container, unmount } = render(
        <HomeHeroReading
          selectedLocation={baseLocation}
          timeRange={preset}
          measurementsData={{
            location_id: 9911,
            station_name: 'Test Station Alpha',
            provider_name: 'CPCB',
            parameter: 'pm25',
            parameter_display_name: 'PM2.5',
            units: 'µg/m³',
            sensor_id: 1,
            requested_from_utc: fromIso,
            requested_to_utc: toIso,
            retrieved_at_utc: toIso,
            total_observations: 2,
            expected_observations: preset === '7d' ? 7 : 30,
            is_stale: false,
            data_integrity_notice: 'Daily',
            measurements: [
              { value: 50, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: fromIso, datetime_to_utc: fromIso, is_missing: false },
              { value: 70, parameter: 'pm25', units: 'µg/m³', period_label: 'day', datetime_from_utc: toIso, datetime_to_utc: toIso, is_missing: false },
            ],
          }}
          onExploreStations={vi.fn()}
        />
      );
      expect(container.textContent).toContain(expectedTrend);
      expect(container.textContent).not.toContain('24h trend');
      expect(container.querySelector(`svg[aria-label="${expectedAria}"]`)).toBeInTheDocument();
      unmount();
    }
  });

  it('28. renders independent hero sparkline paths for separated segments and discrete dot for 1-point segment', () => {
    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        measurementsData={{
          location_id: 9911,
          station_name: 'Test Station Alpha',
          provider_name: 'CPCB',
          parameter: 'pm25',
          parameter_display_name: 'PM2.5',
          units: 'µg/m³',
          sensor_id: 1,
          requested_from_utc: '2026-11-24T00:00:00Z',
          requested_to_utc: '2026-11-24T12:00:00Z',
          retrieved_at_utc: '2026-11-24T12:05:00Z',
          total_observations: 5,
          expected_observations: 12,
          is_stale: false,
          data_integrity_notice: 'Physical',
          measurements: [
            { value: 40, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T00:00:00Z', datetime_to_utc: '2026-11-24T01:00:00Z', is_missing: false },
            { value: 50, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
            // 4h gap -> isolated single-point segment at 06:00
            { value: 90, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T05:00:00Z', datetime_to_utc: '2026-11-24T06:00:00Z', is_missing: false },
            // 4h gap -> second 2-point segment at 10:00..11:00
            { value: 60, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T09:00:00Z', datetime_to_utc: '2026-11-24T10:00:00Z', is_missing: false },
            { value: 70, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T10:00:00Z', datetime_to_utc: '2026-11-24T11:00:00Z', is_missing: false },
          ],
        }}
        onExploreStations={vi.fn()}
      />
    );

    const svg = container.querySelector('svg[aria-label*="concentration sparkline"]')!;
    const linePaths = svg.querySelectorAll('path[fill="none"]');
    const singleDots = svg.querySelectorAll('circle');
    expect(linePaths).toHaveLength(2);
    expect(singleDots).toHaveLength(1);
    // Single dot at 06:00 across [00:00..12:00] => x = 0.5 * 320 = 160
    expect(Number(singleDots[0].getAttribute('cx'))).toBeCloseTo(160, 0);
  });

  it('29. shows selected station insufficient-data message instead of "Select a monitoring station"', () => {
    const { container } = render(
      <HomeHeroReading
        selectedLocation={baseLocation}
        assessmentData={{
          location_id: 9911,
          station_name: 'Test Station Alpha',
          parameter: 'pm25',
          parameter_display_name: 'PM2.5',
          units: 'µg/m³',
          calculation_timestamp_utc: '2026-11-25T00:05:00Z',
          window_start_utc: '2026-11-24T00:00:00Z',
          window_end_utc: '2026-11-25T00:00:00Z',
          averaging_period_hours: 24,
          averaging_period_label: '24-hour',
          valid_observations: 4,
          expected_observations: 24,
          missing_observations: 20,
          excluded_observations: 0,
          completeness_percentage: 16.7,
          is_completeness_satisfied: false,
          completeness_rule_label: '75%',
          data_quality_warnings: [],
          calculated_average: null,
          freshness_state: 'fresh',
          freshness_message: 'Fresh',
          status: 'insufficient_data',
          status_label: 'Insufficient Data',
          screening_limitations: '',
          regulatory_disclaimer: '',
          spatial_disclaimer: '',
          advisories: [],
        }}
        onExploreStations={vi.fn()}
      />
    );

    expect(container.textContent).toContain('Insufficient data for Test Station Alpha');
    expect(container.textContent).not.toContain('Select a monitoring station');
  });

  it('30. shows stale and historical status messages for selected station when average is null', () => {
    for (const [status, freshness, expectedHeading] of [
      ['stale_data', 'stale', 'Stale telemetry at Test Station Alpha'],
      ['historical_data', 'historical', 'Historical archive at Test Station Alpha'],
    ] as const) {
      const { container, unmount } = render(
        <HomeHeroReading
          selectedLocation={baseLocation}
          assessmentData={{
            location_id: 9911,
            station_name: 'Test Station Alpha',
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
            calculated_average: null,
            freshness_state: freshness,
            freshness_message: status,
            status,
            status_label: status,
            screening_limitations: '',
            regulatory_disclaimer: '',
            spatial_disclaimer: '',
            advisories: [],
          }}
          onExploreStations={vi.fn()}
        />
      );
      expect(container.textContent).toContain(expectedHeading);
      expect(container.textContent).not.toContain('Select a monitoring station');
      unmount();
    }
  });

  it('31. splits sub-hourly (15-min) series across 45-min gaps rather than bridging with a 90-min floor', () => {
    const pts = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 10 },
      { timestampMs: Date.parse('2026-11-24T00:15:00Z'), value: 12 },
      // 45-min gap (2 missing 15m intervals)
      { timestampMs: Date.parse('2026-11-24T01:00:00Z'), value: 18 },
      { timestampMs: Date.parse('2026-11-24T01:15:00Z'), value: 20 },
    ];
    const gapMs = computeAdaptiveGapThresholdMs(
      {
        measurements: [
          { period_label: '15m', interval: '00:15:00' },
        ],
      },
      pts
    );
    expect(gapMs).toBe(Math.round(15 * 60 * 1000 * 1.5));
    expect(segmentChronologicalSeries(pts, gapMs)).toHaveLength(2);
  });

  it('32. handles 2-5h metadata-poor cadence and preserves unknown single-pair gaps', () => {
    const pts3h = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T03:00:00Z'), value: 25 },
      { timestampMs: Date.parse('2026-11-24T06:00:00Z'), value: 30 },
      // 12-hour missing interval
      { timestampMs: Date.parse('2026-11-24T18:00:00Z'), value: 45 },
    ];
    const gap3h = computeAdaptiveGapThresholdMs(null, pts3h);
    expect(gap3h).toBe(Math.round(3 * 3600 * 1000 * 1.5));
    expect(segmentChronologicalSeries(pts3h, gap3h)).toHaveLength(2);

    // Unknown single pair 4h apart without metadata stays separated at 90 min
    const singlePair = [
      { timestampMs: Date.parse('2026-11-24T00:00:00Z'), value: 20 },
      { timestampMs: Date.parse('2026-11-24T04:00:00Z'), value: 40 },
    ];
    const gapSingle = computeAdaptiveGapThresholdMs(null, singlePair);
    expect(segmentChronologicalSeries(singlePair, gapSingle)).toHaveLength(2);
  });

  it('33. breaks internal missing multi-day intervals in daily series without bridging', () => {
    const ptsDaily = [
      { timestampMs: Date.parse('2026-11-01T00:00:00Z'), value: 40 },
      { timestampMs: Date.parse('2026-11-02T00:00:00Z'), value: 45 },
      // Missing Nov 3 and Nov 4 (3-day delta = 72h > 36h)
      { timestampMs: Date.parse('2026-11-05T00:00:00Z'), value: 60 },
      { timestampMs: Date.parse('2026-11-06T00:00:00Z'), value: 65 },
    ];
    const gapDaily = computeAdaptiveGapThresholdMs(
      { measurements: [{ period_label: 'day' }] },
      ptsDaily
    );
    expect(gapDaily).toBe(36 * 3600 * 1000);
    expect(segmentChronologicalSeries(ptsDaily, gapDaily)).toHaveLength(2);
  });

  it('34. keeps chart legend entries consistent with benchmark lines actually drawn', () => {
    // Values ~10 µg/m³, CPCB threshold 100 exceeds 2.2*rawMax so it is outside Y domain & not drawn
    const { container } = render(
      <OverviewPreviewChart
        selectedLocation={baseLocation}
        measurementsData={{
          location_id: 9911,
          station_name: 'Test Station Alpha',
          provider_name: 'CPCB',
          parameter: 'pm25',
          parameter_display_name: 'PM2.5',
          units: 'µg/m³',
          sensor_id: 1,
          requested_from_utc: '2026-11-24T00:00:00Z',
          requested_to_utc: '2026-11-24T04:00:00Z',
          retrieved_at_utc: '2026-11-24T04:05:00Z',
          total_observations: 2,
          expected_observations: 4,
          is_stale: false,
          data_integrity_notice: 'Physical',
          measurements: [
            { value: 8, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
            { value: 10, parameter: 'pm25', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T02:00:00Z', datetime_to_utc: '2026-11-24T03:00:00Z', is_missing: false },
          ],
        }}
        assessmentData={{
          location_id: 9911,
          station_name: 'Test Station Alpha',
          parameter: 'pm25',
          parameter_display_name: 'PM2.5',
          units: 'µg/m³',
          calculation_timestamp_utc: '2026-11-24T04:05:00Z',
          window_start_utc: '2026-11-24T00:00:00Z',
          window_end_utc: '2026-11-24T04:00:00Z',
          averaging_period_hours: 24,
          averaging_period_label: '24-hour',
          valid_observations: 2,
          expected_observations: 4,
          missing_observations: 2,
          excluded_observations: 0,
          completeness_percentage: 50,
          is_completeness_satisfied: false,
          completeness_rule_label: '75%',
          data_quality_warnings: [],
          calculated_average: null,
          freshness_state: 'fresh',
          freshness_message: 'Fresh',
          standard_threshold: 100,
          standard_unit: 'µg/m³',
          secondary_benchmark_threshold: 15,
          secondary_benchmark_unit: 'µg/m³',
          status: 'insufficient_data',
          status_label: 'Insufficient Data',
          screening_limitations: '',
          regulatory_disclaimer: '',
          spatial_disclaimer: '',
          advisories: [],
        }}
        onExploreStations={vi.fn()}
      />
    );

    const overlayGroup = container.querySelector('g[aria-label="Guideline threshold overlays"]')!;
    const drawnLines = overlayGroup.querySelectorAll('line').length;
    const text = container.textContent || '';
    expect(drawnLines).toBe(1); // Only WHO 15 is inside Y domain
    expect(text).toContain('WHO 15');
    expect(text).not.toContain('CPCB 100');
  });

  it('35. omits unit-mismatched CPCB and WHO benchmarks in AirQualityChart', () => {
    const { container } = render(
      <AirQualityChart
        measurements={[
          { value: 1200, parameter: 'co', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T01:00:00Z', datetime_to_utc: '2026-11-24T02:00:00Z', is_missing: false },
          { value: 1500, parameter: 'co', units: 'µg/m³', period_label: 'hour', datetime_from_utc: '2026-11-24T02:00:00Z', datetime_to_utc: '2026-11-24T03:00:00Z', is_missing: false },
        ]}
        units="µg/m³"
        parameterDisplayName="CO"
        stationName="Test Station Alpha"
        parameterCode="co"
        cpcbLimit={2}
        cpcbUnit="mg/m³"
        whoGuideline={15}
        whoUnit="ppm"
      />
    );

    const overlayGroup = container.querySelector('g[aria-label="Guideline threshold overlays"]')!;
    expect(overlayGroup.querySelectorAll('line')).toHaveLength(0);
    expect(container.textContent).not.toContain('CPCB 2');
    expect(container.textContent).not.toContain('WHO 15');
  });
});
