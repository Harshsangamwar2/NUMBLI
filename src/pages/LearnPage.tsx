import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Clock, Layers, Play, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import type { AnswerFeedback, Difficulty, QuestionPayload, SubjectSlug } from '@shared/types';
import { SUBJECTS } from '@shared/constants';
import { apiFetch } from '@/lib/api';
import { buildVerifiedQuestion, generateSessionQuestions, gradeVerifiedAnswer, stripAnswer } from '@shared/questionEngine';
import { recordLocalAnswer } from '@/lib/localProgress';
import { SubjectIcon, XpDiamond } from '@/components/BrandPrimitives';

export function LearnPage({
  initialSubject,
  isCloudSynced,
  onProgressUpdated,
  onOpenFlashcards,
}: {
  initialSubject: SubjectSlug;
  isCloudSynced: boolean;
  onProgressUpdated: () => void;
  onOpenFlashcards: () => void;
}) {
  const [subject, setSubject] = useState<SubjectSlug>(initialSubject);
  const [difficulty, setDifficulty] = useState<Difficulty | 'mixed'>('easy');
  const [sessionCount, setSessionCount] = useState(6);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuestionPayload[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);

  const [selectedOption, setSelectedOption] = useState<string>('');
  const [numericInput, setNumericInput] = useState('');
  const [matchPairs, setMatchPairs] = useState<Record<string, string>>({});
  const [activeMatchLeft, setActiveMatchLeft] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [questionStartMs, setQuestionStartMs] = useState(Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);

  const [summary, setSummary] = useState<{ total: number; correct: number; xp: number } | null>(null);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionXp, setSessionXp] = useState(0);

  useEffect(() => {
    setSubject(initialSubject);
  }, [initialSubject]);

  useEffect(() => {
    if (questions.length === 0 || summary) return;
    const t = window.setInterval(() => setElapsedSec(Math.floor((Date.now() - questionStartMs) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [questions.length, questionStartMs, summary]);

  const current = questions[index];

  async function startSession() {
    setLoading(true);
    setSummary(null);
    setSessionCorrect(0);
    setSessionXp(0);
    setFeedback(null);
    setSelectedOption('');
    setNumericInput('');
    setMatchPairs({});
    setActiveMatchLeft(null);

    try {
      const res = await apiFetch<{ sessionId: string | null; questions: QuestionPayload[] }>('/api/learn?action=session', {
        method: 'POST',
        body: JSON.stringify({ subject, difficulty, count: sessionCount }),
      });
      setSessionId(res.sessionId);
      setQuestions(res.questions);
    } catch {
      // Fallback to identical local deterministic verified generator
      const localQs = generateSessionQuestions(subject, difficulty, sessionCount, `${Date.now().toString(36)}`, true).map(stripAnswer);
      setSessionId(null);
      setQuestions(localQs);
    } finally {
      setIndex(0);
      setQuestionStartMs(Date.now());
      setElapsedSec(0);
      setLoading(false);
    }
  }

  async function submitAnswer(overrideResponse?: unknown) {
    if (!current || feedback || submitting) return;
    const response =
      overrideResponse !== undefined
        ? overrideResponse
        : current.format === 'numerical'
          ? numericInput
          : current.format === 'matching'
            ? matchPairs
            : selectedOption;
    if (
      (current.format === 'mcq' && !response) ||
      (current.format === 'numerical' && !String(response).trim()) ||
      (current.format === 'matching' && Object.keys(matchPairs).length < (current.matchLeft?.length ?? 0))
    ) {
      return;
    }

    setSubmitting(true);
    const responseTimeMs = Math.max(500, Date.now() - questionStartMs);
    let fb: AnswerFeedback;

    if (isCloudSynced) {
      try {
        fb = await apiFetch<AnswerFeedback>('/api/learn?action=answer', {
          method: 'POST',
          body: JSON.stringify({ questionId: current.id, response, sessionId, responseTimeMs }),
        });
      } catch {
        const verified = buildVerifiedQuestion(current.id);
        const g = gradeVerifiedAnswer(verified, response);
        const xp = g.correct ? verified.xpReward : 2;
        recordLocalAnswer({ subject: verified.subject, topic: verified.topic, correct: g.correct, xp, responseTimeMs });
        fb = { questionId: current.id, correct: g.correct, explanation: verified.explanation, xpAwarded: xp, correctDisplay: g.correctDisplay };
      }
    } else {
      const verified = buildVerifiedQuestion(current.id);
      const g = gradeVerifiedAnswer(verified, response);
      const xp = g.correct ? verified.xpReward : 2;
      recordLocalAnswer({ subject: verified.subject, topic: verified.topic, correct: g.correct, xp, responseTimeMs });
      fb = { questionId: current.id, correct: g.correct, explanation: verified.explanation, xpAwarded: xp, correctDisplay: g.correctDisplay };
    }

    setFeedback(fb);
    if (fb.correct) setSessionCorrect((c) => c + 1);
    setSessionXp((x) => x + fb.xpAwarded);
    setSubmitting(false);
    onProgressUpdated();
  }

  async function nextQuestion() {
    if (index + 1 >= questions.length) {
      if (sessionId && isCloudSynced) {
        apiFetch('/api/learn?action=complete', { method: 'POST', body: JSON.stringify({ sessionId }) }).catch(() => {});
      }
      setSummary({ total: questions.length, correct: sessionCorrect, xp: sessionXp });
      onProgressUpdated();
      return;
    }
    setIndex((i) => i + 1);
    setFeedback(null);
    setSelectedOption('');
    setNumericInput('');
    setMatchPairs({});
    setActiveMatchLeft(null);
    setQuestionStartMs(Date.now());
    setElapsedSec(0);
  }

  function exitSession() {
    setQuestions([]);
    setSummary(null);
    setFeedback(null);
  }

  // Subject & difficulty picker screen
  if (questions.length === 0) {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">Learning Studio</h1>
            <p className="n-muted text-sm mt-1">
              Verified questions across MCQ, numerical, true/false &amp; matching formats.
            </p>
          </div>
          <button
            onClick={onOpenFlashcards}
            className="n-btn-secondary px-4 py-2.5 rounded-2xl text-sm font-medium flex items-center gap-2 self-start sm:self-auto"
          >
            <Layers className="w-4 h-4 text-purple-300" />
            <span>Open Flashcards</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {SUBJECTS.map((s) => {
            const active = subject === s.slug;
            return (
              <button
                key={s.slug}
                onClick={() => setSubject(s.slug)}
                className={`n-card p-5 text-left transition-all ${
                  active ? 'border-purple-400 bg-purple-600/15 shadow-glow-sm' : 'n-card-interactive'
                }`}
              >
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center border mb-3"
                  style={{ backgroundColor: `${s.accent}20`, borderColor: `${s.accent}50`, color: s.accent }}
                >
                  <SubjectIcon slug={s.slug} />
                </div>
                <h3 className="font-display font-semibold text-base">{s.name}</h3>
                <p className="text-xs n-muted mt-1">{s.description}</p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {s.topics.slice(0, 4).map((t) => (
                    <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.04] n-muted border border-white/[0.06]">
                      {t}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <div className="n-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wider n-muted font-semibold">Difficulty</div>
            <div className="flex flex-wrap gap-2">
              {(['easy', 'medium', 'hard', 'mixed'] as (Difficulty | 'mixed')[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold capitalize transition-all ${
                    difficulty === d
                      ? 'bg-purple-600 text-white shadow-glow-sm'
                      : 'bg-white/[0.05] n-muted hover:text-white border border-purple-500/15'
                  }`}
                >
                  {d === 'mixed' ? 'Mixed' : d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs uppercase tracking-wider n-muted font-semibold">Session Length</div>
            <div className="flex gap-2">
              {[5, 6, 10].map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => setSessionCount(cnt)}
                  className={`px-3.5 py-2 rounded-xl text-sm font-mono font-semibold ${
                    sessionCount === cnt
                      ? 'bg-purple-600/30 border border-purple-400 text-white'
                      : 'bg-white/[0.05] n-muted border border-purple-500/15'
                  }`}
                >
                  {cnt} Q
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={startSession}
            disabled={loading}
            className="n-btn-primary px-7 py-3.5 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{loading ? 'Preparing…' : 'Start Session'}</span>
          </button>
        </div>
      </motion.div>
    );
  }

  // Session complete summary
  if (summary) {
    const acc = Math.round((summary.correct / Math.max(1, summary.total)) * 100);
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="max-w-lg mx-auto">
        <div className="n-card p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-purple-600/25 border border-purple-400/40 flex items-center justify-center mx-auto shadow-glow">
            <Sparkles className="w-8 h-8 text-purple-300" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold">Session Complete</h2>
            <p className="n-muted text-sm mt-1 capitalize">{subject} · {difficulty}</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-2xl bg-white/[0.03] border border-purple-500/15">
              <div className="text-xl font-display font-bold">{summary.correct}/{summary.total}</div>
              <div className="text-[11px] n-muted">Correct</div>
            </div>
            <div className="p-3 rounded-2xl bg-white/[0.03] border border-purple-500/15">
              <div className="text-xl font-display font-bold text-purple-300">{acc}%</div>
              <div className="text-[11px] n-muted">Accuracy</div>
            </div>
            <div className="p-3 rounded-2xl bg-white/[0.03] border border-purple-500/15">
              <div className="text-xl font-display font-bold text-amber-300">+{summary.xp}</div>
              <div className="text-[11px] n-muted">XP</div>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={exitSession} className="n-btn-secondary flex-1 py-3 rounded-2xl text-sm font-semibold">
              Change Topic
            </button>
            <button onClick={startSession} className="n-btn-primary flex-1 py-3 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2">
              <RotateCcw className="w-4 h-4" /> Practice Again
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  // Active Question View
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button onClick={exitSession} className="p-2 rounded-xl n-btn-secondary" aria-label="Back">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 h-2 rounded-full bg-white/[0.07] overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-purple-600 to-fuchsia-400"
            animate={{ width: `${((index + (feedback ? 1 : 0)) / questions.length) * 100}%` }}
          />
        </div>
        <div className="flex items-center gap-1.5 text-xs font-mono n-muted">
          <Clock className="w-3.5 h-3.5 text-purple-300" />
          <span>{elapsedSec}s</span>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -18 }}
          className="n-card p-6 sm:p-7 space-y-6"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/25">
                {current.topic}
              </span>
              <span className="text-[11px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/[0.04] n-muted capitalize">
                {current.difficulty} · {current.format.replace('_', '/')}
              </span>
            </div>
            <span className="flex items-center gap-1 text-xs font-mono text-amber-300">
              <XpDiamond className="w-3.5 h-3.5" /> +{current.xpReward} XP
            </span>
          </div>

          <h2 className="font-display text-lg sm:text-xl font-semibold leading-snug">{current.prompt}</h2>

          {/* MCQ */}
          {current.format === 'mcq' && current.options && (
            <div className="grid grid-cols-1 gap-2.5">
              {current.options.map((opt) => {
                const picked = selectedOption === opt.id;
                return (
                  <button
                    key={opt.id}
                    disabled={Boolean(feedback)}
                    onClick={() => setSelectedOption(opt.id)}
                    className={`w-full text-left px-4 py-3.5 rounded-2xl border text-sm font-medium transition-all flex items-center gap-3 ${
                      picked
                        ? 'bg-purple-600/25 border-purple-400 text-white shadow-glow-sm'
                        : 'bg-white/[0.025] border-purple-500/15 hover:border-purple-400/50 hover:bg-purple-500/10'
                    }`}
                  >
                    <span className="w-7 h-7 rounded-lg bg-white/[0.06] flex items-center justify-center font-mono text-xs uppercase shrink-0">
                      {opt.id}
                    </span>
                    <span>{opt.text}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Numerical */}
          {current.format === 'numerical' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitAnswer();
              }}
              className="space-y-3"
            >
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                disabled={Boolean(feedback)}
                value={numericInput}
                onChange={(e) => setNumericInput(e.target.value)}
                placeholder="Type your exact numeric answer…"
                className="w-full px-4 py-3.5 rounded-2xl bg-black/40 border border-purple-500/30 focus:border-purple-400 focus:outline-none font-mono text-lg"
              />
            </form>
          )}

          {/* True / False */}
          {current.format === 'true_false' && (
            <div className="grid grid-cols-2 gap-3">
              {['true', 'false'].map((val) => (
                <button
                  key={val}
                  disabled={Boolean(feedback)}
                  onClick={() => {
                    setSelectedOption(val);
                    submitAnswer(val);
                  }}
                  className={`py-4 rounded-2xl border font-display font-semibold capitalize transition-all ${
                    selectedOption === val
                      ? 'bg-purple-600/30 border-purple-400 shadow-glow-sm'
                      : 'bg-white/[0.03] border-purple-500/20 hover:border-purple-400/50'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          )}

          {/* Matching */}
          {current.format === 'matching' && current.matchLeft && current.matchRight && (
            <div className="space-y-3">
              <p className="text-xs n-muted">Tap a term on the left, then its match on the right.</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  {current.matchLeft.map((left) => {
                    const matched = matchPairs[left];
                    const active = activeMatchLeft === left;
                    return (
                      <button
                        key={left}
                        disabled={Boolean(feedback)}
                        onClick={() => setActiveMatchLeft(left)}
                        className={`w-full p-3 rounded-xl text-left text-xs sm:text-sm border transition-all ${
                          active
                            ? 'bg-purple-600/30 border-purple-400 shadow-glow-sm'
                            : matched
                              ? 'bg-emerald-500/10 border-emerald-400/40'
                              : 'bg-white/[0.03] border-purple-500/15'
                        }`}
                      >
                        <div className="font-semibold">{left}</div>
                        {matched && <div className="text-[11px] text-emerald-300 mt-0.5">→ {matched}</div>}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-2">
                  {current.matchRight.map((right) => {
                    const isUsed = Object.values(matchPairs).includes(right);
                    return (
                      <button
                        key={right}
                        disabled={Boolean(feedback) || !activeMatchLeft}
                        onClick={() => {
                          if (!activeMatchLeft) return;
                          setMatchPairs((prev) => ({ ...prev, [activeMatchLeft]: right }));
                          setActiveMatchLeft(null);
                        }}
                        className={`w-full p-3 rounded-xl text-left text-xs sm:text-sm border transition-all ${
                          isUsed
                            ? 'bg-purple-500/15 border-purple-400/40 opacity-80'
                            : 'bg-white/[0.03] border-purple-500/15 hover:border-purple-400'
                        }`}
                      >
                        {right}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Feedback banner */}
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-4 rounded-2xl border ${
                feedback.correct
                  ? 'bg-emerald-500/10 border-emerald-400/35'
                  : 'bg-rose-500/10 border-rose-400/35'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm mb-1">
                {feedback.correct ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-300">Correct! +{feedback.xpAwarded} XP</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <span className="text-rose-300">Answer: {feedback.correctDisplay} (+{feedback.xpAwarded} XP effort)</span>
                  </>
                )}
              </div>
              <p className="text-xs sm:text-sm n-muted leading-relaxed">{feedback.explanation}</p>
            </motion.div>
          )}

          {/* Action button */}
          <div className="flex justify-end pt-1">
            {!feedback ? (
              current.format !== 'true_false' && (
                <button
                  onClick={() => submitAnswer()}
                  disabled={submitting}
                  className="n-btn-primary px-6 py-3 rounded-2xl text-sm font-semibold"
                >
                  {submitting ? 'Checking…' : 'Check Answer'}
                </button>
              )
            ) : (
              <button onClick={nextQuestion} className="n-btn-primary px-6 py-3 rounded-2xl text-sm font-semibold">
                {index + 1 >= questions.length ? 'Finish Session' : 'Next Question'}
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
