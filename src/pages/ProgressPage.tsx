import React from 'react';
import { motion } from 'framer-motion';
import { Award, BarChart3, Clock, Target, TrendingDown, Trophy } from 'lucide-react';
import type { DashboardData, SubjectSlug } from '@shared/types';
import { SUBJECT_MAP } from '@shared/constants';
import { StreakBadge, StudyDotMatrix, SubjectIcon } from '@/components/BrandPrimitives';

export function ProgressPage({
  data,
  onPracticeSubject,
}: {
  data: DashboardData;
  onPracticeSubject: (slug: SubjectSlug) => void;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Your Progress</h1>
        <p className="n-muted text-sm mt-0.5">Streaks, accuracy, study patterns, and weak-topic focus.</p>
      </div>

      {/* Daily Streaks card (mirrors reference middle screen) */}
      <div className="n-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-semibold text-base">Daily Streaks</h2>
          <span className="text-xs font-mono text-purple-300">
            Best: {data.user.longestStreak} days
          </span>
        </div>
        <div className="grid grid-cols-7 gap-2 text-center">
          {data.weekStreaks.map((day) => (
            <div key={day.date} className="flex flex-col items-center gap-2">
              <span className="text-xs font-medium n-muted">{day.label}</span>
              <StreakBadge active={day.active} size={38} />
            </div>
          ))}
        </div>
      </div>

      {/* Stats-driven Focus Note (NO AI assistant — strictly DB accuracy stats) */}
      <div className="n-card p-4 sm:p-5 flex items-start gap-3.5 border-purple-500/25">
        <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center shrink-0">
          <TrendingDown className="w-5 h-5 text-purple-300" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold">Focus Recommendation</div>
          <p className="text-xs sm:text-sm n-muted mt-0.5">
            {data.weakFocus
              ? data.weakFocus.suggestion
              : 'Complete a few questions across subjects to unlock automatic weakness detection.'}
          </p>
        </div>
        {data.weakFocus && (
          <button
            onClick={() => onPracticeSubject(data.weakFocus!.subject)}
            className="n-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0"
          >
            Practice
          </button>
        )}
      </div>

      {/* Dotted Vertical Bar Chart (mirrors "Highest Study hour" in reference) */}
      <div className="n-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-base flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-purple-400" /> Daily Activity
          </h2>
          <span className="text-xs n-muted">Last 7 days</span>
        </div>
        <StudyDotMatrix data={data.studyMatrix} />
      </div>

      {/* Key metrics strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="n-card p-4">
          <Target className="w-4 h-4 text-purple-300 mb-2" />
          <div className="font-display text-2xl font-bold">{data.accuracy}%</div>
          <div className="text-xs n-muted">Accuracy</div>
        </div>
        <div className="n-card p-4">
          <Clock className="w-4 h-4 text-purple-300 mb-2" />
          <div className="font-display text-2xl font-bold">{data.totalStudyMinutes}m</div>
          <div className="text-xs n-muted">Study time</div>
        </div>
        <div className="n-card p-4">
          <Trophy className="w-4 h-4 text-amber-300 mb-2" />
          <div className="font-display text-2xl font-bold">{data.bestCompeteScore}</div>
          <div className="text-xs n-muted">Best 60s score</div>
        </div>
        <div className="n-card p-4">
          <Award className="w-4 h-4 text-purple-300 mb-2" />
          <div className="font-display text-2xl font-bold">
            {data.achievements.filter((a) => a.unlocked).length}/{data.achievements.length}
          </div>
          <div className="text-xs n-muted">Badges</div>
        </div>
      </div>

      {/* Subject-wise progress */}
      <div className="space-y-3">
        <h2 className="font-display font-semibold text-lg">Subject Progress</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.subjectProgress.map((sp) => {
            const meta = SUBJECT_MAP[sp.subject];
            return (
              <div key={sp.subject} className="n-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center border"
                      style={{ backgroundColor: `${meta.accent}1f`, borderColor: `${meta.accent}44`, color: meta.accent }}
                    >
                      <SubjectIcon slug={sp.subject} className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm">{sp.name}</div>
                      <div className="text-[11px] n-muted capitalize">
                        Level: {sp.currentDifficulty} · {sp.answered} solved
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-purple-300">{sp.mastery}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-500" style={{ width: `${sp.mastery}%`, backgroundColor: meta.accent }} />
                </div>
                {sp.weakTopic && (
                  <div className="text-[11px] n-muted">Weakest topic: <span className="text-purple-200">{sp.weakTopic}</span></div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Achievements */}
      <div className="n-card p-5 space-y-3">
        <h2 className="font-display font-semibold text-base">Achievements</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {data.achievements.map((a) => (
            <div
              key={a.code}
              className={`p-3.5 rounded-2xl border transition-all ${
                a.unlocked
                  ? 'bg-purple-600/15 border-purple-400/35'
                  : 'bg-white/[0.02] border-white/[0.06] opacity-55'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <Award className={`w-4 h-4 ${a.unlocked ? 'text-purple-300' : 'text-white/30'}`} />
                <span className="text-[10px] font-mono uppercase">{a.unlocked ? 'Unlocked' : 'Locked'}</span>
              </div>
              <div className="text-sm font-semibold">{a.name}</div>
              <div className="text-[11px] n-muted mt-0.5">{a.description}</div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
