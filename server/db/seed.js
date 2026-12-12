import crypto from 'node:crypto';

const STANDARD_ANCHORS = {
  Coding: {
    1: 'Struggles with basic syntax or problem decomposition; requires heavy guidance to make progress.',
    2: 'Produces partially working code with edge-case bugs; suboptimal complexity or weak testing.',
    3: 'Writes clean, working code covering standard cases; identifies some edge cases with prompting.',
    4: 'Strong algorithmic fluency, clean modular code, proactive edge-case handling, and clear complexity analysis.',
    5: 'Exceptional craft: idiomatic, bug-free, optimal time/space complexity, thorough verification, and effortless refactoring.',
  },
  'System Design': {
    1: 'Unable to identify core components or data flows; misses fundamental scalability or reliability concerns.',
    2: 'Outlines a single-node sketch but struggles with bottlenecks, storage tradeoffs, or failure modes.',
    3: 'Designs a coherent end-to-end architecture with reasonable APIs, data modeling, and basic scaling strategies.',
    4: 'Articulates well-justified tradeoffs (consistency, partitioning, caching, backpressure) and operational observability.',
    5: 'Principal-level mastery: anticipates failure domains, multi-region replication, tail-latency budgets, and cost tradeoffs.',
  },
  Communication: {
    1: 'Unclear explanations, defensive under probing, or unable to collaborate on hints.',
    2: 'Explains ideas inconsistently; occasionally talks past questions or needs repeated clarification.',
    3: 'Communicates thought process clearly, listens well, and incorporates feedback constructively.',
    4: 'Articulate, structured, proactive in aligning on requirements, and receptive to architectural pushback.',
    5: 'Inspires confidence: crisp synthesis of complex tradeoffs, active listening, and elevates the entire discussion.',
  },
};

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

