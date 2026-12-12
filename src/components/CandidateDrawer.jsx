import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarPlus,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  Mail,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PIPELINE_STAGES,
  STAGE_LABEL_MAP,
  formatDurationSince,
  formatRecommendation,
  getRecommendationBadgeClass,
} from '../lib/format.js';

export default function CandidateDrawer({ candidateId, onClose, onStageUpdated }) {
  const { currentUser, users } = useAuth();
  const [candidate, setCandidate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('evaluations');

  // Schedule interview form
  const [showSchedule, setShowSchedule] = useState(false);
  const [roundName, setRoundName] = useState('');
  const [interviewerId, setInterviewerId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [scheduling, setScheduling] = useState(false);

  // Contact / profile edit state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editResume, setEditResume] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');

  async function loadCandidate() {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/candidates/${candidateId}`);
      setCandidate(data.candidate);
      setEditName(data.candidate.fullName);
      setEditEmail(data.candidate.email);
      setEditResume(data.candidate.resumeText || '');
      if (!interviewerId && users.length > 0) {
        setInterviewerId(users.find((u) => u.role === 'TECHNICAL_INTERVIEWER')?.id || users[0].id);
      }
    } catch (err) {
      setError(err.message || 'Failed to load candidate details');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCandidate();
  }, [candidateId, currentUser?.id]);

  async function handleStageChange(nextStage) {
    try {
      await apiRequest(`/candidates/${candidateId}/stage`, {
        method: 'PATCH',
        body: { stage: nextStage },
      });
      await loadCandidate();
      if (onStageUpdated) onStageUpdated();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleScheduleInterview(e) {
    e.preventDefault();
    setScheduling(true);
    setError('');
    try {
      await apiRequest(`/candidates/${candidateId}/interviews`, {
        method: 'POST',
        body: {
          roundName,
          interviewerId,
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : new Date().toISOString(),
        },
      });
      setRoundName('');
      setScheduledAt('');
      setShowSchedule(false);
      await loadCandidate();
      if (onStageUpdated) onStageUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setScheduling(false);
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice('');
    setError('');
    try {
      await apiRequest(`/candidates/${candidateId}`, {
        method: 'PATCH',
        body: {
          fullName: editName,
          email: editEmail,
          resumeText: editResume,
        },
      });
      setProfileNotice('Candidate contact & resume saved.');
      await loadCandidate();
      if (onStageUpdated) onStageUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  const pendingUserInterview =
    candidate?.interviews?.find(
      (iv) =>
        currentUser &&
        (iv.interviewerId === currentUser.id || iv.interviewer === currentUser.name) &&
        !iv.hasSubmittedScorecard
    ) || null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        aria-label="Candidate Deep-Dive Drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            {loading && !candidate ? (
              <h2 style={{ margin: 0, fontSize: 19 }}>Loading candidate...</h2>
            ) : candidate ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{candidate.fullName}</h2>
                  {candidate.systemRecommendation && (
                    <span className={`badge ${getRecommendationBadgeClass(candidate.systemRecommendation)}`}>
                      {formatRecommendation(candidate.systemRecommendation)}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
                  {candidate.jobOpening?.title} · {candidate.jobOpening?.department}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                  <a
                    href={`mailto:${candidate.email}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: '#4f46e5', fontWeight: 500 }}
                  >
                    <Mail size={13} />
                    {candidate.email}
                  </a>
                  <span className="timer-pill">
                    <Clock size={12} />
                    In {STAGE_LABEL_MAP[candidate.stage]}: {formatDurationSince(candidate.stageUpdatedAt)}
                  </span>
                </div>
              </>
            ) : null}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {candidate && (
              <select
                aria-label="Candidate Pipeline Stage"
                className="select"
                style={{ width: 'auto', fontSize: 12.5, padding: '6px 10px' }}
                value={candidate.stage}
                onChange={(e) => handleStageChange(e.target.value)}
              >
                {PIPELINE_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close drawer">
              <X size={19} />
            </button>
          </div>
        </div>

        <div className="drawer-tabs">
          <button
            type="button"
            className={`drawer-tab ${activeTab === 'evaluations' ? 'active' : ''}`}
            onClick={() => setActiveTab('evaluations')}
          >
            <ClipboardCheck size={15} />
            Evaluations & Timeline
          </button>
          <button
            type="button"
            className={`drawer-tab ${activeTab === 'resume' ? 'active' : ''}`}
            onClick={() => setActiveTab('resume')}
          >
            <FileText size={15} />
            Resume Preview
          </button>
          <button
            type="button"
            className={`drawer-tab ${activeTab === 'contact' ? 'active' : ''}`}
            onClick={() => setActiveTab('contact')}
          >
            <UserCheck size={15} />
            Contact & Profile
          </button>
        </div>

        <div className="drawer-body">
          {error && <div className="alert-banner alert-rose">{error}</div>}

          {!loading && candidate && activeTab === 'evaluations' && (
            <>
              {!candidate.scorecardsAccessGranted && (
                <div className="alert-banner alert-rose">
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>403 Access Restricted — JobOpening Panel Only</strong>
                      <div style={{ marginTop: 3 }}>
                        Candidate scorecards for <strong>{candidate.jobOpening.title}</strong> are strictly visible to assigned interview panel members, hiring managers, and recruiters associated with this opening. Switch persona in the top bar to view scorecards.
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {candidate.scorecardsAccessGranted && candidate.blindModeActive && (
                <div className="alert-banner alert-amber">
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <Lock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>Blind Evaluation Mode Active</strong>
                      <div style={{ marginTop: 3 }}>
                        To prevent confirmation bias, peer feedback and composite scores are hidden until you submit your assigned evaluation.
                      </div>
                    </div>
                  </div>
                  {pendingUserInterview && (
                    <Link
                      to={`/candidates/${candidate.id}/evaluate?interviewId=${pendingUserInterview.id}`}
                      className="btn btn-primary btn-sm"
                      style={{ flexShrink: 0 }}
                    >
                      Evaluate Now
                    </Link>
                  )}
                </div>
              )}

              {candidate.scorecardsAccessGranted && !candidate.blindModeActive && (
                <div className="panel-card">
                  <div className="panel-card-title">
                    <span>Aggregated Scorecard Summary</span>
                    <span className="score-chip">
                      {candidate.compositeScore !== null
                        ? `${candidate.compositeScore.toFixed(2)} / 5.00`
                        : 'No Scorecards'}
                    </span>
                  </div>

                  {candidate.compositeScore !== null ? (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {Object.entries(candidate.categoryAverages || {}).map(([cat, avg]) => (
                        <div key={cat}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                            <span style={{ fontWeight: 600 }}>{cat}</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{avg.toFixed(2)} / 5</span>
                          </div>
                          <div className="bar-track">
                            <div className="bar-fill" style={{ width: `${(avg / 5) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#64748b' }}>
                      No completed interview scorecards yet.
                    </div>
                  )}
                </div>
              )}

              <div className="panel-card">
                <div className="panel-card-title">
                  <span>Interview Rounds ({candidate.interviews.length})</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowSchedule((v) => !v)}
                  >
                    <CalendarPlus size={14} />
                    Schedule Round
                  </button>
                </div>

                {showSchedule && (
                  <form
                    onSubmit={handleScheduleInterview}
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: 12,
                      marginBottom: 14,
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="form-field">
                        <label className="form-label">Round Name</label>
                        <input
                          className="input"
                          required
                          placeholder="e.g., System Design Deep-Dive"
                          value={roundName}
                          onChange={(e) => setRoundName(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Assigned Interviewer</label>
                        <select
                          className="select"
                          value={interviewerId}
                          onChange={(e) => setInterviewerId(e.target.value)}
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                      <input
                        type="datetime-local"
                        className="input"
                        style={{ maxWidth: 230 }}
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowSchedule(false)}>
                          Cancel
                        </button>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={scheduling}>
                          {scheduling ? 'Scheduling...' : 'Save Round'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div className="timeline-list">
                  {candidate.interviews.length === 0 && (
                    <div style={{ fontSize: 13, color: '#64748b' }}>
                      No interviews scheduled yet.
                    </div>
                  )}
                  {candidate.interviews.map((iv) => (
                    <div key={iv.id} className="timeline-item">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{iv.roundName}</div>
                          <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>
                            Interviewer: <strong>{iv.interviewer}</strong> ·{' '}
                            {new Date(iv.scheduledAt).toLocaleString()}
                          </div>
                        </div>

                        {iv.accessRestricted ? (
                          <span className="badge badge-neutral">
                            <Lock size={12} /> Access Restricted
                          </span>
                        ) : iv.blindLocked ? (
                          <span className="badge badge-lean-no-hire">
                            <Lock size={12} /> Blind Locked
                          </span>
                        ) : iv.scorecard ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="score-chip">{iv.scorecard.overallScore.toFixed(2)}</span>
                            <span className={`badge ${getRecommendationBadgeClass(iv.scorecard.recommendation)}`}>
                              {formatRecommendation(iv.scorecard.recommendation)}
                            </span>
                          </div>
                        ) : (
                          <Link
                            to={`/candidates/${candidate.id}/evaluate?interviewId=${iv.id}`}
                            className="btn btn-primary btn-sm"
                          >
                            Start Evaluation
                          </Link>
                        )}
                      </div>

                      {iv.scorecard && !iv.blindLocked && !iv.accessRestricted && (
                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #f1f5f9', display: 'grid', gap: 8 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {iv.scorecard.ratings.map((r) => (
                              <span key={r.id} className="badge badge-neutral">
                                {r.category}: <strong>{r.rating}/5</strong>
                              </span>
                            ))}
                          </div>
                          {iv.scorecard.strengths && (
                            <div style={{ fontSize: 12.5 }}>
                              <strong style={{ color: '#059669' }}>Strengths:</strong> {iv.scorecard.strengths}
                            </div>
                          )}
                          {iv.scorecard.weaknesses && (
                            <div style={{ fontSize: 12.5 }}>
                              <strong style={{ color: '#d97706' }}>Weaknesses:</strong> {iv.scorecard.weaknesses}
                            </div>
                          )}
                          <div style={{ fontSize: 13, color: '#334155', background: '#f8fafc', padding: '8px 10px', borderRadius: 8 }}>
                            {iv.scorecard.notes}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel-card">
                <div className="panel-card-title">
                  <span>Pipeline Stage History</span>
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {candidate.stageHistory.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12.5,
                        padding: '6px 10px',
                        background: '#f8fafc',
                        borderRadius: 8,
                      }}
                    >
                      <span>
                        <strong>{STAGE_LABEL_MAP[h.toStage] || h.toStage}</strong>
                        {h.fromStage ? ` (from ${STAGE_LABEL_MAP[h.fromStage]})` : ' (Initial)'}
                      </span>
                      <span style={{ color: '#64748b', fontFamily: 'var(--font-mono)' }}>
                        {new Date(h.enteredAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {!loading && candidate && activeTab === 'resume' && (
            <div className="panel-card">
              <div className="panel-card-title">
                <span>Uploaded Resume Preview</span>
                <a
                  href={`/api/v1/candidates/${candidate.id}/resume`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <ExternalLink size={14} />
                  Open Full Document
                </a>
              </div>
              <iframe
                title={`${candidate.fullName} Resume`}
                className="resume-frame"
                src={`/api/v1/candidates/${candidate.id}/resume`}
              />
            </div>
          )}

          {!loading && candidate && activeTab === 'contact' && (
            <div className="panel-card">
              <div className="panel-card-title">
                <span>Contact & Resume Management</span>
              </div>
              {profileNotice && <div className="alert-banner alert-emerald" style={{ marginBottom: 12 }}>{profileNotice}</div>}
              <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label">Full Name</label>
                  <input className="input" required value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div className="form-field">
                  <label className="form-label">Email</label>
                  <input type="email" className="input" required value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
                </div>
                <div className="form-field">
                  <label className="form-label">Resume Document Text</label>
                  <textarea
                    className="textarea"
                    rows={10}
                    value={editResume}
                    onChange={(e) => setEditResume(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? 'Saving...' : 'Save Contact Details'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
