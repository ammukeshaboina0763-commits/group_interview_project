import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatRecommendation } from '../lib/format.js';

function skewBadge(status, delta) {
  const signed = delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2);
  if (status === 'LENIENT_SKEW') {
    return (
      <span className="badge badge-lean-hire" title="Scores significantly above panel mean">
        Lenient Skew ({signed})
      </span>
    );
  }
  if (status === 'HARSH_SKEW') {
    return (
      <span className="badge badge-lean-no-hire" title="Scores significantly below panel mean">
        Harsh Skew ({signed})
      </span>
    );
  }
  return (
    <span className="badge badge-strong-hire" title="Aligned with panel baseline">
      Calibrated ({signed})
    </span>
  );
}

export default function AnalyticsPage() {
  const [jobOpenings, setJobOpenings] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/job-openings')
      .then((res) => setJobOpenings(res.jobOpenings || []))
      .catch((err) => console.error(err));
  }, []);

  useEffect(() => {
    setLoading(true);
    const query = selectedJobId ? `?jobOpeningId=${encodeURIComponent(selectedJobId)}` : '';
    apiRequest(`/analytics/hiring${query}`)
      .then((data) => setAnalytics(data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [selectedJobId]);

  const summary = analytics?.summary;
  const maxAvgHours = Math.max(
    ...(analytics?.timeInStage || []).map((t) => t.avgHours),
    1
  );
  const maxDistCount = Math.max(
    ...(analytics?.scoreDistribution || []).map((d) => d.count),
    1
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pipeline Analytics &amp; Bias Prevention Insights</h1>
          <p className="page-subtitle">
            Monitor stage conversion throughput, time-in-stage bottlenecks, and interviewer scoring calibration skew.
          </p>
        </div>

        <select
          aria-label="Filter Analytics by Job Opening"
          className="select filter-select"
          value={selectedJobId}
          onChange={(e) => setSelectedJobId(e.target.value)}
        >
          <option value="">All Job Openings</option>
          {jobOpenings.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
      </div>

      {loading || !analytics ? (
        <div className="panel-card">Calculating pipeline metrics...</div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Candidates</div>
              <div className="kpi-value">{summary.totalCandidates}</div>
              <div className="kpi-hint">{summary.activeInPipeline} currently active</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Offer Conversion Rate</div>
              <div className="kpi-value">{summary.offerConversionPct}%</div>
              <div className="kpi-hint">
                {summary.offersExtended} extended · {summary.rejectedCount} rejected
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Team Mean Score</div>
              <div className="kpi-value">
                {summary.globalMeanScore.toFixed(2)}{' '}
                <span style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>
                  (σ {summary.globalStdDev.toFixed(2)})
                </span>
              </div>
              <div className="kpi-hint">
                Across {summary.totalEvaluationsSubmitted} submitted scorecards
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Pipeline Bottleneck</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>
                {summary.bottleneckStage ? summary.bottleneckStage.label : '—'}
              </div>
              <div className="kpi-hint">
                {summary.bottleneckStage
                  ? `Avg ${summary.bottleneckStage.avgDays} days (${summary.bottleneckStage.avgHours}h) in stage`
                  : 'Insufficient stage history'}
              </div>
            </div>
          </div>

          <div className="analytics-grid">
            {/* Funnel Conversion Rates */}
            <section className="panel-card">
              <div className="panel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <TrendingUp size={16} color="#4f46e5" />
                  Pipeline Throughput &amp; Conversion Funnel
                </span>
              </div>

              <div style={{ display: 'grid', gap: 14 }}>
                {analytics.funnel.map((step) => (
                  <div key={step.stage}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                      <span>
                        <strong>{step.label}</strong>{' '}
                        <span style={{ color: '#64748b' }}>
                          ({step.reachedCount} reached · {step.currentCount} currently here)
                        </span>
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {step.conversionFromAppliedPct}% of total
                      </span>
                    </div>
                    <div className="bar-track" style={{ height: 14 }}>
                      <div
                        className="bar-fill"
                        style={{
                          width: `${Math.max(step.conversionFromAppliedPct, step.reachedCount > 0 ? 4 : 0)}%`,
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3 }}>
                      Step conversion from prior stage: <strong>{step.conversionFromPrevPct}%</strong>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Time in Stage Metrics */}
            <section className="panel-card">
              <div className="panel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Clock size={16} color="#d97706" />
                  Time-in-Stage Velocity
                </span>
              </div>

              <div style={{ display: 'grid', gap: 13 }}>
                {analytics.timeInStage.map((item) => {
                  const pct = (item.avgHours / maxAvgHours) * 100;
                  const isBottleneck = summary.bottleneckStage?.stage === item.stage;
                  return (
                    <div key={item.stage}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <strong>{item.label}</strong>
                          {isBottleneck && (
                            <span className="badge badge-lean-no-hire">
                              <AlertTriangle size={11} /> Bottleneck
                            </span>
                          )}
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>
                          avg <strong>{item.avgDays}d</strong> ({item.avgHours}h) · med {item.medianDays}d
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${item.sampleSize ? Math.max(pct, 5) : 0}%`,
                            background: isBottleneck
                              ? 'linear-gradient(90deg, #d97706, #f59e0b)'
                              : 'linear-gradient(90deg, #0284c7, #38bdf8)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Interviewer Scoring Skew Detection */}
            <section className="panel-card" style={{ gridColumn: '1 / -1' }}>
              <div className="panel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <BarChart3 size={16} color="#4f46e5" />
                  Interviewer Scoring Calibration &amp; Skew Detection
                </span>
                <span className="badge badge-neutral">
                  Team Baseline Mean: {summary.globalMeanScore.toFixed(2)} / 5.00
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: 12 }}>
                      <th style={{ padding: '8px 10px' }}>Interviewer</th>
                      <th style={{ padding: '8px 10px' }}>Evals</th>
                      <th style={{ padding: '8px 10px' }}>Mean Score</th>
                      <th style={{ padding: '8px 10px', minWidth: 220 }}>Score Range vs Team Baseline (1–5)</th>
                      <th style={{ padding: '8px 10px' }}>Calibration Status</th>
                      <th style={{ padding: '8px 10px' }}>Recommendation Mix</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.interviewerSkew.map((row) => {
                      const leftPct = ((row.minScore - 1) / 4) * 100;
                      const widthPct = Math.max(((row.maxScore - row.minScore) / 4) * 100, 3);
                      const meanPct = ((row.meanScore - 1) / 4) * 100;
                      const baselinePct = ((summary.globalMeanScore - 1) / 4) * 100;

                      return (
                        <tr key={row.interviewer} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '12px 10px', fontWeight: 600 }}>{row.interviewer}</td>
                          <td style={{ padding: '12px 10px', fontFamily: 'var(--font-mono)' }}>
                            {row.evaluationsCount}
                          </td>
                          <td style={{ padding: '12px 10px' }}>
                            <span className="score-chip">{row.meanScore.toFixed(2)}</span>
                          </td>
                          <td style={{ padding: '12px 10px' }}>
                            <div
                              style={{
                                position: 'relative',
                                height: 18,
                                background: '#f1f5f9',
                                borderRadius: 999,
                              }}
                              title={`Min ${row.minScore} – Max ${row.maxScore}, Mean ${row.meanScore}`}
                            >
                              {/* Team baseline vertical marker */}
                              <div
                                style={{
                                  position: 'absolute',
                                  left: `${baselinePct}%`,
                                  top: -3,
                                  bottom: -3,
                                  width: 2,
                                  background: '#0f172a',
                                  zIndex: 2,
                                }}
                              />
                              {/* Min-Max spread bar */}
                              <div
                                style={{
                                  position: 'absolute',
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  top: 4,
                                  bottom: 4,
                                  background: '#c7d2fe',
                                  borderRadius: 999,
                                }}
                              />
                              {/* Interviewer mean dot */}
                              <div
                                style={{
                                  position: 'absolute',
                                  left: `calc(${meanPct}% - 6px)`,
                                  top: 3,
                                  width: 12,
                                  height: 12,
                                  borderRadius: '50%',
                                  background: '#4f46e5',
                                  border: '2px solid #ffffff',
                                  zIndex: 3,
                                }}
                              />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: '#64748b', marginTop: 3 }}>
                              <span>Min {row.minScore.toFixed(1)}</span>
                              <span>Max {row.maxScore.toFixed(1)}</span>
                            </div>
                          </td>
                          <td style={{ padding: '12px 10px' }}>
                            {skewBadge(row.skewStatus, row.deltaFromTeamMean)}
                          </td>
                          <td style={{ padding: '12px 10px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {Object.entries(row.recommendations)
                                .filter(([, cnt]) => cnt > 0)
                                .map(([rec, cnt]) => (
                                  <span key={rec} className="badge badge-neutral">
                                    {formatRecommendation(rec)}: {cnt}
                                  </span>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Score Distribution across Recommendation Bands */}
            <section className="panel-card" style={{ gridColumn: '1 / -1' }}>
              <div className="panel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <CheckCircle2 size={16} color="#059669" />
                  Composite Score Distribution by Recommendation Threshold
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                {analytics.scoreDistribution.map((bucket) => (
                  <div
                    key={bucket.key}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: 12,
                      background: '#f8fafc',
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#334155' }}>{bucket.label}</div>
                    <div style={{ fontSize: 24, fontWeight: 700, margin: '6px 0' }}>{bucket.count}</div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${(bucket.count / maxDistCount) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
