import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, Flame, Layers, Target, Timer, Users, Zap } from 'lucide-react';
import type { AppView, DashboardData, SubjectSlug } from '@shared/types';
import { SUBJECTS } from '@shared/constants';
import { StreakBadge, SubjectIcon, XpDiamond } from '@/components/BrandPrimitives';

export function HomePage({
  data,
  isCloudSynced,
  onNavigate,
  onStartSubject,
}: {
  data: DashboardData;
  isCloudSynced: boolean;
  onNavigate: (v: AppView) => void;
  onStartSubject: (slug: SubjectSlug) => void;
}) {
  const goalPct = Math.min(100, Math.round((data.todayXp / Math.max(1, data.user.dailyGoalXp)) * 100));

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-6"
    >
      {/* Hero greeting */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-purple-300/80 font-medium mb-1">
            {data.user.league} League · {isCloudSynced ? 'Synced' : 'Local Practice'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {data.user.displayName === 'Guest Learner' ? 'Train your mind daily.' : `Welcome back, ${data.user.displayName.split(' ')[0]}`}
          </h1>
          <p className="n-muted text-sm mt-1">
            Build calculation speed and technical intuition across 5 core disciplines.
          </p>
        </div>
        <button
          onClick={() => onNavigate('compete')}
          className="n-btn-primary px-5 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          <Timer className="w-4 h-4" />
          <span>Start 60s Blitz</span>
        </button>
      </div>

      {/* Top stats row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Daily Streak Card */}
        <div className="n-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold">Daily Streaks</span>
            <span className="flex items-center gap-1 text-purple-300 text-xs font-semibold">
              <Flame className="w-3.5 h-3.5" /> {data.user.currentStreak} day{data.user.currentStreak === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            {data.weekStreaks.map((d) => (
              <div key={d.date} className="flex flex-col items-center gap-1.5">
                <span className="text-[11px] n-muted font-medium">{d.label}</span>
                <StreakBadge active={d.active} size={32} />
              </div>
            ))}
          </div>
        </div>

        {/* Daily Goal Card */}
        <div className="n-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold flex items-center gap-2">
              <Target className="w-4 h-4 text-purple-400" /> Daily Goal
            </span>
            <span className="text-xs font-mono text-purple-300">{data.todayXp}/{data.user.dailyGoalXp} XP</span>
          </div>
          <div className="w-full h-3 rounded-full bg-white/[0.07] overflow-hidden my-2">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${goalPct}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="h-full rounded-full bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-400 shadow-glow-sm"
            />
          </div>
          <p className="text-xs n-muted">
            {goalPct >= 100
              ? 'Daily target complete. Push for a personal best!'
              : `${data.user.dailyGoalXp - data.todayXp} XP remaining to keep momentum.`}
          </p>
        </div>

        {/* Total XP & Accuracy */}
        <div className="n-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Total XP</span>
            <XpDiamond className="w-5 h-5" />
          </div>
          <div className="font-display text-3xl font-bold tracking-tight my-1">
            {data.user.totalXp.toLocaleString()}
          </div>
          <div className="flex items-center gap-4 text-xs n-muted">
            <span>Accuracy: <strong className="text-white">{data.accuracy}%</strong></span>
            <span>Solved: <strong className="text-white">{data.totalQuestions}</strong></span>
          </div>
        </div>
      </div>

      {/* Quick Action Cards (Flashcards & Friends on mobile/desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <button
          onClick={() => onNavigate('flashcards')}
          className="n-card n-card-interactive p-4 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5 text-purple-300" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">Flashcards</div>
            <div className="text-xs n-muted truncate">Spaced repetition</div>
          </div>
        </button>

        <button
          onClick={() => onNavigate('friends')}
          className="n-card n-card-interactive p-4 flex items-center gap-3 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/25 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-purple-300" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">Friends</div>
            <div className="text-xs n-muted truncate">Compare XP &amp; feed</div>
          </div>
        </button>
      </div>

      {/* Subjects grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg font-semibold">Subjects</h2>
          <button onClick={() => onNavigate('learn')} className="text-xs text-purple-300 hover:text-purple-200 flex items-center gap-1">
            All tracks <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {SUBJECTS.map((s) => {
            const prog = data.subjectProgress.find((p) => p.subject === s.slug);
            return (
              <button
                key={s.slug}
                onClick={() => onStartSubject(s.slug)}
                className="n-card n-card-interactive p-5 text-left flex flex-col justify-between gap-4 group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0"
                    style={{ backgroundColor: `${s.accent}1f`, borderColor: `${s.accent}44`, color: s.accent }}
                  >
                    <SubjectIcon slug={s.slug} className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-mono n-muted px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06]">
                    {prog?.accuracy ?? 0}% acc
                  </span>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-base group-hover:text-purple-200 transition-colors">
                    {s.name}
                  </h3>
                  <p className="text-xs n-muted mt-1 line-clamp-2">{s.description}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${prog?.mastery ?? 0}%`, backgroundColor: s.accent }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] n-muted">
                    <span>{prog?.answered ?? 0} solved</span>
                    <span>{prog?.mastery ?? 0}% mastery</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom split: Daily Missions & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="n-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base flex items-center gap-2">
              <Zap className="w-4 h-4 text-purple-400" /> Daily Missions
            </h2>
            <span className="text-xs n-muted">
              {data.missions.filter((m) => m.completed).length}/{data.missions.length} done
            </span>
          </div>
          <div className="space-y-2.5">
            {data.missions.map((m) => (
              <div
                key={m.code}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.025] border border-purple-500/10"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${m.completed ? 'text-purple-400' : 'text-white/20'}`} />
                    <span className="text-sm font-medium truncate">{m.title}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/[0.06] mt-2 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-purple-500 transition-all"
                      style={{ width: `${Math.min(100, Math.round((m.progress / m.target) * 100))}%` }}
                    />
                  </div>
                </div>
                <span className="text-xs font-mono text-amber-300 shrink-0">+{m.xpReward} XP</span>
              </div>
            ))}
          </div>
        </div>

        <div className="n-card p-5 space-y-3">
          <h2 className="font-display font-semibold text-base">Recent Activity</h2>
          {data.recentActivity.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm n-muted">No sessions completed yet.</p>
              <button
                onClick={() => onNavigate('learn')}
                className="mt-3 n-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Solve your first question
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {data.recentActivity.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 border-b border-purple-500/10 last:border-0"
                >
                  <span className="text-sm truncate">{item.title}</span>
                  <span className="text-xs font-mono text-purple-300 shrink-0">
                    {item.xpDelta > 0 ? `+${item.xpDelta} XP` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
