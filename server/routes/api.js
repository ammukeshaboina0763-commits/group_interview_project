import crypto from 'node:crypto';
import express from 'express';
import {
  PIPELINE_STAGES,
  RECOMMENDATIONS,
  calculateWeightedScore,
  getSystemRecommendation,
  normalizeCategory,
} from '../services/scoring.js';
import {
  canAccessJobOpening,
  isBlindModeActiveForUser,
  resolveRequestUser,
  signUserToken,
} from '../services/accessControl.js';
import { computeHiringAnalytics } from '../services/analytics.js';

function formatCandidateBase(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    resumeUrl: row.resume_url,
    jobOpeningId: row.job_opening_id,
    stage: row.stage,
    stageUpdatedAt: row.stage_updated_at,
    createdAt: row.created_at,
    jobOpening: {
      id: row.job_opening_id,
      title: row.job_title,
      department: row.department,
    },
  };
}

function getInterviewsWithScorecards(db, candidateId) {
  const interviews = db
    .prepare(
      `SELECT id, candidate_id, interviewer, interviewer_id, round_name, scheduled_at
       FROM interviews
       WHERE candidate_id = ?
       ORDER BY datetime(scheduled_at) ASC`
    )
    .all(candidateId);

  const scorecardStmt = db.prepare(
    `SELECT id, interview_id, overall_score, recommendation, notes, strengths, weaknesses, submitted_at
     FROM scorecards
     WHERE interview_id = ?`
  );
  const ratingsStmt = db.prepare(
    `SELECT id, scorecard_id, category, rating
     FROM score_ratings
     WHERE scorecard_id = ?`
  );

  return interviews.map((iv) => {
    const sc = scorecardStmt.get(iv.id);
    let scorecard = null;
    if (sc) {
      const ratings = ratingsStmt.all(sc.id).map((r) => ({
        id: r.id,
        scorecardId: r.scorecard_id,
        category: r.category,
        rating: r.rating,
      }));
      scorecard = {
        id: sc.id,
        interviewId: sc.interview_id,
        overallScore: Number(sc.overall_score),
        recommendation: sc.recommendation,
        notes: sc.notes,
        strengths: sc.strengths,
        weaknesses: sc.weaknesses,
        submittedAt: sc.submitted_at,
        ratings,
      };
    }

    return {
      id: iv.id,
      candidateId: iv.candidate_id,
      interviewer: iv.interviewer,
      interviewerId: iv.interviewer_id,
      roundName: iv.round_name,
      scheduledAt: iv.scheduled_at,
      scorecard,
    };
  });
}

