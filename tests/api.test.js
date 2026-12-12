import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../server/db/database.js';
import { seedDatabase } from '../server/db/seed.js';
import { createApp } from '../server/index.js';
import {
  calculateWeightedScore,
  getSystemRecommendation,
} from '../server/services/scoring.js';

function startTestServer() {
  const db = createDatabase(':memory:');
  seedDatabase(db, { force: true });
  const app = createApp(db);
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({
        db,
        server,
        baseUrl: `http://127.0.0.1:${port}/api/v1`,
      });
    });
  });
}

test('weighted scoring formula and recommendation triggers', () => {
  const rubrics = [
    { category: 'Coding Skills', weight: 40 },
    { category: 'System Design', weight: 30 },
    { category: 'Communication & Collaboration', weight: 30 },
  ];

  const score1 = calculateWeightedScore(
    [
      { category: 'Coding', rating: 5 },
      { category: 'System Design', rating: 4 },
      { category: 'Communication', rating: 4 },
    ],
    rubrics
  );
  assert.equal(score1, 4.4);
  assert.equal(getSystemRecommendation(score1), 'STRONG_HIRE');

  assert.equal(getSystemRecommendation(4.2), 'STRONG_HIRE');
  assert.equal(getSystemRecommendation(3.2), 'LEAN_HIRE');
  assert.equal(getSystemRecommendation(3.19), 'LEAN_NO_HIRE');
  assert.equal(getSystemRecommendation(2.2), 'LEAN_NO_HIRE');
  assert.equal(getSystemRecommendation(2.19), 'STRONG_NO_HIRE');
});

test('access control enforces JobOpening membership on scorecards', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  // Devon Brooks (user-int-4) is only assigned to job-fullstack, NOT job-backend (cand-1)
  const forbiddenRes = await fetch(`${ctx.baseUrl}/candidates/cand-1/scorecards`, {
    headers: { 'X-User-Id': 'user-int-4' },
  });
  assert.equal(forbiddenRes.status, 403);

  // Alex Rivera (user-int-1) IS assigned to job-backend
  const allowedRes = await fetch(`${ctx.baseUrl}/candidates/cand-1/scorecards`, {
    headers: { 'X-User-Id': 'user-int-1' },
  });
  assert.equal(allowedRes.status, 200);
  const body = await allowedRes.json();
  assert.ok(Array.isArray(body.scorecards));
  assert.ok(body.scorecards.length >= 2);
});

test('blind evaluation mode hides peer feedback until interviewer submits scorecard', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  // For cand-2 (Liam O'Connor), Priya already submitted int-201, while Alex (user-int-1) has pending int-202.
  const beforeRes = await fetch(`${ctx.baseUrl}/candidates/cand-2`, {
    headers: { 'X-User-Id': 'user-int-1' },
  });
  assert.equal(beforeRes.status, 200);
  const beforeData = await beforeRes.json();
  assert.equal(beforeData.candidate.blindModeActive, true);
  assert.equal(beforeData.candidate.compositeScore, null);

  const peerInterviewBefore = beforeData.candidate.interviews.find(
    (iv) => iv.id === 'int-201'
  );
  assert.equal(peerInterviewBefore.blindLocked, true);
  assert.equal(peerInterviewBefore.scorecard, null);

  // Submit Alex's scorecard using exact Section 6 payload
  const submitRes = await fetch(`${ctx.baseUrl}/interviews/int-202/scorecard`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'user-int-1',
    },
    body: JSON.stringify({
      notes: 'Excellent grasp of concurrency models. Standard operational knowledge on DB indexing.',
      recommendation: 'STRONG_HIRE',
      ratings: [
        { category: 'Coding', rating: 5 },
        { category: 'System Design', rating: 4 },
        { category: 'Communication', rating: 4 },
      ],
    }),
  });
  assert.equal(submitRes.status, 201);
  const submitData = await submitRes.json();
  assert.equal(submitData.scorecard.overallScore, 4.4);
  assert.equal(submitData.scorecard.recommendation, 'STRONG_HIRE');

  // After submission, Blind Mode lifts and peer scorecard is visible
  const afterRes = await fetch(`${ctx.baseUrl}/candidates/cand-2`, {
    headers: { 'X-User-Id': 'user-int-1' },
  });
  assert.equal(afterRes.status, 200);
  const afterData = await afterRes.json();
  assert.equal(afterData.candidate.blindModeActive, false);
  assert.ok(afterData.candidate.compositeScore >= 4.3);

  const peerInterviewAfter = afterData.candidate.interviews.find(
    (iv) => iv.id === 'int-201'
  );
  assert.equal(peerInterviewAfter.blindLocked, false);
  assert.ok(peerInterviewAfter.scorecard !== null);
});

test('pipeline stage transition and analytics endpoints work', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const moveRes = await fetch(`${ctx.baseUrl}/candidates/cand-7/stage`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'user-recruiter-1',
    },
    body: JSON.stringify({ stage: 'TECH_SCREEN' }),
  });
  assert.equal(moveRes.status, 200);
  const moveData = await moveRes.json();
  assert.equal(moveData.stage, 'TECH_SCREEN');

  const analyticsRes = await fetch(`${ctx.baseUrl}/analytics/hiring`, {
    headers: { 'X-User-Id': 'user-hm-1' },
  });
  assert.equal(analyticsRes.status, 200);
  const analytics = await analyticsRes.json();
  assert.ok(analytics.summary.totalCandidates >= 10);
  assert.ok(analytics.funnel.length === 5);
  assert.ok(analytics.interviewerSkew.length >= 3);
});
