import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  RECOMMENDATIONS,
  computeSystemRecommendation,
  formatRecommendation,
  getRecommendationBadgeClass,
} from '../lib/format.js';

const RATING_LABELS = {
  1: 'Below Bar',
  2: 'Developing',
  3: 'Meets Bar',
  4: 'Strong',
  5: 'Exceptional',
};

export default function EvaluateCandidatePage() {
  const { id: candidateId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const [candidate, setCandidate] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [selectedInterviewId, setSelectedInterviewId] = useState(
    searchParams.get('interviewId') || ''
  );
  const [evalContext, setEvalContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form state
  const [ratingsByCategory, setRatingsByCategory] = useState({});
  const [strengths, setStrengths] = useState('');
  const [weaknesses, setWeaknesses] = useState('');
  const [notes, setNotes] = useState('');
  const [manualRec, setManualRec] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  async function loadCandidateInterviews() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/candidates/${candidateId}`);
      const cand = res.candidate;
      setCandidate(cand);

      if (!cand.scorecardsAccessGranted) {
        setInterviews([]);
        setEvalContext(null);
        setLoading(false);
        return;
      }

      const list = cand.interviews || [];
      setInterviews(list);

      const urlId = searchParams.get('interviewId');
      const preferred =
        list.find((iv) => iv.id === urlId) ||
        list.find(
          (iv) =>
            currentUser &&
            (iv.interviewerId === currentUser.id || iv.interviewer === currentUser.name) &&
            !iv.hasSubmittedScorecard
        ) ||
        list.find((iv) => !iv.hasSubmittedScorecard) ||
        list[0];

      if (preferred) {
        setSelectedInterviewId(preferred.id);
      } else {
        setSelectedInterviewId('');
        setEvalContext(null);
        setLoading(false);
      }
    } catch (err) {
      setError(err.message || 'Failed to load candidate');
      setLoading(false);
    }
  }

  async function loadInterviewContext(interviewId) {
    if (!interviewId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/interviews/${interviewId}`);
      setEvalContext(data);

      const existing = data.interview?.scorecard;
      if (existing) {
        const mapped = {};
        for (const criterion of data.rubrics || []) {
          const found = existing.ratings.find(
            (r) =>
              r.category.toLowerCase() === criterion.category.toLowerCase() ||
              criterion.category.toLowerCase().includes(r.category.toLowerCase())
          );
          mapped[criterion.category] = found ? found.rating : 3;
        }
        setRatingsByCategory(mapped);
        setStrengths(existing.strengths || '');
        setWeaknesses(existing.weaknesses || '');
        setNotes(existing.notes || '');
        setManualRec(existing.recommendation);
      } else {
        const defaults = {};
        for (const criterion of data.rubrics || []) {
          defaults[criterion.category] = 4;
        }
        setRatingsByCategory(defaults);
        setStrengths('');
        setWeaknesses('');
        setNotes('');
        setManualRec(null);
        setSubmitSuccess(false);
      }
    } catch (err) {
      setError(err.message || 'Failed to load interview context');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCandidateInterviews();
  }, [candidateId, currentUser?.id]);

  useEffect(() => {
    if (selectedInterviewId) {
      loadInterviewContext(selectedInterviewId);
    }
  }, [selectedInterviewId, currentUser?.id]);

  const rubrics = evalContext?.rubrics || [];

  const liveWeightedScore = useMemo(() => {
    if (rubrics.length === 0) return 0;
    let weightedSum = 0;
    let totalWeight = 0;
    for (const c of rubrics) {
      const r = Number(ratingsByCategory[c.category] || 3);
      const w = Number(c.weight);
      weightedSum += r * w;
      totalWeight += w;
    }
    return totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(2)) : 0;
  }, [rubrics, ratingsByCategory]);

  const systemRecommendation = useMemo(
    () => computeSystemRecommendation(liveWeightedScore),
    [liveWeightedScore]
  );

  const selectedRecommendation = manualRec || systemRecommendation;
  const alreadySubmitted = Boolean(evalContext?.interview?.scorecard);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedInterviewId || alreadySubmitted) return;

    setSubmitting(true);
    setError('');
    try {
      const ratings = rubrics.map((c) => ({
        category: c.category,
        rating: Number(ratingsByCategory[c.category] || 3),
      }));

      await apiRequest(`/interviews/${selectedInterviewId}/scorecard`, {
        method: 'POST',
        body: {
          ratings,
          strengths,
          weaknesses,
          notes:
            notes.trim() ||
            [
              strengths.trim() ? `Strengths: ${strengths.trim()}` : '',
              weaknesses.trim() ? `Weaknesses: ${weaknesses.trim()}` : '',
            ]
              .filter(Boolean)
              .join(' | '),
          recommendation: selectedRecommendation,
        },
      });

      setSubmitSuccess(true);
      await loadInterviewContext(selectedInterviewId);
    } catch (err) {
      setError(err.message || 'Failed to submit scorecard');
    } finally {
      setSubmitting(false);
    }
  }

  if (candidate && !candidate.scorecardsAccessGranted) {
    return (
      <div style={{ maxWidth: 760, margin: '20px auto' }}>
        <Link to={`/candidates/${candidateId}`} className="btn btn-ghost btn-sm" style={{ marginBottom: 14 }}>
          <ArrowLeft size={15} /> Back to Candidate
        </Link>
        <div className="alert-banner alert-rose">
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <ShieldAlert size={20} />
            <div>
              <strong>403 Access Restricted — JobOpening Panel Only</strong>
              <div style={{ marginTop: 4 }}>
                Only assigned interview panel members, hiring managers, and recruiters for{' '}
                <strong>{candidate.jobOpening?.title}</strong> may view or submit scorecards for{' '}
                <strong>{candidate.fullName}</strong>.
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Link to={`/candidates/${candidateId}`} className="btn btn-secondary btn-sm">
              <ArrowLeft size={14} />
              Candidate Drawer
            </Link>
            {evalContext?.blindModeActive ? (
              <span className="badge badge-lean-no-hire">
                <Lock size={12} /> Blind Evaluation Mode Active
              </span>
            ) : (
              <span className="badge badge-strong-hire">
                <Unlock size={12} /> Peer Evaluations Unlocked
              </span>
            )}
          </div>
          <h1 className="page-title">
            Structured Rubric Evaluation{candidate ? ` — ${candidate.fullName}` : ''}
          </h1>
          {candidate && (
            <p className="page-subtitle">
              {candidate.jobOpening?.title} · {candidate.jobOpening?.department}
            </p>
          )}
        </div>

        {interviews.length > 0 && (
          <div style={{ minWidth: 280 }}>
            <label className="form-label" style={{ display: 'block', marginBottom: 4 }}>
              Interview Round
            </label>
            <select
              aria-label="Select Interview Round"
              className="select"
              value={selectedInterviewId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedInterviewId(nextId);
                setSearchParams({ interviewId: nextId });
              }}
            >
              {interviews.map((iv) => (
                <option key={iv.id} value={iv.id}>
                  {iv.roundName} — {iv.interviewer} {iv.hasSubmittedScorecard ? '(Submitted)' : '(Pending)'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && <div className="alert-banner alert-rose" style={{ marginBottom: 16 }}>{error}</div>}

      {submitSuccess && (
        <div className="alert-banner alert-emerald" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <CheckCircle2 size={18} />
            <span>
              <strong>Scorecard submitted!</strong> Weighted score ({liveWeightedScore.toFixed(2)}) recorded and peer feedback is now unlocked.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate(`/candidates/${candidateId}`)}
          >
            Return to Candidate Drawer
          </button>
        </div>
      )}

      {loading ? (
        <div className="panel-card">Loading rubric evaluation sheet...</div>
      ) : !evalContext ? (
        <div className="panel-card">
          No interview round found for this candidate. Schedule a round inside the{' '}
          <Link to={`/candidates/${candidateId}`} style={{ color: '#4f46e5', fontWeight: 600 }}>
            Candidate Drawer
          </Link>
          .
        </div>
      ) : (
        <div className="eval-layout">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {rubrics.map((criterion) => {
              const currentRating = ratingsByCategory[criterion.category] || 3;
              const anchors = criterion.anchors || {};

              return (
                <section key={criterion.id} className="panel-card">
                  <div className="panel-card-title">
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700 }}>{criterion.category}</div>
                      <div style={{ fontSize: 12.5, color: '#475569', fontWeight: 400, marginTop: 2 }}>
                        {criterion.description}
                      </div>
                    </div>
                    <span className="badge badge-accent">Weight: {criterion.weight}%</span>
                  </div>

                  <div className="rating-buttons" role="radiogroup" aria-label={criterion.category}>
                    {[1, 2, 3, 4, 5].map((scoreVal) => {
                      const isSelected = currentRating === scoreVal;
                      return (
                        <button
                          key={scoreVal}
                          type="button"
                          disabled={alreadySubmitted}
                          className={`rating-btn ${isSelected ? 'selected' : ''}`}
                          onClick={() =>
                            setRatingsByCategory((prev) => ({
                              ...prev,
                              [criterion.category]: scoreVal,
                            }))
                          }
                        >
                          <span className="num">{scoreVal}</span>
                          <span className="lbl">{RATING_LABELS[scoreVal]}</span>
                        </button>
                      );
                    })}
                  </div>

                  {Object.keys(anchors).length > 0 && (
                    <div className="anchor-list">
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <div
                          key={lvl}
                          className={`anchor-row ${currentRating === lvl ? 'active' : ''}`}
                        >
                          <strong style={{ fontFamily: 'var(--font-mono)', minWidth: 20 }}>
                            {lvl}:
                          </strong>
                          <span>{anchors[lvl]}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}

            <section className="panel-card" style={{ display: 'grid', gap: 14 }}>
              <div className="panel-card-title" style={{ marginBottom: 0 }}>
                <span>Qualitative Assessment & Evidence</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="eval-strengths">
                    Strengths
                  </label>
                  <textarea
                    id="eval-strengths"
                    className="textarea"
                    rows={4}
                    disabled={alreadySubmitted}
                    placeholder="Specific technical signals, problem-solving strengths, clean abstractions..."
                    value={strengths}
                    onChange={(e) => setStrengths(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="eval-weaknesses">
                    Weaknesses & Gaps
                  </label>
                  <textarea
                    id="eval-weaknesses"
                    className="textarea"
                    rows={4}
                    disabled={alreadySubmitted}
                    placeholder="Areas requiring follow-up, missing edge cases, scalability blind spots..."
                    value={weaknesses}
                    onChange={(e) => setWeaknesses(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="eval-notes">
                  Panel Summary Notes
                </label>
                <textarea
                  id="eval-notes"
                  className="textarea"
                  rows={3}
                  disabled={alreadySubmitted}
                  placeholder="Concise summary for the hiring manager and debrief..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </section>

            <section className="panel-card">
              <div className="panel-card-title">
                <span>Overall Hiring Recommendation</span>
                {manualRec && manualRec !== systemRecommendation && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={alreadySubmitted}
                    onClick={() => setManualRec(null)}
                  >
                    Reset to System ({formatRecommendation(systemRecommendation)})
                  </button>
                )}
              </div>

              <div className="rec-grid">
                {RECOMMENDATIONS.map((rec) => {
                  const isSelected = selectedRecommendation === rec.key;
                  const isSystemMatch = systemRecommendation === rec.key;
                  return (
                    <button
                      key={rec.key}
                      type="button"
                      disabled={alreadySubmitted}
                      className={`rec-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => setManualRec(rec.key)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className={`badge ${rec.badgeClass}`}>{rec.label}</span>
                        <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', color: '#64748b' }}>
                          {rec.range}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>
                        {rec.description}
                      </div>
                      {isSystemMatch && (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#4f46e5', marginTop: 2 }}>
                          ★ System Trigger Match
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {!alreadySubmitted && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Submitting Scorecard...' : 'Finalize & Submit Scorecard'}
                  </button>
                </div>
              )}
            </section>
          </form>

          <aside className="eval-sticky-sidebar">
            <div className="panel-card">
              <div className="panel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Calculator size={16} /> Weighted Score Engine
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div className="score-display-big">{liveWeightedScore.toFixed(2)}</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>out of 5.00 composite</div>
                </div>
                <span className={`badge ${getRecommendationBadgeClass(systemRecommendation)}`}>
                  {formatRecommendation(systemRecommendation)}
                </span>
              </div>

              <div
                style={{
                  marginTop: 14,
                  padding: 10,
                  background: '#f8fafc',
                  borderRadius: 8,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  color: '#334155',
                  lineHeight: 1.6,
                }}
              >
                {rubrics.map((c, idx) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                      {idx > 0 ? '+ ' : ''}
                      ({ratingsByCategory[c.category] || 3} × {c.weight}%)
                    </span>
                    <span>{(((ratingsByCategory[c.category] || 3) * c.weight) / 100).toFixed(2)}</span>
                  </div>
                ))}
                <div
                  style={{
                    borderTop: '1px solid #cbd5e1',
                    marginTop: 6,
                    paddingTop: 6,
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontWeight: 700,
                  }}
                >
                  <span>Composite S</span>
                  <span>{liveWeightedScore.toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-card-title">
                <span>Peer Panel Feedback</span>
                {evalContext.blindModeActive ? (
                  <Lock size={15} color="#d97706" />
                ) : (
                  <Unlock size={15} color="#059669" />
                )}
              </div>

              {evalContext.blindModeActive ? (
                <div className="alert-banner alert-amber" style={{ fontSize: 12.5 }}>
                  Peer ratings and comments ({evalContext.peerEvaluations.length} submitted) are sealed in Blind Evaluation Mode until you submit this scorecard.
                </div>
              ) : evalContext.peerEvaluations.length === 0 ? (
                <div style={{ fontSize: 13, color: '#64748b' }}>
                  No peer scorecards submitted yet for this candidate.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {evalContext.peerEvaluations.map((peer) => (
                    <div
                      key={peer.interviewId}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        padding: 10,
                        background: '#f8fafc',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 13 }}>{peer.interviewer}</strong>
                        <span className="score-chip">{peer.scorecard.overallScore.toFixed(2)}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                        {peer.roundName}
                      </div>
                      <div style={{ marginTop: 6 }}>
                        <span className={`badge ${getRecommendationBadgeClass(peer.scorecard.recommendation)}`}>
                          {formatRecommendation(peer.scorecard.recommendation)}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: '#334155', marginTop: 8 }}>
                        {peer.scorecard.notes}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
