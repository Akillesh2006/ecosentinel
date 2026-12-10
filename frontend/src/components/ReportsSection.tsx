import React from 'react';
import type { LocationDetail, LocationMeasurementsResponse, RiskAssessmentResponse, SectionId } from '../types';
import { EnvironmentalActionPlan } from './EnvironmentalActionPlan';
import { generateObservationsCsv, generateDossierJson, generateDossierCsv, downloadFile } from '../utils/exportEvidence';
import { ActionPlanSummaryBanner } from './action/ActionPlanSummaryBanner';
import styles from './action/ActionPlan.module.css';

interface ReportsSectionProps {
  locationDetail: LocationDetail | null;
  measurementsData: LocationMeasurementsResponse | null;
  assessmentData?: RiskAssessmentResponse | null;
  onNavigate: (sectionId: SectionId) => void;
  hidden?: boolean;
}

function formatOptionalLocalTimestamp(iso?: string | null): string {
  if (!iso || typeof iso !== 'string' || iso.trim().length === 0) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString();
}

export const ReportsSection: React.FC<ReportsSectionProps> = ({
  locationDetail,
  measurementsData: rawMeasurementsData,
  assessmentData: rawAssessmentData,
  onNavigate,
  hidden,
}) => {
  const measurementsData =
    rawMeasurementsData && (!locationDetail || rawMeasurementsData.location_id === locationDetail.id)
      ? rawMeasurementsData
      : null;
  const assessmentData =
    rawAssessmentData &&
    (!locationDetail || rawAssessmentData.location_id === locationDetail.id) &&
    (!measurementsData || rawAssessmentData.location_id === measurementsData.location_id)
      ? rawAssessmentData
      : null;

  const stats = React.useMemo(() => {
    if (!measurementsData || measurementsData.measurements.length === 0) {
      return null;
    }
    const values = measurementsData.measurements
      .map((m) => m.value)
      .filter((v) => typeof v === 'number' && !isNaN(v) && v >= 0)
      .sort((a, b) => a - b);
    if (values.length === 0) return null;
    const sum = values.reduce((acc, v) => acc + v, 0);
    const mean = sum / values.length;
    const min = values[0];
    const max = values[values.length - 1];
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 !== 0 ? values[mid] : (values[mid - 1] + values[mid]) / 2;

    return {
      count: values.length,
      min: min.toFixed(2),
      max: max.toFixed(2),
      mean: mean.toFixed(2),
      median: median.toFixed(2),
    };
  }, [measurementsData]);

  const summaryCompleteness = React.useMemo(() => {
    if (!measurementsData) {
      return { pct: null as number | null, isSatisfied: false, hasVerifiedAverage: false };
    }
    let pct: number | null = null;
    if (
      assessmentData &&
      typeof assessmentData.completeness_percentage === 'number' &&
      Number.isFinite(assessmentData.completeness_percentage)
    ) {
      pct = assessmentData.completeness_percentage;
    } else if (measurementsData.total_observations === 0) {
      pct = 0;
    } else if (
      measurementsData.expected_observations !== null &&
      measurementsData.expected_observations !== undefined &&
      measurementsData.expected_observations > 0
    ) {
      pct = Math.min(
        100,
        (measurementsData.total_observations / measurementsData.expected_observations) * 100
      );
    } else if (
      measurementsData.missing_percentage !== null &&
      measurementsData.missing_percentage !== undefined
    ) {
      pct = Math.max(0, 100 - measurementsData.missing_percentage);
    }

    const isSatisfied = Boolean(
      pct !== null &&
        pct >= 75 &&
        (!assessmentData || assessmentData.is_completeness_satisfied !== false)
    );
    const hasVerifiedAverage = Boolean(
      assessmentData &&
        typeof assessmentData.calculated_average === 'number' &&
        Number.isFinite(assessmentData.calculated_average)
    );

    return { pct, isSatisfied, hasVerifiedAverage };
  }, [measurementsData, assessmentData]);

  const showQualifiedSampleMean =
    summaryCompleteness.isSatisfied && summaryCompleteness.hasVerifiedAverage;

  return (
    <article
      id="panel-reports"
      role="tabpanel"
      aria-labelledby="tab-reports"
      hidden={hidden}
      className={`${hidden ? styles.hiddenPanel : ''} eco-stagger`.trim()}
    >
      <header className="section-header">
        <h2>Investigation Reports &amp; Summaries</h2>
        <p className="section-subtitle">
          Explainable, evidence-backed environmental intelligence summaries and active dataset dossiers.
        </p>
      </header>

      <ActionPlanSummaryBanner
        locationDetail={locationDetail}
        measurementsData={measurementsData}
        assessmentData={assessmentData}
      />

      {measurementsData && stats ? (
        <div className={`card ${styles.summaryCard}`}>
          <div className={styles.summaryHeader}>
            <div>
              <div className="station-badges">
                <span className="pill-tag pill-active">Client-Side Summary Dossier</span>
                <span className="pill-tag">{measurementsData.parameter_display_name}</span>
                <span className="pill-tag">Station #{measurementsData.location_id}</span>
              </div>
              <h3 className={`card-title ${styles.summaryTitle}`}>
                {measurementsData.station_name}
              </h3>
              <p className={styles.summarySubtitle}>
                Source: <strong>{measurementsData.provider_name}</strong> · Units:{' '}
                <strong>{measurementsData.units}</strong>
              </p>
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate('investigate')}
            >
              Back to Investigation Chart
            </button>
          </div>

          <div className={`metrics-strip ${styles.metricsStrip}`}>
            <div className="metric-cell">
              <span className="metric-label">Observations</span>
              <span className="metric-value">{stats.count}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">
                {showQualifiedSampleMean
                  ? 'Retrieved-Sample Mean'
                  : 'Retrieved-Sample Mean (Withheld)'}
              </span>
              {showQualifiedSampleMean ? (
                <span className="metric-value font-mono">
                  {stats.mean} {measurementsData.units}
                </span>
              ) : (
                <span className="metric-value">
                  Unavailable
                </span>
              )}
              {!showQualifiedSampleMean && (
                <span className="metric-note">
                  {!summaryCompleteness.isSatisfied
                    ? 'Withheld below 75% completeness gate'
                    : 'Withheld until verified backend assessment is available'}
                </span>
              )}
            </div>
            <div className="metric-cell">
              <span className="metric-label">Median Concentration</span>
              <span className="metric-value font-mono">
                {stats.median} {measurementsData.units}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Observed Range (Min - Max)</span>
              <span className="metric-value font-mono">
                {stats.min} – {stats.max}
              </span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Data Completeness</span>
              <span className="metric-value">
                {summaryCompleteness.pct !== null
                  ? `${summaryCompleteness.pct.toFixed(1)}%`
                  : 'Unknown'}
              </span>
            </div>
          </div>

          <div className={`chart-disclaimer ${styles.disclaimerSpacing}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span>
              <strong>Statistical Summary Scope:</strong> This view generates a verified, client-side statistical summary
              of the currently retrieved observations. Physical observations are evaluated without data imputation or synthetic curve fitting.
            </span>
          </div>

          <div className={`empty-state-meta-box ${styles.fullWidthMeta}`}>
            <div className="meta-item">
              <span className="meta-label">Period Start</span>
              <span className="meta-val font-mono">
                {formatOptionalLocalTimestamp(measurementsData.requested_from_utc)}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Period End</span>
              <span className="meta-val font-mono">
                {formatOptionalLocalTimestamp(measurementsData.requested_to_utc)}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Latest Sensor Observation</span>
              <span className="meta-val font-mono">
                {measurementsData.sensor_datetime_last_local ||
                  (measurementsData.sensor_datetime_last_utc
                    ? new Date(measurementsData.sensor_datetime_last_utc).toUTCString()
                    : 'None recorded')}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Retrieved At</span>
              <span className="meta-val font-mono">
                {new Date(measurementsData.retrieved_at_utc).toISOString().replace('T', ' ').substring(0, 19)} UTC
              </span>
            </div>
            {locationDetail && locationDetail.coordinates && (
              <div className="meta-item">
                <span className="meta-label">Station Coordinates</span>
                <span className="meta-val font-mono">
                  {locationDetail.coordinates.latitude.toFixed(4)}°N,{' '}
                  {locationDetail.coordinates.longitude.toFixed(4)}°E
                </span>
              </div>
            )}
          </div>

          <div className={`export-action-bar ${styles.exportBar}`}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const csv = generateObservationsCsv(measurementsData, locationDetail);
                const safeStation = (measurementsData.station_name || 'station')
                  .replace(/[^a-z0-9_-]/gi, '_')
                  .toLowerCase();
                downloadFile(
                  csv,
                  `ecosentinel_observations_${measurementsData.location_id}_${measurementsData.parameter}_${safeStation}.csv`,
                  'text/csv'
                );
              }}
              aria-label="Download verified observations CSV"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.btnIcon}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download Observations (CSV)
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const jsonStr = generateDossierJson({ locationDetail, measurementsData, assessmentData });
                const safeStation = (measurementsData.station_name || 'station')
                  .replace(/[^a-z0-9_-]/gi, '_')
                  .toLowerCase();
                downloadFile(
                  jsonStr,
                  `ecosentinel_dossier_${measurementsData.location_id}_${safeStation}.json`,
                  'application/json'
                );
              }}
              aria-label="Download complete evidence dossier JSON"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.btnIcon}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download Evidence Dossier (JSON)
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const csv = generateDossierCsv({ locationDetail, measurementsData, assessmentData });
                const safeStation = (measurementsData.station_name || 'station')
                  .replace(/[^a-z0-9_-]/gi, '_')
                  .toLowerCase();
                downloadFile(
                  csv,
                  `ecosentinel_dossier_summary_${measurementsData.location_id}_${safeStation}.csv`,
                  'text/csv'
                );
              }}
              aria-label="Download evidence dossier summary CSV"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={styles.btnIcon}>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download Dossier Summary (CSV)
            </button>
          </div>
        </div>
      ) : null}

      {assessmentData && (
        <div
          className={`card ${
            assessmentData.status === 'historical_data'
              ? styles.screeningCardHistorical
              : styles.screeningCardElevated
          }`}
        >
          <h3 className="card-title">
            <span className="card-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </span>
            {assessmentData.status === 'historical_data'
              ? `Retrospective Environmental Evidence Dossier: ${assessmentData.parameter_display_name}`
              : `Operational Screening Dossier: ${assessmentData.parameter_display_name}`}
          </h3>
          <div className={`empty-state-meta-box ${styles.screeningMeta}`}>
            <div className="meta-item">
              <span className="meta-label">Standard Benchmark</span>
              <span className="meta-val">
                {assessmentData.standard_name || 'CPCB NAAQS'} ({assessmentData.averaging_period_label})
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Reference Threshold</span>
              <span className="meta-val">
                {assessmentData.standard_threshold !== null && assessmentData.standard_threshold !== undefined
                  ? `${assessmentData.standard_threshold} ${assessmentData.standard_unit || assessmentData.units}`
                  : 'N/A'}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Screening Assessment</span>
              <span className="meta-val">{assessmentData.status_label}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">Calculated Window Mean</span>
              <span className="meta-val">
                {assessmentData.calculated_average !== null && assessmentData.calculated_average !== undefined
                  ? `${assessmentData.calculated_average.toFixed(2)} ${assessmentData.units}`
                  : 'None (Insufficient completeness)'}
              </span>
            </div>
          </div>
          <div className={`chart-disclaimer ${styles.disclaimerNoMargin}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span>
              <strong>Scientific &amp; Regulatory Distinction:</strong> Operational screening against a rolling window serves as local facility decision support and does not constitute a formal statutory regulatory compliance determination under the Air (Prevention and Control of Pollution) Act, 1981.
            </span>
          </div>
        </div>
      )}

      <EnvironmentalActionPlan
        locationDetail={locationDetail}
        measurementsData={measurementsData}
        assessmentData={assessmentData}
      />

      {!measurementsData && !assessmentData && (
        <div className="empty-state-box">
          <div className="empty-state-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </div>
          <h3 className="empty-state-title">No Active Investigation Loaded</h3>
          <p className="empty-state-desc">
            To view an investigation summary dossier and facility environmental action plan, select an Indian monitoring station and retrieve observations in the Investigate tab.
          </p>
          <button
            type="button"
            className={`btn-primary ${styles.emptyCta}`}
            onClick={() => onNavigate('investigate')}
          >
            Launch Air Quality Investigation
          </button>
        </div>
      )}
    </article>
  );
};
