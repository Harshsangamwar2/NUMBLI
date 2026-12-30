import type { DashboardData, Difficulty, SubjectSlug } from '@shared/types';
import { ACHIEVEMENTS_SEED, DAILY_MISSIONS_SEED, SUBJECTS, computeLeague } from '@shared/constants';
import { updateSm2, type Sm2State } from '@shared/sm2';

const LOCAL_KEY = 'numbli_local_progress_v1';

interface LocalStore {
  totalXp: number;
  todayDate: string;
  todayXp: number;
  todayQuestions: number;
  todayCompete: number;
  todayFlash: number;
  totalQuestions: number;
  totalCorrect: number;
  totalStudySeconds: number;
  bestCompeteScore: number;
  bestCompeteAccuracy: number;
  streak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  dailyGoalXp: number;
  subjectStats: Record<string, { answered: number; correct: number; xp: number }>;
  topicStats: Record<string, { subject: SubjectSlug; topic: string; answered: number; correct: number }>;
  dayHistory: Record<string, { questions: number; xp: number; minutes: number }>;
  flashcards: Record<string, Sm2State & { status: 'new' | 'learning' | 'review' | 'known'; dueAt: string }>;
  recentActivity: { id: string; type: string; title: string; xpDelta: number; createdAt: string }[];
  unlockedCodes: Record<string, string>;
}

function todayStr(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400 * 1000);
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function defaultStore(): LocalStore {
  return {
    totalXp: 0,
    todayDate: todayStr(),
    todayXp: 0,
    todayQuestions: 0,
    todayCompete: 0,
    todayFlash: 0,
    totalQuestions: 0,
    totalCorrect: 0,
    totalStudySeconds: 0,
    bestCompeteScore: 0,
    bestCompeteAccuracy: 0,
    streak: 0,
    longestStreak: 0,
    lastActiveDate: null,
    dailyGoalXp: 50,
    subjectStats: {},
    topicStats: {},
    dayHistory: {},
    flashcards: {},
    recentActivity: [],
    unlockedCodes: {},
  };
}

export function loadLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const parsed = raw ? (JSON.parse(raw) as LocalStore) : defaultStore();
    const today = todayStr();
    if (parsed.todayDate !== today) {
      parsed.todayDate = today;
      parsed.todayXp = 0;
      parsed.todayQuestions = 0;
      parsed.todayCompete = 0;
      parsed.todayFlash = 0;
    }
    return { ...defaultStore(), ...parsed };
  } catch {
    return defaultStore();
  }
}

function saveLocalStore(store: LocalStore) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(store));
  } catch {
    // ignore
  }
}

export function recordLocalAnswer(params: {
  subject: SubjectSlug;
  topic: string;
  correct: boolean;
  xp: number;
  responseTimeMs: number;
}) {
  const st = loadLocalStore();
  const today = todayStr();
  const yesterday = todayStr(-1);
  st.totalXp += params.xp;
  st.todayXp += params.xp;
  st.todayQuestions += 1;
  st.totalQuestions += 1;
  if (params.correct) st.totalCorrect += 1;
  st.totalStudySeconds += Math.max(2, Math.round(params.responseTimeMs / 1000));

  if (st.lastActiveDate !== today) {
    st.streak = st.lastActiveDate === yesterday ? st.streak + 1 : 1;
    st.longestStreak = Math.max(st.longestStreak, st.streak);
    st.lastActiveDate = today;
  }

  const ss = st.subjectStats[params.subject] || { answered: 0, correct: 0, xp: 0 };
  ss.answered += 1;
  if (params.correct) ss.correct += 1;
  ss.xp += params.xp;
  st.subjectStats[params.subject] = ss;

  const tk = `${params.subject}:${params.topic}`;
  const ts = st.topicStats[tk] || { subject: params.subject, topic: params.topic, answered: 0, correct: 0 };
  ts.answered += 1;
  if (params.correct) ts.correct += 1;
  st.topicStats[tk] = ts;

  const dh = st.dayHistory[today] || { questions: 0, xp: 0, minutes: 0 };
  dh.questions += 1;
  dh.xp += params.xp;
  dh.minutes = Math.max(dh.minutes + 1, Math.round(st.totalStudySeconds / 60));
  st.dayHistory[today] = dh;

  if (st.totalQuestions >= 1 && !st.unlockedCodes.first_answer) st.unlockedCodes.first_answer = new Date().toISOString();
  if (st.totalXp >= 500 && !st.unlockedCodes.xp_500) st.unlockedCodes.xp_500 = new Date().toISOString();
  if (st.totalXp >= 1500 && !st.unlockedCodes.xp_1500) st.unlockedCodes.xp_1500 = new Date().toISOString();
  if (st.streak >= 3 && !st.unlockedCodes.streak_3) st.unlockedCodes.streak_3 = new Date().toISOString();

  st.recentActivity = [
    {
      id: `${Date.now()}`,
      type: 'answer',
      title: `${params.correct ? 'Solved' : 'Practiced'} ${params.topic} (${params.subject.toUpperCase()})`,
      xpDelta: params.xp,
      createdAt: new Date().toISOString(),
    },
    ...st.recentActivity,
  ].slice(0, 12);

  saveLocalStore(st);
  return st;
}

