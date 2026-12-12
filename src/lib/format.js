export const PIPELINE_STAGES = [
  { key: 'APPLIED', label: 'Applied', color: '#64748b' },
  { key: 'TECH_SCREEN', label: 'Tech Screen', color: '#0284c7' },
  { key: 'SYSTEM_DESIGN', label: 'System Design', color: '#7c3aed' },
  { key: 'MANAGER_ROUND', label: 'Manager Round', color: '#d97706' },
  { key: 'OFFER_EXTENDED', label: 'Offer Extended', color: '#059669' },
  { key: 'REJECTED', label: 'Rejected', color: '#dc2626' },
];

export const STAGE_LABEL_MAP = Object.fromEntries(
  PIPELINE_STAGES.map((s) => [s.key, s.label])
);

export const RECOMMENDATIONS = [
  {
    key: 'STRONG_HIRE',
    label: 'Strong Hire',
    range: 'S ≥ 4.2',
    badgeClass: 'badge-strong-hire',
    description: 'Clear bar-raiser signal; strong advocate to hire.',
  },
  {
    key: 'LEAN_HIRE',
    label: 'Lean Hire',
    range: '3.2 ≤ S < 4.2',
    badgeClass: 'badge-lean-hire',
    description: 'Meets expectations with minor growth areas.',
  },
  {
    key: 'LEAN_NO_HIRE',
    label: 'Lean No Hire',
    range: '2.2 ≤ S < 3.2',
    badgeClass: 'badge-lean-no-hire',
    description: 'Notable gaps relative to role expectations.',
  },
  {
    key: 'STRONG_NO_HIRE',
    label: 'Strong No Hire',
    range: 'S < 2.2',
    badgeClass: 'badge-strong-no-hire',
    description: 'Clear mismatch on core rubric competencies.',
  },
];

export const RECOMMENDATION_MAP = Object.fromEntries(
  RECOMMENDATIONS.map((r) => [r.key, r])
);

export function formatRecommendation(key) {
  return RECOMMENDATION_MAP[key]?.label || key;
}

export function getRecommendationBadgeClass(key) {
  return RECOMMENDATION_MAP[key]?.badgeClass || 'badge-neutral';
}

export function formatDurationSince(isoDate, nowMs = Date.now()) {
  if (!isoDate) return '—';
  const diffMs = Math.max(0, nowMs - new Date(isoDate).getTime());
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatRoleLabel(role) {
  switch (role) {
    case 'TALENT_RECRUITER':
      return 'Recruiter';
    case 'HIRING_MANAGER':
      return 'Hiring Manager';
    case 'TECHNICAL_INTERVIEWER':
      return 'Interviewer';
    default:
      return role;
  }
}

export function computeSystemRecommendation(score) {
  const s = Number(score);
  if (s >= 4.2) return 'STRONG_HIRE';
  if (s >= 3.2) return 'LEAN_HIRE';
  if (s >= 2.2) return 'LEAN_NO_HIRE';
  return 'STRONG_NO_HIRE';
}
