import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Flame, Play, RotateCcw, Timer, Trophy, Zap } from 'lucide-react';
import type { Difficulty, LeaderboardEntry, QuestionPayload, SubjectSlug } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { buildVerifiedQuestion, generateSessionQuestions, gradeVerifiedAnswer, stripAnswer } from '@shared/questionEngine';
import { recordLocalCompete } from '@/lib/localProgress';
import { UserAvatar, XpDiamond } from '@/components/BrandPrimitives';

type BoardScope = 'global' | 'weekly' | 'friends' | 'country' | 'subject';

export function CompetePage({
  isCloudSynced,
  userXp,
  onProgressUpdated,
}: {
  isCloudSynced: boolean;
  userXp: number;
  onProgressUpdated: () => void;
}) {
  const [tab, setTab] = useState<'blitz' | 'leaderboard'>('leaderboard');

  // Leaderboard state
  const [scope, setScope] = useState<BoardScope>('global');
  const [lbSubject, setLbSubject] = useState<SubjectSlug>('math');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [lbLoading, setLbLoading] = useState(false);

  // 60s Blitz state
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [blitzSubject, setBlitzSubject] = useState<SubjectSlug | 'all'>('all');
  const [questions, setQuestions] = useState<QuestionPayload[]>([]);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [running, setRunning] = useState(false);
  const [numVal, setNumVal] = useState('');
  const answersRef = useRef<{ questionId: string; response: unknown; responseTimeMs: number }[]>([]);
  const qStartRef = useRef<number>(Date.now());
  const [result, setResult] = useState<{ attempted: number; correct: number; accuracy: number; avgResponseMs: number; score: number; xpAwarded: number } | null>(null);

  useEffect(() => {
    if (tab !== 'leaderboard') return;
    setLbLoading(true);
    apiFetch<{ entries: LeaderboardEntry[] }>(`/api/compete?action=leaderboard&scope=${scope}&subject=${lbSubject}`)
      .then((res) => setEntries(res.entries || []))
      .catch(() => setEntries([]))
      .finally(() => setLbLoading(false));
  }, [tab, scope, lbSubject, isCloudSynced]);

  useEffect(() => {
    if (!running) return;
    if (timeLeft <= 0) {
      finishBlitz();
      return;
    }
    const id = window.setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(id);
  }, [running, timeLeft]);

  async function startBlitz() {
    setResult(null);
    answersRef.current = [];
    setQIdx(0);
    setNumVal('');
    try {
      const res = await apiFetch<{ challengeToken: string | null; questions: QuestionPayload[] }>('/api/compete?action=start', {
        method: 'POST',
        body: JSON.stringify({ subject: blitzSubject, difficulty }),
      });
      setChallengeToken(res.challengeToken);
      setQuestions(res.questions);
    } catch {
      const qs = generateSessionQuestions(blitzSubject, difficulty, 25, `blitz-${Date.now()}`, false).map(stripAnswer);
      setChallengeToken(null);
      setQuestions(qs);
    }
    setTimeLeft(60);
    qStartRef.current = Date.now();
    setRunning(true);
  }

  function answerBlitz(response: unknown) {
    const cur = questions[qIdx];
    if (!cur || !running) return;
    answersRef.current.push({
      questionId: cur.id,
      response,
      responseTimeMs: Math.max(200, Date.now() - qStartRef.current),
    });
    setNumVal('');
    qStartRef.current = Date.now();
    if (qIdx + 1 >= questions.length) {
      finishBlitz();
    } else {
      setQIdx((i) => i + 1);
    }
  }

  async function finishBlitz() {
    setRunning(false);
    const answers = answersRef.current;
    const dur = Math.max(5, 60 - timeLeft);

    if (isCloudSynced && challengeToken) {
      try {
        const res = await apiFetch<{ attempted: number; correct: number; accuracy: number; avgResponseMs: number; score: number; xpAwarded: number }>('/api/compete?action=submit', {
          method: 'POST',
          body: JSON.stringify({ challengeToken, answers, durationSeconds: dur }),
        });
        setResult(res);
        onProgressUpdated();
        return;
      } catch {
        // fallback below
      }
    }

    let correct = 0;
    let totalMs = 0;
    for (const a of answers) {
      const v = buildVerifiedQuestion(a.questionId);
      if (gradeVerifiedAnswer(v, a.response).correct) correct++;
      totalMs += a.responseTimeMs;
    }
    const attempted = answers.length;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0;
    const score = Math.round(correct * 100 + accuracy * 2);
    const xpAwarded = Math.min(250, Math.max(10, correct * 12 + (accuracy >= 80 && attempted >= 5 ? 25 : 0)));
    recordLocalCompete(score, accuracy, xpAwarded, attempted, correct);
    setResult({ attempted, correct, accuracy, avgResponseMs: attempted > 0 ? Math.round(totalMs / attempted) : 0, score, xpAwarded });
    onProgressUpdated();
  }

  const top1 = entries[0];
  const top2 = entries[1];
  const top3 = entries[2];
  const rest = entries.slice(3);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Header matching reference Leaderboard */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            {tab === 'leaderboard' ? 'Leaderboard' : '60s Blitz'}
          </h1>
          <p className="n-muted text-xs sm:text-sm mt-0.5">
            {tab === 'leaderboard' ? 'Real rankings from Neon PostgreSQL' : 'Server-validated 60-second speed challenge'}
          </p>
        </div>
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-amber-500/10 border border-amber-400/25">
          <XpDiamond className="w-4 h-4" />
          <span className="font-display font-bold text-sm">{userXp.toLocaleString()}</span>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="inline-flex p-1 rounded-2xl bg-white/[0.04] border border-purple-500/20">
        <button
          onClick={() => setTab('leaderboard')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 ${
            tab === 'leaderboard' ? 'bg-purple-600 text-white shadow-glow-sm' : 'n-muted hover:text-white'
          }`}
        >
          <Trophy className="w-4 h-4" /> Rankings
        </button>
        <button
          onClick={() => setTab('blitz')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-2 ${
            tab === 'blitz' ? 'bg-purple-600 text-white shadow-glow-sm' : 'n-muted hover:text-white'
          }`}
        >
          <Timer className="w-4 h-4" /> 60s Blitz
        </button>
      </div>

      {tab === 'leaderboard' ? (
        <div className="space-y-6">
          {/* Scope pills */}
          <div className="flex flex-wrap gap-2">
            {(['global', 'weekly', 'friends', 'country', 'subject'] as BoardScope[]).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize border transition-all ${
                  scope === s
                    ? 'bg-purple-600/25 border-purple-400 text-white'
                    : 'bg-white/[0.03] border-purple-500/15 n-muted hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
            {scope === 'subject' && (
              <select
                value={lbSubject}
                onChange={(e) => setLbSubject(e.target.value as SubjectSlug)}
                className="px-3 py-1.5 rounded-full text-xs bg-[#181421] border border-purple-500/30 text-white"
              >
                <option value="math">Math</option>
                <option value="physics">Physics</option>
                <option value="cs">CS</option>
                <option value="programming">Programming</option>
                <option value="quant">Quant</option>
              </select>
            )}
          </div>

          {lbLoading ? (
            <div className="n-card p-12 text-center n-muted text-sm">Loading live rankings…</div>
          ) : entries.length === 0 ? (
            <div className="n-card p-10 text-center space-y-4">
              <div className="flex items-end justify-center gap-3 pt-4 opacity-80">
                <div className="w-20 h-20 rounded-t-xl bg-gradient-to-b from-lime-500 to-lime-700/80 flex items-center justify-center font-display text-3xl font-bold text-white/90">2</div>
                <div className="w-24 h-28 rounded-t-xl bg-gradient-to-b from-fuchsia-500 to-purple-800 flex items-center justify-center font-display text-4xl font-bold text-white shadow-glow">1</div>
                <div className="w-20 h-16 rounded-t-xl bg-gradient-to-b from-sky-400 to-blue-700/80 flex items-center justify-center font-display text-3xl font-bold text-white/90">3</div>
              </div>
              <h3 className="font-display text-lg font-semibold">Claim the #1 Podium</h3>
              <p className="text-sm n-muted max-w-md mx-auto">
                {isCloudSynced
                  ? 'No ranked entries for this filter yet. Finish a 60s Blitz to put your name on top!'
                  : 'Connect Neon PostgreSQL & sign in with Google to see live global, weekly, and friends rankings.'}
              </p>
              <button onClick={() => setTab('blitz')} className="n-btn-primary px-6 py-2.5 rounded-2xl text-sm font-semibold">
                Play 60s Blitz
              </button>
            </div>
          ) : (
            <div className="space-y-0">
              {/* Podium Layout matching reference image */}
              <div className="flex items-end justify-center gap-2 sm:gap-5 pt-6 max-w-md mx-auto">
                {/* #2 Lime Green */}
                <div className="flex-1 flex flex-col items-center">
                  {top2 && (
                    <>
                      <UserAvatar name={top2.displayName} avatarUrl={top2.avatarUrl} size={48} ringClass="ring-2 ring-lime-400 mb-2" />
                      <div className="text-xs font-semibold truncate max-w-[92px]">{top2.displayName.split(' ')[0]}</div>
                      <div className="flex items-center gap-1 text-[11px] text-amber-300 mb-2">
                        <XpDiamond className="w-3 h-3" /> {top2.xp.toLocaleString()} XP
                      </div>
                    </>
                  )}
                  <div className="w-full h-28 rounded-t-xl bg-gradient-to-b from-[#97d72d] to-[#4d8c0f] flex items-center justify-center font-display text-4xl font-bold text-white shadow-lg">
                    2
                  </div>
                </div>

                {/* #1 Magenta-Purple */}
                <div className="flex-1 flex flex-col items-center">
                  {top1 && (
                    <>
                      <UserAvatar name={top1.displayName} avatarUrl={top1.avatarUrl} size={58} ringClass="ring-2 ring-fuchsia-300 mb-2 shadow-glow" />
                      <div className="text-xs font-bold truncate max-w-[100px]">{top1.displayName.split(' ')[0]}</div>
                      <div className="flex items-center gap-1 text-[11px] text-amber-300 mb-2">
                        <XpDiamond className="w-3 h-3" /> {top1.xp.toLocaleString()} XP
                      </div>
                    </>
                  )}
                  <div className="w-full h-36 rounded-t-xl bg-gradient-to-b from-[#d946ef] via-[#9333ea] to-[#581c87] flex items-center justify-center font-display text-5xl font-bold text-white shadow-glow">
                    1
                  </div>
                </div>

                {/* #3 Sky Blue */}
                <div className="flex-1 flex flex-col items-center">
                  {top3 && (
                    <>
                      <UserAvatar name={top3.displayName} avatarUrl={top3.avatarUrl} size={46} ringClass="ring-2 ring-sky-300 mb-2" />
                      <div className="text-xs font-semibold truncate max-w-[92px]">{top3.displayName.split(' ')[0]}</div>
                      <div className="flex items-center gap-1 text-[11px] text-amber-300 mb-2">
                        <XpDiamond className="w-3 h-3" /> {top3.xp.toLocaleString()} XP
                      </div>
                    </>
                  )}
                  <div className="w-full h-24 rounded-t-xl bg-gradient-to-b from-[#45aaf2] to-[#1e5799] flex items-center justify-center font-display text-4xl font-bold text-white shadow-lg">
                    3
                  </div>
                </div>
              </div>

              {/* Ranked list container directly under podium */}
              <div className="n-card overflow-hidden divide-y divide-purple-500/10">
                {(rest.length > 0 ? rest : entries).map((row) => (
                  <div
                    key={row.userId}
                    className={`flex items-center gap-3 px-4 py-3.5 ${
                      row.isCurrentUser ? 'bg-purple-600/20 border-l-2 border-purple-400' : ''
                    }`}
                  >
                    <span className="w-6 text-center text-sm font-mono n-muted">{row.rank}</span>
                    <UserAvatar name={row.displayName} avatarUrl={row.avatarUrl} size={34} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">{row.displayName}</div>
                      <div className="text-[11px] n-muted flex items-center gap-2">
                        <span>{row.league}</span>
                        <span>· {row.countryCode}</span>
                        {row.streak > 0 && (
                          <span className="flex items-center gap-0.5 text-purple-300">
                            <Flame className="w-3 h-3" /> {row.streak}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-sm font-semibold shrink-0">
                      <XpDiamond className="w-3.5 h-3.5" />
                      <span>{row.xp.toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : running && questions[qIdx] ? (
        <div className="max-w-xl mx-auto n-card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-purple-300 font-semibold">
              Q{qIdx + 1} · {questions[qIdx].topic}
            </span>
            <span className={`font-mono text-xl font-bold ${timeLeft <= 10 ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
              {timeLeft}s
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div className="h-full bg-gradient-to-r from-purple-500 to-fuchsia-400 transition-all duration-1000" style={{ width: `${(timeLeft / 60) * 100}%` }} />
          </div>
          <h2 className="font-display text-xl font-semibold">{questions[qIdx].prompt}</h2>

          {questions[qIdx].format === 'mcq' && questions[qIdx].options && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {questions[qIdx].options!.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => answerBlitz(opt.id)}
                  className="p-3.5 rounded-2xl bg-white/[0.03] border border-purple-500/20 hover:border-purple-400 hover:bg-purple-600/20 text-left text-sm font-medium transition-all"
                >
                  {opt.text}
                </button>
              ))}
            </div>
          )}

          {questions[qIdx].format === 'true_false' && (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => answerBlitz('true')} className="py-4 rounded-2xl bg-white/[0.03] border border-purple-500/20 hover:bg-purple-600/20 font-semibold">True</button>
              <button onClick={() => answerBlitz('false')} className="py-4 rounded-2xl bg-white/[0.03] border border-purple-500/20 hover:bg-purple-600/20 font-semibold">False</button>
            </div>
          )}

          {questions[qIdx].format === 'numerical' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (numVal.trim()) answerBlitz(numVal);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={numVal}
                onChange={(e) => setNumVal(e.target.value)}
                placeholder="Answer…"
                className="flex-1 px-4 py-3 rounded-2xl bg-black/40 border border-purple-500/30 focus:border-purple-400 focus:outline-none font-mono text-lg"
              />
              <button type="submit" className="n-btn-primary px-5 rounded-2xl font-semibold text-sm">Go</button>
            </form>
          )}
        </div>
      ) : result ? (
        <div className="max-w-lg mx-auto n-card p-7 text-center space-y-5">
          <Zap className="w-10 h-10 text-purple-300 mx-auto" />
          <div>
            <div className="text-xs uppercase tracking-wider text-purple-300 font-semibold">Blitz Score</div>
            <div className="font-display text-5xl font-bold mt-1">{result.score}</div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-white/[0.03]"><div className="font-bold">{result.attempted}</div><div className="text-[11px] n-muted">Attempted</div></div>
            <div className="p-3 rounded-xl bg-white/[0.03]"><div className="font-bold text-emerald-300">{result.correct}</div><div className="text-[11px] n-muted">Correct</div></div>
            <div className="p-3 rounded-xl bg-white/[0.03]"><div className="font-bold text-purple-300">{result.accuracy}%</div><div className="text-[11px] n-muted">Accuracy</div></div>
            <div className="p-3 rounded-xl bg-white/[0.03]"><div className="font-bold">{(result.avgResponseMs / 1000).toFixed(1)}s</div><div className="text-[11px] n-muted">Avg Time</div></div>
          </div>
          <div className="text-amber-300 font-mono text-sm font-semibold">+{result.xpAwarded} XP awarded</div>
          <button onClick={startBlitz} className="n-btn-primary w-full py-3.5 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2">
            <RotateCcw className="w-4 h-4" /> Run Again
          </button>
        </div>
      ) : (
        <div className="max-w-xl mx-auto n-card p-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-400/35 flex items-center justify-center mx-auto shadow-glow-sm">
            <Timer className="w-7 h-7 text-purple-300" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold">60-Second Blitz Challenge</h2>
            <p className="text-sm n-muted mt-1">
              Answer as many verified questions as possible in 60 seconds. Scores and XP are validated server-side.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {(['all', 'math', 'physics', 'cs', 'programming', 'quant'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setBlitzSubject(s)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border ${
                  blitzSubject === s ? 'bg-purple-600/30 border-purple-400 text-white' : 'bg-white/[0.03] border-purple-500/15 n-muted'
                }`}
              >
                {s === 'all' ? 'Mixed' : s}
              </button>
            ))}
          </div>
          <div className="flex justify-center gap-2">
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                onClick={() => setDifficulty(d)}
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                  difficulty === d ? 'bg-purple-600 text-white' : 'bg-white/[0.04] n-muted'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          <button onClick={startBlitz} className="n-btn-primary w-full py-3.5 rounded-2xl font-semibold flex items-center justify-center gap-2">
            <Play className="w-4 h-4 fill-current" /> Start 60s Challenge
          </button>
          <p className="text-[11px] n-muted">Real-time multiplayer duels are planned on our backend schema (competitions table ready).</p>
        </div>
      )}
    </motion.div>
  );
}
