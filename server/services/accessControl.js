import crypto from 'node:crypto';

const TOKEN_SECRET = process.env.AUTH_SECRET || 'talentpulse-dev-signing-secret';

export function signUserToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      iat: Date.now(),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyUserToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function resolveRequestUser(db, req) {
  const authHeader = req.headers.authorization;
  let userId = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const claims = verifyUserToken(authHeader.slice(7).trim());
    if (claims?.sub) {
      userId = claims.sub;
    }
  }

  if (!userId && req.headers['x-user-id']) {
    userId = String(req.headers['x-user-id']).trim();
  }

  if (!userId) return null;

  return (
    db.prepare('SELECT id, name, email, role, title FROM users WHERE id = ?').get(userId) || null
  );
}

/**
 * Checks whether a user is an assigned interview panel member, hiring manager,
 * or recruiter associated with the specified JobOpening (either via job_opening_members
 * or by being assigned directly to an interview for a candidate in that JobOpening).
 */
export function canAccessJobOpening(db, userId, jobOpeningId) {
  if (!userId || !jobOpeningId) return false;

  const member = db
    .prepare(
      'SELECT id FROM job_opening_members WHERE job_opening_id = ? AND user_id = ?'
    )
    .get(jobOpeningId, userId);

  if (member) return true;

  const interviewAssignment = db
    .prepare(
      `SELECT i.id
       FROM interviews i
       JOIN candidates c ON c.id = i.candidate_id
       WHERE c.job_opening_id = ? AND i.interviewer_id = ?
       LIMIT 1`
    )
    .get(jobOpeningId, userId);

  return Boolean(interviewAssignment);
}

/**
 * Determines whether Blind Evaluation Mode is active for a user viewing a candidate.
 * Active if the user has any assigned interview for this candidate without a submitted scorecard.
 */
export function isBlindModeActiveForUser(user, interviewsWithScorecards) {
  if (!user) return false;
  return interviewsWithScorecards.some(
    (iv) =>
      (iv.interviewerId === user.id || iv.interviewer === user.name) &&
      !iv.scorecard
  );
}
