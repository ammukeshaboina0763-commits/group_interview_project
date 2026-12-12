import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function AddCandidateModal({ jobOpenings, onClose, onCreated }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [jobOpeningId, setJobOpeningId] = useState(jobOpenings[0]?.id || '');
  const [resumeText, setResumeText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/candidates', {
        method: 'POST',
        body: { fullName, email, jobOpeningId, resumeText },
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to add candidate');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Add Candidate to Pipeline</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {error && <div className="alert-banner alert-rose">{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="cand-name">
              Full Name
            </label>
            <input
              id="cand-name"
              className="input"
              required
              placeholder="e.g., Maya Patel"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="cand-email">
              Email Address
            </label>
            <input
              id="cand-email"
              type="email"
              className="input"
              required
              placeholder="maya.patel@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="cand-role">
              Target Job Opening
            </label>
            <select
              id="cand-role"
              className="select"
              value={jobOpeningId}
              onChange={(e) => setJobOpeningId(e.target.value)}
            >
              {jobOpenings.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} — {job.department}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="cand-resume">
              Resume Text / Summary (optional)
            </label>
            <textarea
              id="cand-resume"
              className="textarea"
              rows={5}
              placeholder="Paste candidate resume highlights, experience, and education..."
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Candidate'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
