export const PIPELINE_STAGES = [
  'APPLIED',
  'TECH_SCREEN',
  'SYSTEM_DESIGN',
  'MANAGER_ROUND',
  'OFFER_EXTENDED',
  'REJECTED',
];

export const STAGE_LABELS = {
  APPLIED: 'Applied',
  TECH_SCREEN: 'Tech Screen',
  SYSTEM_DESIGN: 'System Design',
  MANAGER_ROUND: 'Manager Round',
  OFFER_EXTENDED: 'Offer Extended',
  REJECTED: 'Rejected',
};

export const RECOMMENDATIONS = [
  'STRONG_HIRE',
  'LEAN_HIRE',
  'LEAN_NO_HIRE',
  'STRONG_NO_HIRE',
];

export const RECOMMENDATION_LABELS = {
  STRONG_HIRE: 'Strong Hire',
  LEAN_HIRE: 'Lean Hire',
  LEAN_NO_HIRE: 'Lean No Hire',
  STRONG_NO_HIRE: 'Strong No Hire',
};

const CATEGORY_ALIASES = {
  coding: 'Coding',
  'coding skills': 'Coding',
  'system design': 'System Design',
  communication: 'Communication',
  'communication & collaboration': 'Communication',
};

/**
 * Normalize a rubric category name so "Coding Skills" and "Coding" match reliably.
 */
export function normalizeCategory(category) {
  const key = String(category || '').trim().toLowerCase();
  return CATEGORY_ALIASES[key] || String(category || '').trim();
}

/**
 * Compute weighted composite score S = sum(r_i * w_i) / sum(w_i).
 * Matches ratings against rubric criteria by normalized category name.
 */
export function calculateWeightedScore(ratings, rubricCriteria) {
  if (!Array.isArray(ratings) || ratings.length === 0) {
    throw new Error('At least one rating is required.');
  }

  const weightByCategory = new Map();
  for (const criterion of rubricCriteria || []) {
    weightByCategory.set(normalizeCategory(criterion.category), Number(criterion.weight));
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (const item of ratings) {
    const ratingVal = Number(item.rating);
    if (!Number.isFinite(ratingVal) || ratingVal < 1 || ratingVal > 5) {
      throw new Error(`Invalid rating for "${item.category}": must be between 1 and 5.`);
    }

    const normalized = normalizeCategory(item.category);
    const weight = weightByCategory.has(normalized)
      ? weightByCategory.get(normalized)
      : Number(item.weight ?? 1);

    if (!Number.isFinite(weight) || weight <= 0) {
      throw new Error(`Invalid weight for category "${item.category}".`);
    }

    weightedSum += ratingVal * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) {
    throw new Error('Total rubric weight must be greater than zero.');
  }

  return Number((weightedSum / totalWeight).toFixed(2));
}

/**
 * Map a composite score S to the standardized system recommendation trigger:
 * - S >= 4.2 -> STRONG_HIRE
 * - 3.2 <= S < 4.2 -> LEAN_HIRE
 * - 2.2 <= S < 3.2 -> LEAN_NO_HIRE
 * - S < 2.2 -> STRONG_NO_HIRE
 */
export function getSystemRecommendation(score) {
  const value = Number(score);
  if (value >= 4.2) return 'STRONG_HIRE';
  if (value >= 3.2) return 'LEAN_HIRE';
  if (value >= 2.2) return 'LEAN_NO_HIRE';
  return 'STRONG_NO_HIRE';
}
