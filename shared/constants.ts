import type { Difficulty, League, NotificationSlot, SubjectMeta, SubjectSlug } from './types.js';

export const SUBJECTS: SubjectMeta[] = [
  {
    slug: 'math',
    name: 'Mathematics',
    shortName: 'Math',
    description: 'Arithmetic, algebra, geometry, calculus, probability & statistics.',
    topics: ['Arithmetic', 'Algebra', 'Geometry', 'Calculus', 'Percentages', 'Ratios', 'Probability', 'Statistics'],
    accent: '#a855f7',
    icon: 'Sigma',
  },
  {
    slug: 'physics',
    name: 'Physics',
    shortName: 'Physics',
    description: 'Mechanics, electricity, optics, thermodynamics & scientific reasoning.',
    topics: ['Mechanics', 'Electricity', 'Optics', 'Thermodynamics', 'Formulas', 'Reasoning'],
    accent: '#3b82f6',
    icon: 'Atom',
  },
  {
    slug: 'cs',
    name: 'Computer Science',
    shortName: 'CS',
    description: 'DSA, operating systems, DBMS, computer networks & fundamentals.',
    topics: ['DSA', 'Operating Systems', 'DBMS', 'Networks', 'Fundamentals'],
    accent: '#8b5cf6',
    icon: 'Cpu',
  },
  {
    slug: 'programming',
    name: 'Programming',
    shortName: 'Code',
    description: 'Python, C, C++, Java logic, tracing & algorithmic problem-solving.',
    topics: ['Python', 'C', 'C++', 'Java', 'Logic', 'Problem Solving'],
    accent: '#10b981',
    icon: 'Code2',
  },
  {
    slug: 'quant',
    name: 'Quantitative Finance',
    shortName: 'Quant',
    description: 'Mental arithmetic, expected value, probability, linear algebra & risk.',
    topics: ['Mental Arithmetic', 'Probability', 'Statistics', 'Linear Algebra', 'Expected Value', 'Risk'],
    accent: '#f59e0b',
    icon: 'TrendingUp',
  },
];

export const SUBJECT_MAP: Record<SubjectSlug, SubjectMeta> = Object.fromEntries(
  SUBJECTS.map((s) => [s.slug, s])
) as Record<SubjectSlug, SubjectMeta>;

export const DIFFICULTY_XP: Record<Difficulty, number> = {
  easy: 10,
  medium: 18,
  hard: 28,
};

export const LEAGUE_THRESHOLDS: { league: League; minXp: number; color: string }[] = [
  { league: 'Master', minXp: 15000, color: '#f472b6' },
  { league: 'Diamond', minXp: 7500, color: '#38bdf8' },
  { league: 'Platinum', minXp: 3500, color: '#c084fc' },
  { league: 'Gold', minXp: 1500, color: '#facc15' },
  { league: 'Silver', minXp: 500, color: '#cbd5e1' },
  { league: 'Bronze', minXp: 0, color: '#d97706' },
];

export function computeLeague(xp: number): League {
  for (const tier of LEAGUE_THRESHOLDS) {
    if (xp >= tier.minXp) return tier.league;
  }
  return 'Bronze';
}

export const DEFAULT_IST_SLOTS: NotificationSlot[] = [
  { id: 'slot_0800', time: '08:00', label: 'Daily learning reminder', enabled: true },
  { id: 'slot_1100', time: '11:00', label: 'Quick brain challenge', enabled: true },
  { id: 'slot_1400', time: '14:00', label: 'Practice reminder', enabled: true },
  { id: 'slot_1800', time: '18:00', label: 'Daily challenge or competition', enabled: true },
  { id: 'slot_2100', time: '21:00', label: 'Streak and daily progress reminder', enabled: true },
];

export const ACHIEVEMENTS_SEED = [
  { code: 'first_answer', name: 'First Spark', description: 'Answer your first verified question.', icon: 'Zap', xpReq: 0, category: 'learning' },
  { code: 'streak_3', name: '3-Day Flame', description: 'Maintain a 3-day learning streak.', icon: 'Flame', xpReq: 0, category: 'streak' },
  { code: 'streak_7', name: 'Week Warrior', description: 'Reach a 7-day daily streak.', icon: 'CalendarCheck', xpReq: 0, category: 'streak' },
  { code: 'streak_30', name: 'Iron Habit', description: 'Hold a 30-day unbroken streak.', icon: 'ShieldCheck', xpReq: 0, category: 'streak' },
  { code: 'xp_500', name: 'Silver Mind', description: 'Earn 500 total XP.', icon: 'Award', xpReq: 500, category: 'xp' },
  { code: 'xp_1500', name: 'Gold Tactician', description: 'Earn 1,500 total XP.', icon: 'Trophy', xpReq: 1500, category: 'xp' },
  { code: 'xp_5000', name: 'Sharp Thinker', description: 'Earn 5,000 total XP.', icon: 'Crown', xpReq: 5000, category: 'xp' },
  { code: 'speed_10', name: 'Lightning Run', description: 'Score 10+ correct in a 60s challenge.', icon: 'Timer', xpReq: 0, category: 'compete' },
  { code: 'perfect_session', name: 'Zero Errors', description: 'Finish a learning session with 100% accuracy.', icon: 'Target', xpReq: 0, category: 'accuracy' },
  { code: 'flash_10', name: 'Memory Builder', description: 'Review 10 flashcards with spaced repetition.', icon: 'Layers', xpReq: 0, category: 'flashcards' },
  { code: 'first_friend', name: 'Study Ally', description: 'Connect with your first friend.', icon: 'Users', xpReq: 0, category: 'social' },
];

export const DAILY_MISSIONS_SEED = [
  { code: 'daily_xp_50', title: 'Earn 50 XP today', description: 'Complete questions, challenges, or flashcards.', target: 50, xpReward: 20 },
  { code: 'daily_q_10', title: 'Solve 10 questions', description: 'Across any subject or difficulty.', target: 10, xpReward: 25 },
  { code: 'daily_compete_1', title: 'Finish a 60s Blitz', description: 'Complete one competitive speed challenge.', target: 1, xpReward: 30 },
  { code: 'daily_flash_5', title: 'Revise 5 flashcards', description: 'Keep spaced repetition on schedule.', target: 5, xpReward: 15 },
];
