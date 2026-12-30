export type SubjectSlug = 'math' | 'physics' | 'cs' | 'programming' | 'quant';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type QuestionFormat = 'mcq' | 'numerical' | 'true_false' | 'matching';
export type League = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master';
export type NavTab = 'home' | 'learn' | 'compete' | 'progress' | 'profile';
export type AppView = NavTab | 'flashcards' | 'friends';

export interface SubjectMeta {
  slug: SubjectSlug;
  name: string;
  shortName: string;
  description: string;
  topics: string[];
  accent: string;
  icon: string;
}

export interface UserSummary {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  countryCode: string;
  timezone: string;
  theme: 'dark' | 'light';
  dailyGoalXp: number;
  totalXp: number;
  weeklyXp: number;
  league: League;
  currentStreak: number;
  longestStreak: number;
}

export interface MatchPair {
  left: string;
  right: string;
}

export interface QuestionPayload {
  id: string;
  subject: SubjectSlug;
  topic: string;
  difficulty: Difficulty;
  format: QuestionFormat;
  prompt: string;
  options?: { id: string; text: string }[];
  matchLeft?: string[];
  matchRight?: string[];
  xpReward: number;
  hint?: string;
}

export interface VerifiedQuestion extends QuestionPayload {
  correctOptionId?: string;
  correctNumeric?: number;
  numericTolerance?: number;
  correctBoolean?: boolean;
  correctPairs?: Record<string, string>;
  explanation: string;
}

export interface AnswerFeedback {
  questionId: string;
  correct: boolean;
  explanation: string;
  xpAwarded: number;
  correctDisplay: string;
  newTotalXp?: number;
  newStreak?: number;
  newLeague?: League;
  unlockedAchievements?: { code: string; name: string; icon: string }[];
}

export interface SubjectProgressItem {
  subject: SubjectSlug;
  name: string;
  answered: number;
  correct: number;
  accuracy: number;
  xp: number;
  mastery: number;
  weakTopic: string | null;
  currentDifficulty: Difficulty;
}

export interface DailyMissionItem {
  id: string;
  code: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  xpReward: number;
  completed: boolean;
}

export interface ActivityDayPoint {
  date: string;
  dayLabel: string;
  minutes: number;
  questions: number;
  xp: number;
}

export interface DashboardData {
  user: UserSummary;
  todayXp: number;
  totalQuestions: number;
  totalCorrect: number;
  accuracy: number;
  totalStudyMinutes: number;
  globalRank: number | null;
  bestCompeteScore: number;
  bestCompeteAccuracy: number;
  weekStreaks: { label: string; date: string; active: boolean }[];
  studyMatrix: ActivityDayPoint[];
  subjectProgress: SubjectProgressItem[];
  missions: DailyMissionItem[];
  achievements: {
    code: string;
    name: string;
    description: string;
    icon: string;
    unlocked: boolean;
    unlockedAt: string | null;
  }[];
  recentActivity: {
    id: string;
    type: string;
    title: string;
    xpDelta: number;
    createdAt: string;
  }[];
  weakFocus: {
    subject: SubjectSlug;
    topic: string;
    accuracy: number;
    suggestion: string;
  } | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  countryCode: string;
  xp: number;
  league: League;
  streak: number;
  isCurrentUser?: boolean;
}

export interface FlashcardItem {
  id: string;
  subject: SubjectSlug;
  topic: string;
  difficulty: Difficulty;
  front: string;
  back: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string;
  status: 'new' | 'learning' | 'review' | 'known';
}

export interface FriendItem {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  countryCode: string;
  totalXp: number;
  weeklyXp: number;
  league: League;
  currentStreak: number;
  bestCompeteScore: number;
  status: 'accepted' | 'pending_sent' | 'pending_received' | 'none';
  achievementsCount: number;
}

export interface NotificationSlot {
  id: string;
  time: string;
  label: string;
  enabled: boolean;
}

export interface NotificationPrefs {
  enabled: boolean;
  timezone: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  slots: NotificationSlot[];
  categories: {
    learningReminders: boolean;
    dailyChallenges: boolean;
    streakReminders: boolean;
    friendActivity: boolean;
    leaderboardChanges: boolean;
    achievements: boolean;
    competitions: boolean;
    progressSummaries: boolean;
  };
}