function computeAggregateCandidateMetrics(interviews) {
  const submitted = interviews.filter((iv) => iv.scorecard);
  if (submitted.length === 0) {
    return {
      compositeScore: null,
      systemRecommendation: null,
      submittedCount: 0,
      totalInterviews: interviews.length,
      categoryAverages: {},
    };
  }

  const totalScore = submitted.reduce((sum, iv) => sum + iv.scorecard.overallScore, 0);
  const compositeScore = Number((totalScore / submitted.length).toFixed(2));

  const categoryMap = new Map();
  for (const iv of submitted) {
    for (const r of iv.scorecard.ratings) {
      const cat = normalizeCategory(r.category);
      if (!categoryMap.has(cat)) categoryMap.set(cat, []);
      categoryMap.get(cat).push(Number(r.rating));
    }
  }

  const categoryAverages = {};
  for (const [cat, vals] of categoryMap.entries()) {
    const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
    categoryAverages[cat] = Number(avg.toFixed(2));
  }

  return {
    compositeScore,
    systemRecommendation: getSystemRecommendation(compositeScore),
    submittedCount: submitted.length,
    totalInterviews: interviews.length,
    categoryAverages,
  };
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function createApiRouter(db) {
  const router = express.Router();

  // Attach resolved user if Authorization or X-User-Id is present
  router.use((req, _res, next) => {
    req.user = resolveRequestUser(db, req);
    next();
  });

  router.get('/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Persona / Auth endpoints
  router.get('/users', (_req, res) => {
    const users = db
      .prepare('SELECT id, name, email, role, title FROM users ORDER BY role, name')
      .all();

    const memberStmt = db.prepare(
      'SELECT job_opening_id, member_role FROM job_opening_members WHERE user_id = ?'
    );
    const enriched = users.map((u) => ({
      ...u,
      assignedOpenings: memberStmt.all(u.id).map((m) => ({
        jobOpeningId: m.job_opening_id,
        memberRole: m.member_role,
      })),
    }));

    res.json({ users: enriched });
  });

  router.post('/auth/session', (req, res) => {
    const { userId } = req.body || {};
    if (!userId) {
      return res.status(400).json({ error: 'userId is required.' });
    }
    const user = db
      .prepare('SELECT id, name, email, role, title FROM users WHERE id = ?')
      .get(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const token = signUserToken(user);
    return res.json({ token, user });
  });

  // Job Openings & Rubrics
  router.get('/job-openings', (_req, res) => {
    const openings = db.prepare('SELECT id, title, department FROM job_openings ORDER BY title').all();
    const rubricStmt = db.prepare(
      'SELECT id, job_opening_id, category, weight, description, anchors_json FROM rubric_criteria WHERE job_opening_id = ?'
    );
    const memberStmt = db.prepare(
      `SELECT u.id, u.name, u.email, u.role, u.title, jom.member_role
       FROM job_opening_members jom
       JOIN users u ON u.id = jom.user_id
       WHERE jom.job_opening_id = ?`
    );

    const items = openings.map((job) => ({
      ...job,
      rubrics: rubricStmt.all(job.id).map((r) => ({
        id: r.id,
        jobOpeningId: r.job_opening_id,
        category: r.category,
        weight: Number(r.weight),
        description: r.description,
        anchors: JSON.parse(r.anchors_json || '{}'),
      })),
      members: memberStmt.all(job.id),
    }));

    res.json({ jobOpenings: items });
  });

  // List Candidates for Kanban Board
  router.get('/candidates', (req, res) => {
    const { jobOpeningId, stage, search, minScore, maxScore } = req.query;

    const conditions = [];
    const params = [];

    if (jobOpeningId) {
      conditions.push('c.job_opening_id = ?');
      params.push(String(jobOpeningId));
    }
    if (stage && PIPELINE_STAGES.includes(String(stage))) {
      conditions.push('c.stage = ?');
      params.push(String(stage));
    }
    if (search) {
      conditions.push('(LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ?)');
      const term = `%${String(search).toLowerCase()}%`;
      params.push(term, term);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT c.id, c.full_name, c.email, c.resume_url, c.job_opening_id, c.stage, c.stage_updated_at, c.created_at,
                j.title AS job_title, j.department
         FROM candidates c
         JOIN job_openings j ON j.id = c.job_opening_id
         ${whereClause}
         ORDER BY datetime(c.stage_updated_at) DESC`
      )
      .all(...params);

    const results = [];
    for (const row of rows) {
      const hasAccess = req.user
        ? canAccessJobOpening(db, req.user.id, row.job_opening_id)
        : false;
      const interviews = getInterviewsWithScorecards(db, row.id);
      const blindMode = req.user ? isBlindModeActiveForUser(req.user, interviews) : false;
      const metrics = computeAggregateCandidateMetrics(interviews);

      const userPendingInterview = req.user
        ? interviews.find(
            (iv) =>
              (iv.interviewerId === req.user.id || iv.interviewer === req.user.name) &&
              !iv.scorecard
          ) || null
        : null;

      // Enforce both JobOpening access control & Blind Mode on composite score visibility
      const visibleCompositeScore =
        hasAccess && !blindMode ? metrics.compositeScore : null;
      const visibleRecommendation =
        hasAccess && !blindMode ? metrics.systemRecommendation : null;

      if (minScore !== undefined && minScore !== '') {
        if (visibleCompositeScore === null || visibleCompositeScore < Number(minScore)) {
          continue;
        }
      }
      if (maxScore !== undefined && maxScore !== '') {
        if (visibleCompositeScore === null || visibleCompositeScore > Number(maxScore)) {
          continue;
        }
      }

      results.push({
        ...formatCandidateBase(row),
        compositeScore: visibleCompositeScore,
        systemRecommendation: visibleRecommendation,
        submittedScorecardsCount: hasAccess ? metrics.submittedCount : 0,
        totalInterviewsCount: interviews.length,
        scorecardAccessGranted: hasAccess,
        blindModeActive: blindMode,
        pendingInterviewIdForUser: userPendingInterview ? userPendingInterview.id : null,
      });
    }

    res.json({ candidates: results });
  });

  // Create Candidate
  router.post('/candidates', (req, res) => {
    const { fullName, email, jobOpeningId, resumeText, stage } = req.body || {};
    if (!fullName || !email || !jobOpeningId) {
      return res
        .status(400)
        .json({ error: 'fullName, email, and jobOpeningId are required.' });
    }

    const job = db
      .prepare('SELECT id, title, department FROM job_openings WHERE id = ?')
      .get(jobOpeningId);
    if (!job) {
      return res.status(404).json({ error: 'JobOpening not found.' });
    }

    const targetStage =
      stage && PIPELINE_STAGES.includes(stage) ? stage : 'APPLIED';
    const existingEmail = db
      .prepare('SELECT id FROM candidates WHERE LOWER(email) = LOWER(?)')
      .get(email.trim());
    if (existingEmail) {
      return res.status(409).json({ error: 'A candidate with this email already exists.' });
    }

    const id = `cand-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const resumeUrl = `/api/v1/candidates/${id}/resume`;
    const defaultResume =
      resumeText?.trim() ||
      `${fullName.toUpperCase()}\n${email.trim()}\n\nTarget Role: ${job.title} (${job.department})\n\nSUMMARY\nCandidate profile uploaded via TalentPulse Recruitment Pipeline.`;

    db.prepare(
      `INSERT INTO candidates (id, full_name, email, resume_url, resume_text, job_opening_id, stage, stage_updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      fullName.trim(),
      email.trim(),
      resumeUrl,
      defaultResume,
      jobOpeningId,
      targetStage,
      now,
      now
    );

    db.prepare(
      `INSERT INTO stage_history (id, candidate_id, from_stage, to_stage, entered_at, exited_at)
       VALUES (?, ?, NULL, ?, ?, NULL)`
    ).run(crypto.randomUUID(), id, targetStage, now);

    return res.status(201).json({
      candidate: {
        id,
        fullName: fullName.trim(),
        email: email.trim(),
        resumeUrl,
        jobOpeningId,
        stage: targetStage,
        stageUpdatedAt: now,
        createdAt: now,
        jobOpening: job,
      },
    });
  });

  // Candidate Detail & Scorecard Drawer
  router.get('/candidates/:id', (req, res) => {
    const row = db
      .prepare(
        `SELECT c.id, c.full_name, c.email, c.resume_url, c.resume_text, c.job_opening_id,
                c.stage, c.stage_updated_at, c.created_at,
                j.title AS job_title, j.department
         FROM candidates c
         JOIN job_openings j ON j.id = c.job_opening_id
         WHERE c.id = ?`
      )
      .get(req.params.id);

    if (!row) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    const hasAccess = req.user
      ? canAccessJobOpening(db, req.user.id, row.job_opening_id)
      : false;

    const rubrics = db
      .prepare(
        'SELECT id, job_opening_id, category, weight, description, anchors_json FROM rubric_criteria WHERE job_opening_id = ?'
      )
      .all(row.job_opening_id)
      .map((r) => ({
        id: r.id,
        jobOpeningId: r.job_opening_id,
        category: r.category,
        weight: Number(r.weight),
        description: r.description,
        anchors: JSON.parse(r.anchors_json || '{}'),
      }));

    const stageHistory = db
      .prepare(
        `SELECT id, from_stage, to_stage, entered_at, exited_at
         FROM stage_history
         WHERE candidate_id = ?
         ORDER BY datetime(entered_at) ASC`
      )
      .all(row.id)
      .map((h) => ({
        id: h.id,
        fromStage: h.from_stage,
        toStage: h.to_stage,
        enteredAt: h.entered_at,
        exitedAt: h.exited_at,
      }));

    const interviews = getInterviewsWithScorecards(db, row.id);
    const blindMode = req.user ? isBlindModeActiveForUser(req.user, interviews) : false;

    // Redact scorecards if user lacks JobOpening access OR if Blind Evaluation Mode locks peer feedback
    const sanitizedInterviews = interviews.map((iv) => {
      if (!hasAccess) {
        return {
          ...iv,
          hasSubmittedScorecard: Boolean(iv.scorecard),
          accessRestricted: true,
          blindLocked: false,
          scorecard: null,
        };
      }

      const isOwnInterview =
        req.user &&
        (iv.interviewerId === req.user.id || iv.interviewer === req.user.name);

      if (blindMode && !isOwnInterview && iv.scorecard) {
        return {
          ...iv,
          hasSubmittedScorecard: true,
          accessRestricted: false,
          blindLocked: true,
          scorecard: null,
        };
      }

      return {
        ...iv,
        hasSubmittedScorecard: Boolean(iv.scorecard),
        accessRestricted: false,
        blindLocked: false,
      };
    });

    const metrics = computeAggregateCandidateMetrics(interviews);
    const canViewAggregates = hasAccess && !blindMode;

    return res.json({
      candidate: {
        ...formatCandidateBase(row),
        resumeText: row.resume_text,
        jobOpening: {
          id: row.job_opening_id,
          title: row.job_title,
          department: row.department,
          rubrics,
        },
        stageHistory,
        interviews: sanitizedInterviews,
        scorecardsAccessGranted: hasAccess,
        blindModeActive: blindMode,
        compositeScore: canViewAggregates ? metrics.compositeScore : null,
        systemRecommendation: canViewAggregates ? metrics.systemRecommendation : null,
        categoryAverages: canViewAggregates ? metrics.categoryAverages : {},
        submittedCount: hasAccess ? metrics.submittedCount : 0,
        totalInterviews: interviews.length,
      },
    });
  });

  // Strict Scorecards Endpoint (returns 403 Forbidden if user is not assigned to the JobOpening)
  router.get('/candidates/:id/scorecards', (req, res) => {
    const candidate = db
      .prepare('SELECT id, job_opening_id FROM candidates WHERE id = ?')
      .get(req.params.id);
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required to view scorecards.' });
    }
    if (!canAccessJobOpening(db, req.user.id, candidate.job_opening_id)) {
      return res.status(403).json({
        error:
          'Forbidden: Candidate scorecards are strictly visible to assigned panel members, hiring managers, and recruiters for this JobOpening.',
      });
    }

    const interviews = getInterviewsWithScorecards(db, candidate.id);
    const blindMode = isBlindModeActiveForUser(req.user, interviews);

    const scorecards = interviews
      .filter((iv) => iv.scorecard)
      .map((iv) => {
        const isOwn =
          iv.interviewerId === req.user.id || iv.interviewer === req.user.name;
        if (blindMode && !isOwn) {
          return {
            interviewId: iv.id,
            roundName: iv.roundName,
            interviewer: iv.interviewer,
            blindLocked: true,
            scorecard: null,
          };
        }
        return {
          interviewId: iv.id,
          roundName: iv.roundName,
          interviewer: iv.interviewer,
          blindLocked: false,
          scorecard: iv.scorecard,
        };
      });

    return res.json({ blindModeActive: blindMode, scorecards });
  });

  // Update Candidate Contact / Resume
  router.patch('/candidates/:id', (req, res) => {
    const candidate = db
      .prepare('SELECT id, full_name, email, resume_text FROM candidates WHERE id = ?')
      .get(req.params.id);
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    const { fullName, email, resumeText } = req.body || {};
    const nextName = fullName ? String(fullName).trim() : candidate.full_name;
    const nextEmail = email ? String(email).trim() : candidate.email;
    const nextResume =
      resumeText !== undefined ? String(resumeText) : candidate.resume_text;

    if (nextEmail.toLowerCase() !== candidate.email.toLowerCase()) {
      const conflict = db
        .prepare('SELECT id FROM candidates WHERE LOWER(email) = LOWER(?) AND id != ?')
        .get(nextEmail, candidate.id);
      if (conflict) {
        return res.status(409).json({ error: 'Email already assigned to another candidate.' });
      }
    }

    db.prepare(
      'UPDATE candidates SET full_name = ?, email = ?, resume_text = ? WHERE id = ?'
    ).run(nextName, nextEmail, nextResume, candidate.id);

    return res.json({
      candidate: {
        id: candidate.id,
        fullName: nextName,
        email: nextEmail,
        resumeText: nextResume,
      },
    });
  });

  // Transition Candidate Pipeline Stage
  router.patch('/candidates/:id/stage', (req, res) => {
    const { stage } = req.body || {};
    if (!stage || !PIPELINE_STAGES.includes(stage)) {
      return res.status(400).json({
        error: `Invalid stage. Must be one of: ${PIPELINE_STAGES.join(', ')}`,
      });
    }

    const candidate = db
      .prepare('SELECT id, stage FROM candidates WHERE id = ?')
      .get(req.params.id);
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    if (candidate.stage === stage) {
      return res.json({ id: candidate.id, stage, unchanged: true });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        'UPDATE stage_history SET exited_at = ? WHERE candidate_id = ? AND exited_at IS NULL'
      ).run(now, candidate.id);

      db.prepare(
        `INSERT INTO stage_history (id, candidate_id, from_stage, to_stage, entered_at, exited_at)
         VALUES (?, ?, ?, ?, ?, NULL)`
      ).run(crypto.randomUUID(), candidate.id, candidate.stage, stage, now);

      db.prepare(
        'UPDATE candidates SET stage = ?, stage_updated_at = ? WHERE id = ?'
      ).run(stage, now, candidate.id);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({
      id: candidate.id,
      previousStage: candidate.stage,
      stage,
      stageUpdatedAt: now,
    });
  });

  // Serve Candidate Resume Document
  router.get('/candidates/:id/resume', (req, res) => {
    const candidate = db
      .prepare(
        `SELECT c.id, c.full_name, c.email, c.resume_text, j.title AS job_title, j.department
         FROM candidates c
         JOIN job_openings j ON j.id = c.job_opening_id
         WHERE c.id = ?`
      )
      .get(req.params.id);

    if (!candidate) {
      return res.status(404).send('Resume not found');
    }

    if (req.query.format === 'text') {
      res.type('text/plain; charset=utf-8').send(candidate.resume_text);
      return;
    }

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(candidate.full_name)} — Resume</title>
<style>
  body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 28px 32px; color: #1e293b; background: #ffffff; line-height: 1.55; }
  .banner { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 18px; }
  .role { font-size: 12px; font-weight: 600; color: #4f46e5; text-transform: uppercase; letter-spacing: 0.05em; }
  pre { white-space: pre-wrap; font-family: inherit; font-size: 13.5px; margin: 0; }
</style>
</head>
<body>
  <div class="banner">
    <strong>Candidate Resume Preview</strong>
    <span class="role">${escapeHtml(candidate.job_title)} · ${escapeHtml(candidate.department)}</span>
  </div>
  <pre>${escapeHtml(candidate.resume_text)}</pre>
</body>
</html>`;
    res.type('text/html; charset=utf-8').send(html);
  });

  // Schedule a New Interview Round
  router.post('/candidates/:id/interviews', (req, res) => {
    const candidate = db
      .prepare('SELECT id, job_opening_id FROM candidates WHERE id = ?')
      .get(req.params.id);
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    const { interviewerId, interviewer, roundName, scheduledAt } = req.body || {};
    if (!roundName) {
      return res.status(400).json({ error: 'roundName is required.' });
    }

    let resolvedName = interviewer ? String(interviewer).trim() : '';
    let resolvedId = interviewerId ? String(interviewerId).trim() : null;

    if (resolvedId) {
      const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(resolvedId);
      if (!user) {
        return res.status(404).json({ error: 'Interviewer user not found.' });
      }
      resolvedName = user.name;
    }

    if (!resolvedName) {
      return res.status(400).json({ error: 'interviewer or interviewerId is required.' });
    }

    const id = `int-${crypto.randomUUID().slice(0, 8)}`;
    const when = scheduledAt || new Date().toISOString();

    db.prepare(
      `INSERT INTO interviews (id, candidate_id, interviewer, interviewer_id, round_name, scheduled_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, candidate.id, resolvedName, resolvedId, roundName.trim(), when);

    return res.status(201).json({
      interview: {
        id,
        candidateId: candidate.id,
        interviewer: resolvedName,
        interviewerId: resolvedId,
        roundName: roundName.trim(),
        scheduledAt: when,
        scorecard: null,
      },
    });
  });

  // Fetch single interview context for Structured Rubric Evaluation Form
  router.get('/interviews/:id', (req, res) => {
    const iv = db
      .prepare(
        `SELECT i.id, i.candidate_id, i.interviewer, i.interviewer_id, i.round_name, i.scheduled_at,
                c.full_name AS candidate_name, c.email AS candidate_email, c.stage, c.job_opening_id,
                j.title AS job_title, j.department
         FROM interviews i
         JOIN candidates c ON c.id = i.candidate_id
         JOIN job_openings j ON j.id = c.job_opening_id
         WHERE i.id = ?`
      )
      .get(req.params.id);

    if (!iv) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    if (req.user && !canAccessJobOpening(db, req.user.id, iv.job_opening_id)) {
      return res.status(403).json({
        error:
          'Forbidden: Only assigned interview panel members, hiring managers, and recruiters for this JobOpening can access this evaluation.',
      });
    }

    const rubrics = db
      .prepare(
        'SELECT id, job_opening_id, category, weight, description, anchors_json FROM rubric_criteria WHERE job_opening_id = ?'
      )
      .all(iv.job_opening_id)
      .map((r) => ({
        id: r.id,
        jobOpeningId: r.job_opening_id,
        category: r.category,
        weight: Number(r.weight),
        description: r.description,
        anchors: JSON.parse(r.anchors_json || '{}'),
      }));

    const allCandidateInterviews = getInterviewsWithScorecards(db, iv.candidate_id);
    const currentInterview = allCandidateInterviews.find((item) => item.id === iv.id);
    const blindMode = req.user
      ? isBlindModeActiveForUser(req.user, allCandidateInterviews)
      : !currentInterview?.scorecard;

    const peerEvaluations = allCandidateInterviews
      .filter((item) => item.id !== iv.id && item.scorecard)
      .map((item) => ({
        interviewId: item.id,
        roundName: item.roundName,
        interviewer: item.interviewer,
        blindLocked: blindMode,
        scorecard: blindMode ? null : item.scorecard,
      }));

    return res.json({
      interview: {
        id: iv.id,
        candidateId: iv.candidate_id,
        interviewer: iv.interviewer,
        interviewerId: iv.interviewer_id,
        roundName: iv.round_name,
        scheduledAt: iv.scheduled_at,
        scorecard: currentInterview?.scorecard || null,
      },
      candidate: {
        id: iv.candidate_id,
        fullName: iv.candidate_name,
        email: iv.candidate_email,
        stage: iv.stage,
        jobOpeningId: iv.job_opening_id,
        jobTitle: iv.job_title,
        department: iv.department,
      },
      rubrics,
      blindModeActive: blindMode,
      peerEvaluations,
    });
  });

  // Section 6 REST API Spec: Submit Candidate Evaluation
  // POST /api/v1/interviews/:id/scorecard
  router.post('/interviews/:id/scorecard', (req, res) => {
    const interview = db
      .prepare(
        `SELECT i.id, i.candidate_id, i.interviewer, i.interviewer_id, i.round_name,
                c.job_opening_id
         FROM interviews i
         JOIN candidates c ON c.id = i.candidate_id
         WHERE i.id = ?`
      )
      .get(req.params.id);

    if (!interview) {
      return res.status(404).json({ error: 'Interview not found.' });
    }

    if (req.user && !canAccessJobOpening(db, req.user.id, interview.job_opening_id)) {
      return res.status(403).json({
        error:
          'Forbidden: You are not assigned to this JobOpening panel and cannot submit a scorecard.',
      });
    }

    const existing = db
      .prepare('SELECT id FROM scorecards WHERE interview_id = ?')
      .get(interview.id);
    if (existing) {
      return res
        .status(409)
        .json({ error: 'A scorecard has already been submitted for this interview.' });
    }

    const { notes, strengths = '', weaknesses = '', recommendation, ratings } = req.body || {};

    if (!Array.isArray(ratings) || ratings.length === 0) {
      return res.status(400).json({ error: 'ratings array is required.' });
    }

    for (const r of ratings) {
      const val = Number(r.rating);
      if (!r.category || !Number.isInteger(val) || val < 1 || val > 5) {
        return res.status(400).json({
          error: `Each rating must include a category and an integer rating between 1 and 5.`,
        });
      }
    }

    const rubricCriteria = db
      .prepare('SELECT category, weight FROM rubric_criteria WHERE job_opening_id = ?')
      .all(interview.job_opening_id);

    let overallScore;
    try {
      overallScore = calculateWeightedScore(ratings, rubricCriteria);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const systemRecommendation = getSystemRecommendation(overallScore);
    const chosenRecommendation = recommendation || systemRecommendation;

    if (!RECOMMENDATIONS.includes(chosenRecommendation)) {
      return res.status(400).json({
        error: `Invalid recommendation. Must be one of: ${RECOMMENDATIONS.join(', ')}`,
      });
    }

    const resolvedNotes =
      notes !== undefined && String(notes).trim() !== ''
        ? String(notes).trim()
        : [
            strengths ? `Strengths: ${String(strengths).trim()}` : '',
            weaknesses ? `Weaknesses: ${String(weaknesses).trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n\n') || 'Evaluation submitted.';

    const scorecardId = crypto.randomUUID();
    const submittedAt = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO scorecards (id, interview_id, overall_score, recommendation, notes, strengths, weaknesses, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        scorecardId,
        interview.id,
        overallScore,
        chosenRecommendation,
        resolvedNotes,
        String(strengths || '').trim(),
        String(weaknesses || '').trim(),
        submittedAt
      );

      const insertRating = db.prepare(
        'INSERT INTO score_ratings (id, scorecard_id, category, rating) VALUES (?, ?, ?, ?)'
      );
      for (const r of ratings) {
        insertRating.run(
          crypto.randomUUID(),
          scorecardId,
          String(r.category).trim(),
          Number(r.rating)
        );
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const savedRatings = db
      .prepare('SELECT id, scorecard_id, category, rating FROM score_ratings WHERE scorecard_id = ?')
      .all(scorecardId)
      .map((r) => ({
        id: r.id,
        scorecardId: r.scorecard_id,
        category: r.category,
        rating: r.rating,
      }));

    return res.status(201).json({
      scorecard: {
        id: scorecardId,
        interviewId: interview.id,
        overallScore,
        systemRecommendation,
        recommendation: chosenRecommendation,
        notes: resolvedNotes,
        strengths: String(strengths || '').trim(),
        weaknesses: String(weaknesses || '').trim(),
        submittedAt,
        ratings: savedRatings,
      },
    });
  });

  // Pipeline Analytics & Bias Prevention Insights
  router.get('/analytics/hiring', (req, res) => {
    const jobOpeningId = req.query.jobOpeningId ? String(req.query.jobOpeningId) : null;
    const analytics = computeHiringAnalytics(db, { jobOpeningId });
    res.json(analytics);
  });

  return router;
}
