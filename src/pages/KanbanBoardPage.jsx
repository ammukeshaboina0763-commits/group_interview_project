import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ClipboardEdit,
  Clock,
  Lock,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PIPELINE_STAGES,
  formatDurationSince,
  formatRecommendation,
  getRecommendationBadgeClass,
} from '../lib/format.js';
import CandidateDrawer from '../components/CandidateDrawer.jsx';
import AddCandidateModal from '../components/AddCandidateModal.jsx';

export default function KanbanBoardPage() {
  const { id: selectedCandidateId } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const [candidates, setCandidates] = useState([]);
  const [jobOpenings, setJobOpenings] = useState([]);
  const [search, setSearch] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const [scoreFilter, setScoreFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  async function fetchBoard() {
    setLoading(true);
    try {
      const [candRes, jobsRes] = await Promise.all([
        apiRequest('/candidates'),
        apiRequest('/job-openings'),
      ]);
      setCandidates(candRes.candidates || []);
      setJobOpenings(jobsRes.jobOpenings || []);
    } catch (err) {
      console.error('Failed to load pipeline:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBoard();
  }, [currentUser?.id]);

  async function moveCandidateStage(candidateId, nextStage) {
    const existing = candidates.find((c) => c.id === candidateId);
    if (!existing || existing.stage === nextStage) return;

    const nowIso = new Date().toISOString();
    setCandidates((prev) =>
      prev.map((c) =>
        c.id === candidateId ? { ...c, stage: nextStage, stageUpdatedAt: nowIso } : c
      )
    );

    try {
      await apiRequest(`/candidates/${candidateId}/stage`, {
        method: 'PATCH',
        body: { stage: nextStage },
      });
    } catch (err) {
      console.error('Stage transition failed:', err);
      fetchBoard();
    }
  }

  const filteredCandidates = candidates.filter((c) => {
    if (jobFilter && c.jobOpeningId !== jobFilter) return false;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const match =
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.jobOpening?.title.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (scoreFilter === 'STRONG_HIRE') {
      return c.compositeScore !== null && c.compositeScore >= 4.2;
    }
    if (scoreFilter === 'LEAN_HIRE_PLUS') {
      return c.compositeScore !== null && c.compositeScore >= 3.2;
    }
    if (scoreFilter === 'LOW') {
      return c.compositeScore !== null && c.compositeScore < 3.2;
    }
    if (scoreFilter === 'UNSCORED') {
      return c.compositeScore === null;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Recruitment Pipeline Board</h1>
          <p className="page-subtitle">
            Drag candidates across interview stages, monitor stage durations, and launch structured evaluations.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowAddModal(true)}
        >
          <Plus size={16} />
          Add Candidate
        </button>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            aria-label="Search candidates"
            className="input"
            placeholder="Filter by candidate name, email, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by Job Opening"
          className="select filter-select"
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
        >
          <option value="">All Job Openings ({jobOpenings.length})</option>
          {jobOpenings.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Composite Score"
          className="select filter-select"
          value={scoreFilter}
          onChange={(e) => setScoreFilter(e.target.value)}
        >
          <option value="ALL">All Scores ({candidates.length})</option>
          <option value="STRONG_HIRE">Strong Hire (S ≥ 4.2)</option>
          <option value="LEAN_HIRE_PLUS">Lean Hire+ (S ≥ 3.2)</option>
          <option value="LOW">Below Bar (S &lt; 3.2)</option>
          <option value="UNSCORED">Pending / Locked Score</option>
        </select>
      </div>

      {loading && candidates.length === 0 ? (
        <div className="panel-card">Loading recruitment pipeline...</div>
      ) : (
        <div className="kanban-board">
          {PIPELINE_STAGES.map((stage) => {
            const colCards = filteredCandidates.filter((c) => c.stage === stage.key);
            const isOver = dragOverStage === stage.key;

            return (
              <section
                key={stage.key}
                className={`kanban-column ${isOver ? 'drag-over' : ''}`}
                aria-label={stage.label}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stage.key);
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage.key) setDragOverStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStage(null);
                  const cid = e.dataTransfer.getData('text/plain') || draggedId;
                  if (cid) moveCandidateStage(cid, stage.key);
                  setDraggedId(null);
                }}
              >
                <div className="kanban-col-header">
                  <div className="kanban-col-title">
                    <span className="stage-dot" style={{ background: stage.color }} />
                    <span>{stage.label}</span>
                  </div>
                  <span className="kanban-count">{colCards.length}</span>
                </div>

                {colCards.length === 0 && (
                  <div className="empty-column">Drop candidate here</div>
                )}

                {colCards.map((cand) => (
                  <article
                    key={cand.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedId(cand.id);
                      e.dataTransfer.setData('text/plain', cand.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDraggedId(null);
                      setDragOverStage(null);
                    }}
                    className={`candidate-card ${draggedId === cand.id ? 'dragging' : ''}`}
                  >
                    <div className="card-top">
                      <div>
                        <Link to={`/candidates/${cand.id}`} className="candidate-name-link">
                          {cand.fullName}
                        </Link>
                        <div className="candidate-role">{cand.jobOpening?.title}</div>
                      </div>

                      {!cand.scorecardAccessGranted ? (
                        <span className="badge badge-neutral" title="Restricted to JobOpening panel">
                          <ShieldAlert size={11} /> Restricted
                        </span>
                      ) : cand.blindModeActive ? (
                        <span className="badge badge-lean-no-hire" title="Blind Mode active until your evaluation is submitted">
                          <Lock size={11} /> Blind
                        </span>
                      ) : cand.compositeScore !== null ? (
                        <span className="score-chip">{cand.compositeScore.toFixed(2)}</span>
                      ) : (
                        <span className="badge badge-neutral">Pending</span>
                      )}
                    </div>

                    <div className="card-meta-row">
                      <span className="timer-pill" title="Time in current stage">
                        <Clock size={11} />
                        {formatDurationSince(cand.stageUpdatedAt, nowMs)}
                      </span>
                      {cand.systemRecommendation && !cand.blindModeActive && cand.scorecardAccessGranted && (
                        <span className={`badge ${getRecommendationBadgeClass(cand.systemRecommendation)}`}>
                          {formatRecommendation(cand.systemRecommendation)}
                        </span>
                      )}
                    </div>

                    <div className="card-actions">
                      <select
                        aria-label={`Move ${cand.fullName} stage`}
                        className="stage-mini-select"
                        value={cand.stage}
                        onChange={(e) => moveCandidateStage(cand.id, e.target.value)}
                      >
                        {PIPELINE_STAGES.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>

                      {cand.pendingInterviewIdForUser ? (
                        <Link
                          to={`/candidates/${cand.id}/evaluate?interviewId=${cand.pendingInterviewIdForUser}`}
                          className="btn btn-primary btn-sm"
                        >
                          <ClipboardEdit size={12} />
                          Evaluate
                        </Link>
                      ) : (
                        <Link to={`/candidates/${cand.id}`} className="btn btn-ghost btn-sm">
                          Details
                        </Link>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {selectedCandidateId && (
        <CandidateDrawer
          candidateId={selectedCandidateId}
          onClose={() => navigate('/candidates')}
          onStageUpdated={fetchBoard}
        />
      )}

      {showAddModal && (
        <AddCandidateModal
          jobOpenings={jobOpenings}
          onClose={() => setShowAddModal(false)}
          onCreated={fetchBoard}
        />
      )}
    </div>
  );
}