export function recordLocalCompete(score: number, accuracy: number, xp: number, attempted: number, correct: number) {
  const st = loadLocalStore();
  st.totalXp += xp;
  st.todayXp += xp;
  st.todayCompete += 1;
  st.totalQuestions += attempted;
  st.totalCorrect += correct;
  if (score > st.bestCompeteScore) {
    st.bestCompeteScore = score;
    st.bestCompeteAccuracy = accuracy;
  }
  if (correct >= 10 && !st.unlockedCodes.speed_10) st.unlockedCodes.speed_10 = new Date().toISOString();
  st.recentActivity = [
    {
      id: `${Date.now()}`,
      type: 'compete',
      title: `Scored ${score} (${correct}/${attempted}) in 60s Blitz`,
      xpDelta: xp,
      createdAt: new Date().toISOString(),
    },
    ...st.recentActivity,
  ].slice(0, 12);
  saveLocalStore(st);
}

export function recordLocalFlashcard(cardId: string, quality: 1 | 3 | 4 | 5) {
  const st = loadLocalStore();
  const prev = st.flashcards[cardId] || { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 };
  const next = updateSm2(prev, quality);
  st.flashcards[cardId] = {
    easeFactor: next.easeFactor,
    intervalDays: next.intervalDays,
    repetitions: next.repetitions,
    lapses: next.lapses,
    status: next.status,
    dueAt: next.dueAt.toISOString(),
  };
  const xp = quality >= 4 ? 5 : 2;
  st.totalXp += xp;
  st.todayXp += xp;
  st.todayFlash += 1;
  if (Object.keys(st.flashcards).length >= 10 && !st.unlockedCodes.flash_10) st.unlockedCodes.flash_10 = new Date().toISOString();
  saveLocalStore(st);
  return { next, xp };
}

export function setLocalGoal(goalXp: number) {
  const st = loadLocalStore();
  st.dailyGoalXp = Math.max(10, Math.min(1000, goalXp));
  saveLocalStore(st);
}

export function buildLocalDashboard(): DashboardData {
  const st = loadLocalStore();
  const weekLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekStreaks = [];
  const studyMatrix = [];
  for (let i = 6; i >= 0; i--) {
    const iso = todayStr(-i);
    const d = new Date(Date.now() - i * 86400 * 1000);
    const dh = st.dayHistory[iso];
    weekStreaks.push({ label: weekLabels[d.getDay()][0], date: iso, active: Boolean(dh && dh.questions > 0) });
    studyMatrix.push({
      date: iso,
      dayLabel: weekLabels[d.getDay()],
      minutes: dh?.minutes ?? 0,
      questions: dh?.questions ?? 0,
      xp: dh?.xp ?? 0,
    });
  }

  const weakEntry = Object.values(st.topicStats)
    .filter((t) => t.answered >= 2)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered)[0];

  return {
    user: {
      id: 'local',
      email: '',
      username: 'guest',
      displayName: 'Guest Learner',
      avatarUrl: null,
      countryCode: 'IN',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      theme: document.documentElement.classList.contains('light') ? 'light' : 'dark',
      dailyGoalXp: st.dailyGoalXp,
      totalXp: st.totalXp,
      weeklyXp: st.totalXp,
      league: computeLeague(st.totalXp),
      currentStreak: st.streak,
      longestStreak: st.longestStreak,
    },
    todayXp: st.todayXp,
    totalQuestions: st.totalQuestions,
    totalCorrect: st.totalCorrect,
    accuracy: st.totalQuestions > 0 ? Math.round((st.totalCorrect / st.totalQuestions) * 100) : 0,
    totalStudyMinutes: Math.round(st.totalStudySeconds / 60),
    globalRank: null,
    bestCompeteScore: st.bestCompeteScore,
    bestCompeteAccuracy: st.bestCompeteAccuracy,
    weekStreaks,
    studyMatrix,
    subjectProgress: SUBJECTS.map((s) => {
      const ss = st.subjectStats[s.slug] || { answered: 0, correct: 0, xp: 0 };
      const acc = ss.answered > 0 ? Math.round((ss.correct / ss.answered) * 100) : 0;
      return {
        subject: s.slug,
        name: s.name,
        answered: ss.answered,
        correct: ss.correct,
        accuracy: acc,
        xp: ss.xp,
        mastery: Math.min(100, Math.round((Math.min(ss.answered, 50) / 50) * 60 + (acc / 100) * 40)),
        weakTopic: weakEntry && weakEntry.subject === s.slug ? weakEntry.topic : null,
        currentDifficulty: (acc >= 82 && ss.answered >= 15 ? 'hard' : acc >= 60 && ss.answered >= 8 ? 'medium' : 'easy') as Difficulty,
      };
    }),
    missions: DAILY_MISSIONS_SEED.map((m) => {
      const prog = m.code === 'daily_xp_50' ? st.todayXp : m.code === 'daily_q_10' ? st.todayQuestions : m.code === 'daily_compete_1' ? st.todayCompete : st.todayFlash;
      return {
        id: m.code,
        code: m.code,
        title: m.title,
        description: m.description,
        target: m.target,
        progress: Math.min(m.target, prog),
        xpReward: m.xpReward,
        completed: prog >= m.target,
      };
    }),
    achievements: ACHIEVEMENTS_SEED.map((a) => ({
      code: a.code,
      name: a.name,
      description: a.description,
      icon: a.icon,
      unlocked: Boolean(st.unlockedCodes[a.code]),
      unlockedAt: st.unlockedCodes[a.code] ?? null,
    })),
    recentActivity: st.recentActivity,
    weakFocus: weakEntry
      ? {
          subject: weakEntry.subject,
          topic: weakEntry.topic,
          accuracy: Math.round((weakEntry.correct / weakEntry.answered) * 100),
          suggestion: `Your accuracy in ${weakEntry.topic} is ${Math.round((weakEntry.correct / weakEntry.answered) * 100)}%. Run a focused review set to sharpen it.`,
        }
      : null,
  };
}
