import { PIPELINE_STAGES, STAGE_LABELS, getSystemRecommendation } from './scoring.js';

function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdDev(values) {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance =
    values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function computeHiringAnalytics(db, { jobOpeningId = null } = {}) {
  const params = [];
  const jobFilterClause = jobOpeningId ? 'WHERE c.job_opening_id = ?' : '';
  if (jobOpeningId) params.push(jobOpeningId);

  const candidates = db
    .prepare(
      `SELECT c.id, c.full_name, c.stage, c.job_opening_id, c.created_at, c.stage_updated_at,
              j.title AS job_title, j.department
       FROM candidates c
       JOIN job_openings j ON j.id = c.job_opening_id
       ${jobFilterClause}`
    )
    .all(...params);

  const stageCounts = {};
  for (const stage of PIPELINE_STAGES) {
    stageCounts[stage] = 0;
  }
  for (const c of candidates) {
    stageCounts[c.stage] = (stageCounts[c.stage] || 0) + 1;
  }

  // Funnel progression counts based on stage_history (ever reached each stage)
  const historyRows = db
    .prepare(
      `SELECT sh.candidate_id, sh.to_stage, sh.entered_at, sh.exited_at
       FROM stage_history sh
       JOIN candidates c ON c.id = sh.candidate_id
       ${jobFilterClause}`
    )
    .all(...params);

  const reachedByStage = {};
  const durationsByStageHours = {};
  for (const stage of PIPELINE_STAGES) {
    reachedByStage[stage] = new Set();
    durationsByStageHours[stage] = [];
  }

  const nowMs = Date.now();
  for (const row of historyRows) {
    if (reachedByStage[row.to_stage]) {
      reachedByStage[row.to_stage].add(row.candidate_id);
    }
    const startMs = new Date(row.entered_at).getTime();
    const endMs = row.exited_at ? new Date(row.exited_at).getTime() : nowMs;
    const hours = Math.max(0, (endMs - startMs) / (1000 * 3600));
    if (durationsByStageHours[row.to_stage]) {
      durationsByStageHours[row.to_stage].push(hours);
    }
  }

  const funnelStages = [
    'APPLIED',
    'TECH_SCREEN',
    'SYSTEM_DESIGN',
    'MANAGER_ROUND',
    'OFFER_EXTENDED',
  ];

  const totalApplied = Math.max(reachedByStage.APPLIED.size, candidates.length, 1);

  const funnel = funnelStages.map((stage, idx) => {
    const reached = reachedByStage[stage].size;
    const prevReached = idx === 0 ? reached : Math.max(reachedByStage[funnelStages[idx - 1]].size, 1);
    return {
      stage,
      label: STAGE_LABELS[stage],
      reachedCount: reached,
      currentCount: stageCounts[stage] || 0,
      conversionFromPrevPct: idx === 0 ? 100 : Number(((reached / prevReached) * 100).toFixed(1)),
      conversionFromAppliedPct: Number(((reached / totalApplied) * 100).toFixed(1)),
    };
  });

  const timeInStage = PIPELINE_STAGES.map((stage) => {
    const hrs = durationsByStageHours[stage] || [];
    const avgHours = mean(hrs);
    const medHours = median(hrs);
    return {
      stage,
      label: STAGE_LABELS[stage],
      sampleSize: hrs.length,
      avgHours: Number(avgHours.toFixed(1)),
      avgDays: Number((avgHours / 24).toFixed(2)),
      medianDays: Number((medHours / 24).toFixed(2)),
    };
  });

  // Scorecard & interviewer skew analytics
  const scorecardRows = db
    .prepare(
      `SELECT s.id AS scorecard_id, s.overall_score, s.recommendation, s.submitted_at,
              i.interviewer, i.interviewer_id, i.round_name,
              c.id AS candidate_id, c.full_name AS candidate_name, c.stage, c.job_opening_id
       FROM scorecards s
       JOIN interviews i ON i.id = s.interview_id
       JOIN candidates c ON c.id = i.candidate_id
       ${jobFilterClause}`
    )
    .all(...params);

  const ratingRows = db
    .prepare(
      `SELECT sr.scorecard_id, sr.category, sr.rating
       FROM score_ratings sr
       JOIN scorecards s ON s.id = sr.scorecard_id
       JOIN interviews i ON i.id = s.interview_id
       JOIN candidates c ON c.id = i.candidate_id
       ${jobFilterClause}`
    )
    .all(...params);

  const ratingsByScorecard = new Map();
  for (const r of ratingRows) {
    if (!ratingsByScorecard.has(r.scorecard_id)) {
      ratingsByScorecard.set(r.scorecard_id, []);
    }
    ratingsByScorecard.get(r.scorecard_id).push(r);
  }

  const allScores = scorecardRows.map((s) => Number(s.overall_score));
  const globalMeanScore = Number(mean(allScores).toFixed(2));
  const globalStdDev = Number(stdDev(allScores).toFixed(2));

  const byInterviewer = new Map();
  for (const row of scorecardRows) {
    const key = row.interviewer;
    if (!byInterviewer.has(key)) {
      byInterviewer.set(key, {
        interviewer: row.interviewer,
        interviewerId: row.interviewer_id,
        scores: [],
        recommendations: {
          STRONG_HIRE: 0,
          LEAN_HIRE: 0,
          LEAN_NO_HIRE: 0,
          STRONG_NO_HIRE: 0,
        },
        categoryTotals: {},
        buckets: { '1-2': 0, '2-3': 0, '3-4': 0, '4-5': 0 },
      });
    }

    const entry = byInterviewer.get(key);
    const score = Number(row.overall_score);
    entry.scores.push(score);
    entry.recommendations[row.recommendation] =
      (entry.recommendations[row.recommendation] || 0) + 1;

    if (score < 2) entry.buckets['1-2'] += 1;
    else if (score < 3) entry.buckets['2-3'] += 1;
    else if (score < 4) entry.buckets['3-4'] += 1;
    else entry.buckets['4-5'] += 1;

    const ratings = ratingsByScorecard.get(row.scorecard_id) || [];
    for (const r of ratings) {
      if (!entry.categoryTotals[r.category]) {
        entry.categoryTotals[r.category] = [];
      }
      entry.categoryTotals[r.category].push(Number(r.rating));
    }
  }

  const interviewerSkew = Array.from(byInterviewer.values())
    .map((entry) => {
      const avg = mean(entry.scores);
      const delta = avg - globalMeanScore;
      let skewLabel = 'CALIBRATED';
      if (entry.scores.length >= 2) {
        if (delta >= 0.45) skewLabel = 'LENIENT_SKEW';
        else if (delta <= -0.45) skewLabel = 'HARSH_SKEW';
      }

      const categoryAverages = {};
      for (const [cat, vals] of Object.entries(entry.categoryTotals)) {
        categoryAverages[cat] = Number(mean(vals).toFixed(2));
      }

      return {
        interviewer: entry.interviewer,
        interviewerId: entry.interviewerId,
        evaluationsCount: entry.scores.length,
        meanScore: Number(avg.toFixed(2)),
        minScore: Number(Math.min(...entry.scores).toFixed(2)),
        maxScore: Number(Math.max(...entry.scores).toFixed(2)),
        stdDev: Number(stdDev(entry.scores).toFixed(2)),
        deltaFromTeamMean: Number(delta.toFixed(2)),
        skewStatus: skewLabel,
        recommendations: entry.recommendations,
        distributionBuckets: entry.buckets,
        categoryAverages,
      };
    })
    .sort((a, b) => b.meanScore - a.meanScore);

  const scoreDistribution = [
    { label: '4.2 – 5.0 (Strong Hire)', count: allScores.filter((s) => s >= 4.2).length, key: 'STRONG_HIRE' },
    { label: '3.2 – 4.19 (Lean Hire)', count: allScores.filter((s) => s >= 3.2 && s < 4.2).length, key: 'LEAN_HIRE' },
    { label: '2.2 – 3.19 (Lean No Hire)', count: allScores.filter((s) => s >= 2.2 && s < 3.2).length, key: 'LEAN_NO_HIRE' },
    { label: '< 2.2 (Strong No Hire)', count: allScores.filter((s) => s < 2.2).length, key: 'STRONG_NO_HIRE' },
  ];

  // Overall KPI summary
  const offersCount = stageCounts.OFFER_EXTENDED || 0;
  const rejectedCount = stageCounts.REJECTED || 0;
  const activeCount = candidates.length - offersCount - rejectedCount;

  const avgDaysList = timeInStage.filter((t) => t.sampleSize > 0 && t.stage !== 'OFFER_EXTENDED' && t.stage !== 'REJECTED');
  const bottleneckStage = avgDaysList.length
    ? [...avgDaysList].sort((a, b) => b.avgHours - a.avgHours)[0]
    : null;

  return {
    summary: {
      totalCandidates: candidates.length,
      activeInPipeline: activeCount,
      offersExtended: offersCount,
      rejectedCount,
      offerConversionPct: candidates.length
        ? Number(((offersCount / candidates.length) * 100).toFixed(1))
        : 0,
      totalEvaluationsSubmitted: scorecardRows.length,
      globalMeanScore,
      globalStdDev,
      recommendedActionForMean: allScores.length ? getSystemRecommendation(globalMeanScore) : null,
      bottleneckStage,
    },
    stageCounts,
    funnel,
    timeInStage,
    interviewerSkew,
    scoreDistribution,
  };
}