export function seedDatabase(db, { force = false } = {}) {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (existing.count > 0 && !force) {
    return;
  }

  if (force) {
    db.exec(`
      DELETE FROM score_ratings;
      DELETE FROM scorecards;
      DELETE FROM interviews;
      DELETE FROM stage_history;
      DELETE FROM candidates;
      DELETE FROM rubric_criteria;
      DELETE FROM job_opening_members;
      DELETE FROM job_openings;
      DELETE FROM users;
    `);
  }

  const users = [
    {
      id: 'user-recruiter-1',
      name: 'Maya Lin',
      email: 'maya.lin@talentpulse.io',
      role: 'TALENT_RECRUITER',
      title: 'Senior Technical Recruiter',
    },
    {
      id: 'user-hm-1',
      name: 'Marcus Vance',
      email: 'marcus.vance@talentpulse.io',
      role: 'HIRING_MANAGER',
      title: 'VP of Platform Engineering',
    },
    {
      id: 'user-hm-2',
      name: 'Elena Rostova',
      email: 'elena.rostova@talentpulse.io',
      role: 'HIRING_MANAGER',
      title: 'Director of Frontend Architecture',
    },
    {
      id: 'user-int-1',
      name: 'Alex Rivera',
      email: 'alex.rivera@talentpulse.io',
      role: 'TECHNICAL_INTERVIEWER',
      title: 'Staff Software Engineer',
    },
    {
      id: 'user-int-2',
      name: 'Priya Nair',
      email: 'priya.nair@talentpulse.io',
      role: 'TECHNICAL_INTERVIEWER',
      title: 'Principal Systems Architect',
    },
    {
      id: 'user-int-3',
      name: 'Jordan Kim',
      email: 'jordan.kim@talentpulse.io',
      role: 'TECHNICAL_INTERVIEWER',
      title: 'Senior Staff Engineer',
    },
    {
      id: 'user-int-4',
      name: 'Devon Brooks',
      email: 'devon.brooks@talentpulse.io',
      role: 'TECHNICAL_INTERVIEWER',
      title: 'Lead Frontend Engineer',
    },
  ];

  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, role, title) VALUES (?, ?, ?, ?, ?)'
  );
  for (const u of users) {
    insertUser.run(u.id, u.name, u.email, u.role, u.title);
  }

  const openings = [
    { id: 'job-backend', title: 'Senior Backend Engineer', department: 'Platform Infrastructure' },
    { id: 'job-fullstack', title: 'Senior Full-Stack Engineer', department: 'Product Experience' },
    { id: 'job-distributed', title: 'Staff Distributed Systems Engineer', department: 'Core Storage' },
  ];

  const insertJob = db.prepare(
    'INSERT INTO job_openings (id, title, department) VALUES (?, ?, ?)'
  );
  for (const job of openings) {
    insertJob.run(job.id, job.title, job.department);
  }

  const memberships = [
    // Senior Backend Engineer panel + HM + Recruiter
    ['job-backend', 'user-recruiter-1', 'RECRUITER'],
    ['job-backend', 'user-hm-1', 'HIRING_MANAGER'],
    ['job-backend', 'user-int-1', 'INTERVIEWER'],
    ['job-backend', 'user-int-2', 'INTERVIEWER'],
    ['job-backend', 'user-int-3', 'INTERVIEWER'],
    // Senior Full-Stack Engineer panel + HM + Recruiter (Devon only here!)
    ['job-fullstack', 'user-recruiter-1', 'RECRUITER'],
    ['job-fullstack', 'user-hm-2', 'HIRING_MANAGER'],
    ['job-fullstack', 'user-int-1', 'INTERVIEWER'],
    ['job-fullstack', 'user-int-3', 'INTERVIEWER'],
    ['job-fullstack', 'user-int-4', 'INTERVIEWER'],
    // Staff Distributed Systems Engineer panel + HM + Recruiter
    ['job-distributed', 'user-recruiter-1', 'RECRUITER'],
    ['job-distributed', 'user-hm-1', 'HIRING_MANAGER'],
    ['job-distributed', 'user-int-1', 'INTERVIEWER'],
    ['job-distributed', 'user-int-2', 'INTERVIEWER'],
    ['job-distributed', 'user-int-3', 'INTERVIEWER'],
  ];

  const insertMember = db.prepare(
    'INSERT INTO job_opening_members (id, job_opening_id, user_id, member_role) VALUES (?, ?, ?, ?)'
  );
  for (const [jobId, userId, memberRole] of memberships) {
    insertMember.run(crypto.randomUUID(), jobId, userId, memberRole);
  }

  const insertRubric = db.prepare(
    'INSERT INTO rubric_criteria (id, job_opening_id, category, weight, description, anchors_json) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const job of openings) {
    insertRubric.run(
      crypto.randomUUID(),
      job.id,
      'Coding Skills',
      40,
      'Data structures, algorithmic efficiency, code modularity, concurrency safety, and testing discipline.',
      JSON.stringify(STANDARD_ANCHORS.Coding)
    );
    insertRubric.run(
      crypto.randomUUID(),
      job.id,
      'System Design',
      30,
      'Architecture decomposition, scalability tradeoffs, storage modeling, fault tolerance, and observability.',
      JSON.stringify(STANDARD_ANCHORS['System Design'])
    );
    insertRubric.run(
      crypto.randomUUID(),
      job.id,
      'Communication & Collaboration',
      30,
      'Clarity of technical reasoning, receptiveness to hints, requirement alignment, and team partnership.',
      JSON.stringify(STANDARD_ANCHORS.Communication)
    );
  }

  const candidates = [
    {
      id: 'cand-1',
      fullName: 'Aarav Mehta',
      email: 'aarav.mehta@example.com',
      jobOpeningId: 'job-backend',
      stage: 'MANAGER_ROUND',
      stageHoursAgo: 18,
      createdHoursAgo: 210,
      resumeText: `AARAV MEHTA
Senior Backend & Distributed Systems Engineer | San Francisco, CA | aarav.mehta@example.com

SUMMARY
7+ years building high-throughput event streaming pipelines, multi-tenant API gateways, and PostgreSQL/Kafka storage engines handling 180k req/s.

EXPERIENCE
Staff Software Engineer — CloudScale Telemetry (2023 – Present)
• Redesigned ingestion pipeline in Go and Node.js with partitioned Kafka consumers, reducing p99 write latency from 240ms to 38ms.
• Led zero-downtime sharding migration across 14 TB of PostgreSQL time-series data with automated dual-write verification.
• Mentored 8 engineers on concurrency patterns, distributed locking, and SLO-driven incident response.

Senior Backend Engineer — FinLedger Systems (2020 – 2023)
• Built idempotent payment reconciliation service processing $4.2B annual volume with strict double-entry ledger invariants.
• Reduced Redis cluster memory footprint by 41% via key-packing and adaptive TTL policies.

EDUCATION
B.S. Computer Science, UC Berkeley`,
      history: [
        { from: null, to: 'APPLIED', entered: 210, exited: 175 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 175, exited: 112 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 112, exited: 18 },
        { from: 'SYSTEM_DESIGN', to: 'MANAGER_ROUND', entered: 18, exited: null },
      ],
    },
    {
      id: 'cand-2',
      fullName: "Liam O'Connor",
      email: 'liam.oconnor@example.com',
      jobOpeningId: 'job-backend',
      stage: 'SYSTEM_DESIGN',
      stageHoursAgo: 31,
      createdHoursAgo: 168,
      resumeText: `LIAM O'CONNOR
Backend Infrastructure Engineer | Austin, TX | liam.oconnor@example.com

SUMMARY
6 years architecting microservices, rate limiters, and observability backends with strong focus on database internals and reliability.

EXPERIENCE
Senior Software Engineer — Stratos Cloud (2022 – Present)
• Implemented token-bucket distributed rate limiter backed by Redis Lua scripts serving 95k RPM across 6 regions.
• Optimized slow PostgreSQL queries via partial & covering indexes, cutting DB CPU utilization by 52%.

Software Engineer — DataWeave Analytics (2019 – 2022)
• Built ETL job scheduler with exponential backoff, dead-letter queues, and Prometheus metrics.

EDUCATION
M.S. Software Engineering, UT Austin`,
      history: [
        { from: null, to: 'APPLIED', entered: 168, exited: 132 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 132, exited: 31 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 31, exited: null },
      ],
    },
    {
      id: 'cand-3',
      fullName: 'Sofia Alvarez',
      email: 'sofia.alvarez@example.com',
      jobOpeningId: 'job-distributed',
      stage: 'TECH_SCREEN',
      stageHoursAgo: 52,
      createdHoursAgo: 120,
      resumeText: `SOFIA ALVAREZ
Distributed Storage Engineer | Seattle, WA | sofia.alvarez@example.com

SUMMARY
8 years working on Raft consensus engines, LSM-tree storage layers, and geo-replicated metadata services.

EXPERIENCE
Senior Systems Engineer — OrbitDB (2021 – Present)
• Built snapshot streaming & Raft log compaction module reducing follower catch-up time by 68%.
• Authored Jepsen-style fault-injection harness catching 3 subtle split-brain edge cases before GA.

Systems Engineer — Hyperion Compute (2018 – 2021)
• Designed consistent-hashing shard coordinator in Rust and JavaScript control plane.

EDUCATION
B.S. Computer Engineering, University of Washington`,
      history: [
        { from: null, to: 'APPLIED', entered: 120, exited: 52 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 52, exited: null },
      ],
    },
    {
      id: 'cand-4',
      fullName: 'Noah Takahashi',
      email: 'noah.takahashi@example.com',
      jobOpeningId: 'job-backend',
      stage: 'OFFER_EXTENDED',
      stageHoursAgo: 14,
      createdHoursAgo: 310,
      resumeText: `NOAH TAKAHASHI
Principal Backend Engineer | New York, NY | noah.takahashi@example.com

SUMMARY
9 years scaling real-time messaging platforms, transactional outbox pipelines, and cloud-native APIs.

EXPERIENCE
Staff Engineer — PulseGrid (2021 – Present)
• Architected multi-region WebSocket fanout mesh supporting 1.4M concurrent connections with graceful failover.
• Standardized structured RFC reviews and incident postmortem automation across 45 engineers.

EDUCATION
B.S. Computer Science, Carnegie Mellon University`,
      history: [
        { from: null, to: 'APPLIED', entered: 310, exited: 268 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 268, exited: 205 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 205, exited: 110 },
        { from: 'SYSTEM_DESIGN', to: 'MANAGER_ROUND', entered: 110, exited: 14 },
        { from: 'MANAGER_ROUND', to: 'OFFER_EXTENDED', entered: 14, exited: null },
      ],
    },
    {
      id: 'cand-5',
      fullName: 'Hannah Park',
      email: 'hannah.park@example.com',
      jobOpeningId: 'job-fullstack',
      stage: 'SYSTEM_DESIGN',
      stageHoursAgo: 26,
      createdHoursAgo: 144,
      resumeText: `HANNAH PARK
Senior Full-Stack Engineer | Chicago, IL | hannah.park@example.com

SUMMARY
6 years crafting collaborative web applications, design systems, and GraphQL/REST BFF architectures.

EXPERIENCE
Senior Full-Stack Engineer — CanvasFlow (2022 – Present)
• Built real-time collaborative board with optimistic updates, CRDT conflict resolution, and 60fps canvas rendering.
• Cut initial bundle size by 44% and improved Core Web Vitals LCP from 3.4s to 1.1s.

EDUCATION
B.S. Computer Science, University of Illinois Urbana-Champaign`,
      history: [
        { from: null, to: 'APPLIED', entered: 144, exited: 102 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 102, exited: 26 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 26, exited: null },
      ],
    },
    {
      id: 'cand-6',
      fullName: 'Ethan Morales',
      email: 'ethan.morales@example.com',
      jobOpeningId: 'job-backend',
      stage: 'REJECTED',
      stageHoursAgo: 64,
      createdHoursAgo: 240,
      resumeText: `ETHAN MORALES
Backend Developer | Denver, CO | ethan.morales@example.com

SUMMARY
4 years building CRUD REST APIs, background workers, and internal admin dashboards.

EXPERIENCE
Software Engineer — RetailSync (2022 – Present)
• Maintained Express.js order management endpoints and nightly CSV export cron jobs.

EDUCATION
B.S. Information Systems, Colorado State University`,
      history: [
        { from: null, to: 'APPLIED', entered: 240, exited: 196 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 196, exited: 64 },
        { from: 'TECH_SCREEN', to: 'REJECTED', entered: 64, exited: null },
      ],
    },
    {
      id: 'cand-7',
      fullName: 'Zara Chen',
      email: 'zara.chen@example.com',
      jobOpeningId: 'job-fullstack',
      stage: 'APPLIED',
      stageHoursAgo: 9,
      createdHoursAgo: 9,
      resumeText: `ZARA CHEN
Senior Product Engineer | San Jose, CA | zara.chen@example.com

SUMMARY
5+ years delivering end-to-end React & Node.js applications, accessible component libraries, and telemetry dashboards.

EXPERIENCE
Senior Frontend Engineer — MetricHub (2023 – Present)
• Led migration to modular React 19 architecture with streaming data views and role-based access control.

EDUCATION
B.S. Computer Science, UCLA`,
      history: [
        { from: null, to: 'APPLIED', entered: 9, exited: null },
      ],
    },
    {
      id: 'cand-8',
      fullName: 'Victor Okafor',
      email: 'victor.okafor@example.com',
      jobOpeningId: 'job-distributed',
      stage: 'OFFER_EXTENDED',
      stageHoursAgo: 22,
      createdHoursAgo: 280,
      resumeText: `VICTOR OKAFOR
Staff Distributed Systems Engineer | Boston, MA | victor.okafor@example.com

SUMMARY
10 years building fault-tolerant schedulers, replication logs, and high-availability control planes.

EXPERIENCE
Staff Engineer — MeshCore (2020 – Present)
• Designed multi-AZ consensus metadata store supporting 40k cluster nodes with automated leader healing.

EDUCATION
M.S. Distributed Computing, MIT`,
      history: [
        { from: null, to: 'APPLIED', entered: 280, exited: 240 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 240, exited: 170 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 170, exited: 90 },
        { from: 'SYSTEM_DESIGN', to: 'MANAGER_ROUND', entered: 90, exited: 22 },
        { from: 'MANAGER_ROUND', to: 'OFFER_EXTENDED', entered: 22, exited: null },
      ],
    },
    {
      id: 'cand-9',
      fullName: 'Clara Lindqvist',
      email: 'clara.lindqvist@example.com',
      jobOpeningId: 'job-fullstack',
      stage: 'MANAGER_ROUND',
      stageHoursAgo: 40,
      createdHoursAgo: 190,
      resumeText: `CLARA LINDQVIST
Full-Stack Staff Engineer | Seattle, WA | clara.lindqvist@example.com

SUMMARY
7 years leading full-stack delivery for B2B workflow platforms, design systems, and API orchestration.

EXPERIENCE
Lead Full-Stack Engineer — WorkStream (2021 – Present)
• Built drag-and-drop workflow builder and real-time analytics engine serving 120k DAU.

EDUCATION
M.S. Computer Science, KTH Royal Institute`,
      history: [
        { from: null, to: 'APPLIED', entered: 190, exited: 150 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 150, exited: 96 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 96, exited: 40 },
        { from: 'SYSTEM_DESIGN', to: 'MANAGER_ROUND', entered: 40, exited: null },
      ],
    },
    {
      id: 'cand-10',
      fullName: 'Mateo Rossi',
      email: 'mateo.rossi@example.com',
      jobOpeningId: 'job-distributed',
      stage: 'REJECTED',
      stageHoursAgo: 48,
      createdHoursAgo: 215,
      resumeText: `MATEO ROSSI
Software Engineer | Miami, FL | mateo.rossi@example.com

SUMMARY
5 years building backend APIs and container orchestration scripts.

EXPERIENCE
Software Engineer — NimbusApps (2021 – Present)
• Developed REST endpoints and Docker Compose deployment workflows.

EDUCATION
B.S. Computer Science, University of Florida`,
      history: [
        { from: null, to: 'APPLIED', entered: 215, exited: 180 },
        { from: 'APPLIED', to: 'TECH_SCREEN', entered: 180, exited: 120 },
        { from: 'TECH_SCREEN', to: 'SYSTEM_DESIGN', entered: 120, exited: 48 },
        { from: 'SYSTEM_DESIGN', to: 'REJECTED', entered: 48, exited: null },
      ],
    },
  ];

  const insertCandidate = db.prepare(`
    INSERT INTO candidates (id, full_name, email, resume_url, resume_text, job_opening_id, stage, stage_updated_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertHistory = db.prepare(`
    INSERT INTO stage_history (id, candidate_id, from_stage, to_stage, entered_at, exited_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const c of candidates) {
    insertCandidate.run(
      c.id,
      c.fullName,
      c.email,
      `/api/v1/candidates/${c.id}/resume`,
      c.resumeText,
      c.jobOpeningId,
      c.stage,
      hoursAgo(c.stageHoursAgo),
      hoursAgo(c.createdHoursAgo)
    );
    for (const h of c.history) {
      insertHistory.run(
        crypto.randomUUID(),
        c.id,
        h.from,
        h.to,
        hoursAgo(h.entered),
        h.exited === null ? null : hoursAgo(h.exited)
      );
    }
  }

  // Interviews and Scorecards
  // Notice: Priya Nair scores generously (lenient skew), Jordan Kim scores strictly (harsh skew), Alex Rivera & Devon Brooks are calibrated.
  // Also, for cand-2 (Liam O'Connor) and cand-3 (Sofia Alvarez), Alex Rivera has an unsubmitted interview while a peer already submitted -> demonstrates Blind Evaluation Mode!
  const interviews = [
    // cand-1 Aarav Mehta (all submitted except upcoming Manager Round)
    {
      id: 'int-101',
      candidateId: 'cand-1',
      interviewer: 'Alex Rivera',
      interviewerId: 'user-int-1',
      roundName: 'Coding & Concurrency',
      scheduledAt: hoursAgo(120),
      scorecard: {
        overallScore: 4.4,
        recommendation: 'STRONG_HIRE',
        strengths: 'Exceptional grasp of lock-free queues, backpressure, and clean modular decomposition.',
        weaknesses: 'Minor delay initially verifying edge-case timeout handling.',
        notes: 'Excellent grasp of concurrency models. Solid operational knowledge on DB indexing.',
        submittedAt: hoursAgo(116),
        ratings: [
          { category: 'Coding', rating: 5 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },
    {
      id: 'int-102',
      candidateId: 'cand-1',
      interviewer: 'Priya Nair',
      interviewerId: 'user-int-2',
      roundName: 'Distributed System Design',
      scheduledAt: hoursAgo(42),
      scorecard: {
        overallScore: 4.7,
        recommendation: 'STRONG_HIRE',
        strengths: 'Clear multi-region failover topology and pragmatic partitioning key choices.',
        weaknesses: 'Could dive deeper into cold-cache stampede mitigation.',
        notes: 'Strong architectural intuition; proactively walked through SLO failure domains.',
        submittedAt: hoursAgo(38),
        ratings: [
          { category: 'Coding', rating: 4 },
          { category: 'System Design', rating: 5 },
          { category: 'Communication', rating: 5 },
        ],
      },
    },
    {
      id: 'int-103',
      candidateId: 'cand-1',
      interviewer: 'Marcus Vance',
      interviewerId: 'user-hm-1',
      roundName: 'Hiring Manager Round',
      scheduledAt: hoursFromNow(18),
      scorecard: null,
    },

    // cand-2 Liam O'Connor: Priya submitted, Alex Rivera has PENDING interview -> Blind Mode active for Alex!
    {
      id: 'int-201',
      candidateId: 'cand-2',
      interviewer: 'Priya Nair',
      interviewerId: 'user-int-2',
      roundName: 'Technical Screen',
      scheduledAt: hoursAgo(48),
      scorecard: {
        overallScore: 4.3,
        recommendation: 'STRONG_HIRE',
        strengths: 'Very quick problem decomposition and strong PostgreSQL indexing mastery.',
        weaknesses: 'Needs slightly clearer upfront clarifying questions.',
        notes: 'Delivered clean sliding-window rate limiter with thorough unit tests.',
        submittedAt: hoursAgo(44),
        ratings: [
          { category: 'Coding', rating: 4 },
          { category: 'System Design', rating: 5 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },
    {
      id: 'int-202',
      candidateId: 'cand-2',
      interviewer: 'Alex Rivera',
      interviewerId: 'user-int-1',
      roundName: 'System Design Deep-Dive',
      scheduledAt: hoursFromNow(4),
      scorecard: null,
    },

    // cand-3 Sofia Alvarez: Jordan submitted (strict), Alex Rivera pending -> Blind Mode active for Alex!
    {
      id: 'int-301',
      candidateId: 'cand-3',
      interviewer: 'Jordan Kim',
      interviewerId: 'user-int-3',
      roundName: 'Core Algorithms & Storage',
      scheduledAt: hoursAgo(30),
      scorecard: {
        overallScore: 3.1,
        recommendation: 'LEAN_NO_HIRE',
        strengths: 'Deep familiarity with Raft state transitions and compaction heuristics.',
        weaknesses: 'Missed two boundary conditions in concurrent WAL recovery test.',
        notes: 'Strong conceptual knowledge, slightly rushed edge-case verification under time pressure.',
        submittedAt: hoursAgo(27),
        ratings: [
          { category: 'Coding', rating: 3 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 2 },
        ],
      },
    },
    {
      id: 'int-302',
      candidateId: 'cand-3',
      interviewer: 'Alex Rivera',
      interviewerId: 'user-int-1',
      roundName: 'Concurrency & Rust/JS Lab',
      scheduledAt: hoursFromNow(6),
      scorecard: null,
    },

    // cand-4 Noah Takahashi (Offer Extended)
    {
      id: 'int-401',
      candidateId: 'cand-4',
      interviewer: 'Alex Rivera',
      interviewerId: 'user-int-1',
      roundName: 'Coding & Architecture',
      scheduledAt: hoursAgo(180),
      scorecard: {
        overallScore: 4.7,
        recommendation: 'STRONG_HIRE',
        strengths: 'Effortless refactoring, zero bugs, crystal-clear complexity analysis.',
        weaknesses: 'None observed in coding scope.',
        notes: 'Top 5% coding fluency and crisp communication.',
        submittedAt: hoursAgo(176),
        ratings: [
          { category: 'Coding', rating: 5 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 5 },
        ],
      },
    },
    {
      id: 'int-402',
      candidateId: 'cand-4',
      interviewer: 'Jordan Kim',
      interviewerId: 'user-int-3',
      roundName: 'High-Scale System Design',
      scheduledAt: hoursAgo(105),
      scorecard: {
        overallScore: 4.0,
        recommendation: 'LEAN_HIRE',
        strengths: 'Methodical breakdown of WebSocket fanout and backpressure queues.',
        weaknesses: 'Initial estimate on cross-AZ egress cost needed prompting.',
        notes: 'High bar met across design and operational readiness.',
        submittedAt: hoursAgo(100),
        ratings: [
          { category: 'Coding', rating: 4 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },

    // cand-5 Hannah Park (Full-Stack)
    {
      id: 'int-501',
      candidateId: 'cand-5',
      interviewer: 'Devon Brooks',
      interviewerId: 'user-int-4',
      roundName: 'Frontend & Full-Stack Coding',
      scheduledAt: hoursAgo(60),
      scorecard: {
        overallScore: 4.1,
        recommendation: 'LEAN_HIRE',
        strengths: 'Clean state synchronization, thoughtful accessibility & keyboard navigation.',
        weaknesses: 'Server-side caching invalidation strategy was high-level.',
        notes: 'Strong product engineering instincts and fast iteration.',
        submittedAt: hoursAgo(56),
        ratings: [
          { category: 'Coding', rating: 4 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },
    {
      id: 'int-502',
      candidateId: 'cand-5',
      interviewer: 'Jordan Kim',
      interviewerId: 'user-int-3',
      roundName: 'Full-Stack Architecture',
      scheduledAt: hoursFromNow(12),
      scorecard: null,
    },

    // cand-6 Ethan Morales (Rejected)
    {
      id: 'int-601',
      candidateId: 'cand-6',
      interviewer: 'Jordan Kim',
      interviewerId: 'user-int-3',
      roundName: 'Technical Screen',
      scheduledAt: hoursAgo(90),
      scorecard: {
        overallScore: 1.9,
        recommendation: 'STRONG_NO_HIRE',
        strengths: 'Friendly demeanor and willingness to attempt hints.',
        weaknesses: 'Struggled with basic hash-map time complexity and SQL join optimization.',
        notes: 'Not ready for Senior Backend expectations on data structures or concurrency.',
        submittedAt: hoursAgo(86),
        ratings: [
          { category: 'Coding', rating: 2 },
          { category: 'System Design', rating: 1 },
          { category: 'Communication', rating: 3 },
        ],
      },
    },

    // cand-8 Victor Okafor (Offer Extended)
    {
      id: 'int-801',
      candidateId: 'cand-8',
      interviewer: 'Priya Nair',
      interviewerId: 'user-int-2',
      roundName: 'Distributed Systems Design',
      scheduledAt: hoursAgo(120),
      scorecard: {
        overallScore: 5.0,
        recommendation: 'STRONG_HIRE',
        strengths: 'Masterful consensus invariants and crisp failure-domain analysis.',
        weaknesses: 'No notable gaps.',
        notes: 'Unanimous hire signal; elevates bar for Core Storage.',
        submittedAt: hoursAgo(116),
        ratings: [
          { category: 'Coding', rating: 5 },
          { category: 'System Design', rating: 5 },
          { category: 'Communication', rating: 5 },
        ],
      },
    },
    {
      id: 'int-802',
      candidateId: 'cand-8',
      interviewer: 'Alex Rivera',
      interviewerId: 'user-int-1',
      roundName: 'Systems Coding',
      scheduledAt: hoursAgo(92),
      scorecard: {
        overallScore: 4.4,
        recommendation: 'STRONG_HIRE',
        strengths: 'Clean concurrency primitives and deterministic testing.',
        weaknesses: 'Took a few extra minutes on naming abstractions.',
        notes: 'Strong engineering rigor.',
        submittedAt: hoursAgo(88),
        ratings: [
          { category: 'Coding', rating: 5 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },

    // cand-9 Clara Lindqvist (Manager Round)
    {
      id: 'int-901',
      candidateId: 'cand-9',
      interviewer: 'Devon Brooks',
      interviewerId: 'user-int-4',
      roundName: 'UI Architecture & Coding',
      scheduledAt: hoursAgo(110),
      scorecard: {
        overallScore: 4.0,
        recommendation: 'LEAN_HIRE',
        strengths: 'Clean React state architecture and thorough error boundary design.',
        weaknesses: 'Could quantify telemetry overhead earlier.',
        notes: 'Solid senior/staff full-stack delivery.',
        submittedAt: hoursAgo(106),
        ratings: [
          { category: 'Coding', rating: 4 },
          { category: 'System Design', rating: 4 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },
    {
      id: 'int-902',
      candidateId: 'cand-9',
      interviewer: 'Elena Rostova',
      interviewerId: 'user-hm-2',
      roundName: 'Hiring Manager Round',
      scheduledAt: hoursFromNow(24),
      scorecard: null,
    },

    // cand-10 Mateo Rossi (Rejected)
    {
      id: 'int-1001',
      candidateId: 'cand-10',
      interviewer: 'Priya Nair',
      interviewerId: 'user-int-2',
      roundName: 'Technical Screen',
      scheduledAt: hoursAgo(140),
      scorecard: {
        overallScore: 3.4,
        recommendation: 'LEAN_HIRE',
        strengths: 'Good collaboration and Docker knowledge.',
        weaknesses: 'Limited experience with distributed consensus.',
        notes: 'Promising communicator; worth testing in System Design.',
        submittedAt: hoursAgo(136),
        ratings: [
          { category: 'Coding', rating: 3 },
          { category: 'System Design', rating: 3 },
          { category: 'Communication', rating: 4 },
        ],
      },
    },
    {
      id: 'int-1002',
      candidateId: 'cand-10',
      interviewer: 'Jordan Kim',
      interviewerId: 'user-int-3',
      roundName: 'System Design Round',
      scheduledAt: hoursAgo(58),
      scorecard: {
        overallScore: 2.0,
        recommendation: 'STRONG_NO_HIRE',
        strengths: 'Clear basic HTTP API understanding.',
        weaknesses: 'Unable to model replication lag or partition tolerance.',
        notes: 'Does not meet Staff Distributed Systems bar.',
        submittedAt: hoursAgo(54),
        ratings: [
          { category: 'Coding', rating: 2 },
          { category: 'System Design', rating: 2 },
          { category: 'Communication', rating: 2 },
        ],
      },
    },
  ];

  const insertInterview = db.prepare(`
    INSERT INTO interviews (id, candidate_id, interviewer, interviewer_id, round_name, scheduled_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertScorecard = db.prepare(`
    INSERT INTO scorecards (id, interview_id, overall_score, recommendation, notes, strengths, weaknesses, submitted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRating = db.prepare(`
    INSERT INTO score_ratings (id, scorecard_id, category, rating)
    VALUES (?, ?, ?, ?)
  `);

  for (const iv of interviews) {
    insertInterview.run(
      iv.id,
      iv.candidateId,
      iv.interviewer,
      iv.interviewerId,
      iv.roundName,
      iv.scheduledAt
    );

    if (iv.scorecard) {
      const scId = crypto.randomUUID();
      insertScorecard.run(
        scId,
        iv.id,
        iv.scorecard.overallScore,
        iv.scorecard.recommendation,
        iv.scorecard.notes,
        iv.scorecard.strengths,
        iv.scorecard.weaknesses,
        iv.scorecard.submittedAt
      );
      for (const r of iv.scorecard.ratings) {
        insertRating.run(crypto.randomUUID(), scId, r.category, r.rating);
      }
    }
  }
}
