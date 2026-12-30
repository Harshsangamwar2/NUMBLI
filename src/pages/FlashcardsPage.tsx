import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Layers, RotateCw, Zap } from 'lucide-react';
import type { FlashcardItem, SubjectSlug } from '@shared/types';
import { SUBJECTS } from '@shared/constants';
import { FLASHCARD_SEED } from '@shared/flashcardBank';
import { apiFetch } from '@/lib/api';
import { loadLocalStore, recordLocalFlashcard } from '@/lib/localProgress';

export function FlashcardsPage({
  isCloudSynced,
  onProgressUpdated,
}: {
  isCloudSynced: boolean;
  onProgressUpdated: () => void;
}) {
  const [subject, setSubject] = useState<SubjectSlug | 'all'>('all');
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);

  async function loadDeck(sub: SubjectSlug | 'all') {
    setIdx(0);
    setFlipped(false);
    if (isCloudSynced) {
      try {
        const res = await apiFetch<{ cards: FlashcardItem[] }>(`/api/flashcards?action=list&subject=${sub}`);
        setCards(res.cards);
        return;
      } catch {
        // fallback below
      }
    }
    const local = loadLocalStore();
    const list = FLASHCARD_SEED.filter((c) => sub === 'all' || c.subject === sub)
      .map<FlashcardItem>((c) => {
        const p = local.flashcards[c.id];
        return {
          ...c,
          easeFactor: p?.easeFactor ?? 2.5,
          intervalDays: p?.intervalDays ?? 0,
          repetitions: p?.repetitions ?? 0,
          lapses: p?.lapses ?? 0,
          dueAt: p?.dueAt ?? new Date().toISOString(),
          status: p?.status ?? 'new',
        };
      })
      .sort((a, b) => b.lapses - a.lapses || a.dueAt.localeCompare(b.dueAt));
    setCards(list);
  }

  useEffect(() => {
    loadDeck(subject);
  }, [subject, isCloudSynced]);

  const card = cards[idx];

  async function rate(quality: 1 | 3 | 4 | 5) {
    if (!card) return;
    if (isCloudSynced) {
      try {
        await apiFetch('/api/flashcards?action=review', {
          method: 'POST',
          body: JSON.stringify({ cardId: card.id, quality }),
        });
      } catch {
        recordLocalFlashcard(card.id, quality);
      }
    } else {
      recordLocalFlashcard(card.id, quality);
    }
    setReviewedCount((n) => n + 1);
    setFlipped(false);
    onProgressUpdated();

    // Prioritize cards marked Needs Revision by pushing them forward in the current deck
    if (quality === 1) {
      setCards((prev) => {
        const copy = [...prev];
        const [cur] = copy.splice(idx, 1);
        cur.lapses += 1;
        cur.status = 'learning';
        copy.splice(Math.min(copy.length, idx + 2), 0, cur);
        return copy;
      });
    } else {
      setIdx((i) => (i + 1 >= cards.length ? 0 : i + 1));
    }
  }

  const knownCount = cards.filter((c) => c.status === 'known').length;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold flex items-center gap-2.5">
            <Layers className="w-7 h-7 text-purple-400" /> Flashcards
          </h1>
          <p className="n-muted text-sm mt-1">
            SM-2 spaced repetition — missed cards automatically surface more often.
          </p>
        </div>
        <div className="text-xs font-mono text-purple-300 bg-purple-500/10 border border-purple-500/20 px-3 py-1.5 rounded-full self-start">
          {reviewedCount} reviewed · {knownCount}/{cards.length} mastered
        </div>
      </div>

      {/* Subject filter pills */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setSubject('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
            subject === 'all' ? 'bg-purple-600/30 border-purple-400 text-white' : 'bg-white/[0.03] border-purple-500/15 n-muted'
          }`}
        >
          All Subjects
        </button>
        {SUBJECTS.map((s) => (
          <button
            key={s.slug}
            onClick={() => setSubject(s.slug)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              subject === s.slug ? 'bg-purple-600/30 border-purple-400 text-white' : 'bg-white/[0.03] border-purple-500/15 n-muted'
            }`}
          >
            {s.shortName}
          </button>
        ))}
      </div>

      {card && (
        <div className="max-w-xl mx-auto space-y-5">
          {/* Interactive 3D flip card */}
          <div className="perspective-1000 h-72 sm:h-80 cursor-pointer" onClick={() => setFlipped((f) => !f)}>
            <div
              className={`relative w-full h-full preserve-3d transition-transform duration-500 ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front */}
              <div className="absolute inset-0 backface-hidden n-card p-7 flex flex-col justify-between border-purple-500/30 shadow-card">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/25">
                    {card.subject} · {card.topic}
                  </span>
                  <span className="text-[11px] capitalize n-muted font-mono">
                    {card.difficulty} {card.lapses > 0 ? `· ${card.lapses} miss` : ''}
                  </span>
                </div>
                <div className="text-center font-display text-xl sm:text-2xl font-semibold leading-snug px-2">
                  {card.front}
                </div>
                <div className="flex items-center justify-center gap-1.5 text-xs n-muted">
                  <RotateCw className="w-3.5 h-3.5" /> Tap card to reveal answer
                </div>
              </div>

              {/* Back */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 n-card p-7 flex flex-col justify-between border-purple-400/50 bg-[#1a1426] shadow-glow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-purple-300 font-semibold">Answer</span>
                  <span className="text-[11px] font-mono n-muted">
                    Interval: {card.intervalDays}d
                  </span>
                </div>
                <div className="text-center text-base sm:text-lg leading-relaxed whitespace-pre-line font-medium">
                  {card.back}
                </div>
                <div className="text-center text-[11px] n-muted">Rate your recall below</div>
              </div>
            </div>
          </div>

          {/* SM-2 Rating Controls */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              onClick={() => rate(1)}
              className="py-3.5 px-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 text-xs sm:text-sm font-semibold transition-all"
            >
              Needs Revision
            </button>
            <button
              onClick={() => rate(3)}
              className="py-3.5 px-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs sm:text-sm font-semibold transition-all"
            >
              Hard (+2 XP)
            </button>
            <button
              onClick={() => rate(5)}
              className="py-3.5 px-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/25 text-emerald-200 text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1"
            >
              <Check className="w-4 h-4" /> Known (+5)
            </button>
          </div>

          <div className="flex items-center justify-between text-xs n-muted px-1">
            <span>Card {idx + 1} of {cards.length}</span>
            <span className="flex items-center gap-1"><Zap className="w-3.5 h-3.5 text-purple-400" /> Status: {card.status}</span>
          </div>
        </div>
      )}
    </motion.div>
  );
}
