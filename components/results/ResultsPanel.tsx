'use client';

import confetti from 'canvas-confetti';
import { motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { ArrowRight, Check, Crown, Flame, Loader2, RotateCcw, Target, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Skeleton from '@/components/ui/Skeleton';
import ShareCardButton from '@/components/results/ShareCardButton';
import { submitScore } from '@/hooks/useLeaderboard';
import type { Sample } from '@/lib/engine';
import type { RunRecord } from '@/lib/history';
import { usePracticeLogs } from '@/lib/logs';
import { calculateStreak } from '@/lib/streak';
import { languageLabel } from '@/lib/languages';
import { useAuth, checkUsernameAvailable, openAuthModal } from '@/lib/auth';
import { USERNAME_HINT, USERNAME_PATTERN, useProfile } from '@/lib/profile';
import { modeKeyLabel } from '@/lib/settings';
import { formatKeyLabel, topWeakKeys } from '@/lib/weak-keys';

// Recharts is heavy and only needed after a run
const WpmChart = dynamic(() => import('@/components/results/WpmChart'), {
  ssr: false,
  loading: () => <Skeleton className="h-60" />,
});

export interface RunResult {
  record: RunRecord;
  samples: Sample[];
  correctChars: number;
  incorrectChars: number;
  charErrors: Record<string, number>;
  /** Too-short runs are shown but not saved or ranked */
  saved: boolean;
  ranked: boolean;
  isPersonalBest: boolean;
  previousBest: RunRecord | null;
}

interface Props {
  result: RunResult;
  onNext: () => void;
  onRetry: () => void;
  onDrillWeakKeys?: (chars: string[]) => void;
}

const reveal = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0 },
};

function StatCard({
  label,
  value,
  hint,
  tone = 'text-ink',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <motion.div variants={reveal} className="rounded-lg border border-line bg-canvas/60 px-3 py-3">
      <dt className="label text-muted">{label}</dt>
      <dd className={`mt-1 text-lg font-bold tabular-nums ${tone}`}>{value}</dd>
      {hint && <dd className="text-2xs text-muted">{hint}</dd>}
    </motion.div>
  );
}

const formatTime = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
};

type SubmitState =
  { status: 'idle' } | { status: 'sending' } | { status: 'done' } | { status: 'error'; message: string };

function SubmitScore({ record }: { record: RunRecord }) {
  const { username, avatarUrl, telegram } = useProfile();
  const { user } = useAuth();
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const [state, setState] = useState<SubmitState>({ status: 'idle' });
  const autoSubmittedRef = useRef(false);

  // Authenticated user's account name takes precedence over local guest profile
  const effectiveUsername = (user && !user.isGuest ? user.username : null) || username;

  // Live availability check on draft username
  useEffect(() => {
    if (effectiveUsername || !draft.trim()) {
      setDraftError(null);
      return;
    }
    const clean = draft.trim().replace(/\s+/g, '_');
    if (!USERNAME_PATTERN.test(clean)) {
      setDraftError(USERNAME_HINT);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(clean, user?.id);
        if (cancelled) return;
        if (!available) {
          setDraftError('This username is already taken. Please choose another one.');
        } else {
          setDraftError(null);
        }
      } catch {
        // ignore
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, effectiveUsername, user?.id]);

  const submit = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault();
      const rawName = effectiveUsername || draft;
      const name = rawName.trim().replace(/\s+/g, '_');
      if (!USERNAME_PATTERN.test(name)) {
        setState({ status: 'error', message: USERNAME_HINT });
        return;
      }

      // Reject physically impossible / spoofed scores (strict human typing limit)
      if (record.wpm > 280 || record.wpm <= 0 || record.accuracy > 100 || record.accuracy < 0) {
        setState({
          status: 'error',
          message: 'Score is outside valid human limits and cannot be submitted.',
        });
        return;
      }

      // Check if this record was already submitted
      const SUBMITTED_KEY = 'devtype:submitted_scores';
      try {
        const submittedIds = JSON.parse(localStorage.getItem(SUBMITTED_KEY) ?? '[]') as string[];
        if (submittedIds.includes(record.id)) {
          setState({ status: 'done' });
          return;
        }
      } catch {
        // If localStorage fails, continue with submission
      }

      setState({ status: 'sending' });

      // Only authenticated users can submit to the ranked leaderboard
      if (!user || user.isGuest) {
        openAuthModal('signin');
        setState({
          status: 'error',
          message: 'Please sign in to submit your score to the official leaderboard.',
        });
        return;
      }

      try {
        await submitScore({
          runId: record.id,
          userId: user.id,
          username: name,
          avatarUrl: user.avatarUrl || avatarUrl,
          telegram: user.telegram || telegram,
          wpm: record.wpm,
          accuracy: record.accuracy,
          language: record.language === 'custom' ? 'mixed' : record.language,
          modeKey: record.modeKey,
          durationMs: record.durationMs,
          errors: record.errors,
        });

        // Mark this record as submitted
        try {
          const SUBMITTED_KEY = 'devtype:submitted_scores';
          const submittedIds = JSON.parse(localStorage.getItem(SUBMITTED_KEY) ?? '[]') as string[];
          submittedIds.push(record.id);
          // Keep only last 100 submitted IDs
          if (submittedIds.length > 100) {
            submittedIds.splice(0, submittedIds.length - 100);
          }
          localStorage.setItem(SUBMITTED_KEY, JSON.stringify(submittedIds));
        } catch {
          // Ignore localStorage errors
        }

        setState({ status: 'done' });
      } catch (error) {
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Submit failed',
        });
      }
    },
    [effectiveUsername, draft, record, user, avatarUrl, telegram]
  );

  useEffect(() => {
    if (effectiveUsername && state.status === 'idle' && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      submit();
    }
  }, [effectiveUsername, state.status, submit]);

  if (state.status === 'done') {
    return (
      <p role="status" className="flex items-center gap-2 text-xs text-success">
        <Check size={14} aria-hidden />
        Submitted. Your rank is highlighted on the leaderboard.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      {!effectiveUsername && (
        <div className="flex flex-col gap-1">
          <label htmlFor="submit-username" className="sr-only">
            Username
          </label>
          <input
            id="submit-username"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Pick a username"
            maxLength={18}
            autoComplete="nickname"
            aria-invalid={!!draftError}
            className={`h-9 w-44 rounded-md border bg-canvas px-3 text-xs text-ink transition-ui placeholder:text-muted focus:outline-none ${
              draftError ? 'border-danger focus:border-danger' : 'border-line-strong focus:border-accent'
            }`}
          />
          {draftError && <span className="text-2xs text-danger">{draftError}</span>}
        </div>
      )}
      <button
        type="submit"
        disabled={state.status === 'sending' || (!effectiveUsername && (!!draftError || !draft.trim()))}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong px-3 text-xs font-semibold text-ink transition-ui hover:bg-raised disabled:opacity-60"
      >
        {state.status === 'sending' ? (
          <Loader2 size={14} aria-hidden className="animate-spin" />
        ) : (
          <Upload size={14} aria-hidden />
        )}
        {state.status === 'sending'
          ? username
            ? `Submitting as ${username}...`
            : 'Submitting score...'
          : username
            ? `Submit as ${username}`
            : 'Submit score'}
      </button>
      {state.status === 'error' && (
        <p role="alert" className="w-full text-xs text-danger">
          {state.message}
        </p>
      )}
    </form>
  );
}

export default function ResultsPanel({ result, onNext, onRetry, onDrillWeakKeys }: Props) {
  const { record, samples, isPersonalBest, previousBest, saved, ranked } = result;
  const weakKeys = topWeakKeys(result.charErrors);
  const panelRef = useRef<HTMLElement>(null);
  const { username } = useProfile();
  const logs = usePracticeLogs();
  const streak = calculateStreak(logs);

  // Focus the panel, not a button: keys still being typed when time runs out must not
  // activate "Next snippet" and throw the results away
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
    if (saved && isPersonalBest && previousBest) {
      confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 }, disableForReducedMotion: true });
    }
  }, [saved, isPersonalBest, previousBest]);

  return (
    <motion.section
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="results-title"
      initial="hidden"
      animate="show"
      transition={{ staggerChildren: 0.04 }}
      className="flex w-full flex-col gap-5 rounded-xl border border-line bg-surface p-4 shadow-panel outline-none sm:p-6"
      onKeyDown={(event) => {
        if (event.key === 'Tab' && !event.shiftKey && event.target === event.currentTarget) {
          event.preventDefault();
          onNext();
        }
      }}
    >
      <motion.header variants={reveal} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="results-title" className="text-lg font-bold text-ink">
            Run complete
          </h2>
          <p className="text-xs text-muted">
            {languageLabel(record.language)} · {modeKeyLabel(record.modeKey)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saved && (
            <p className="flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Flame size={14} className="animate-pulse fill-amber-500" />
              {streak.currentStreak} Day Streak 🔥
            </p>
          )}
          {saved && isPersonalBest && (
            <p className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-fill/15 px-3 py-1 text-xs font-semibold text-accent">
              <Crown size={14} aria-hidden />
              {previousBest ? `New personal best (+${record.wpm - previousBest.wpm})` : 'First personal best'}
            </p>
          )}
        </div>
      </motion.header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <motion.div
          variants={reveal}
          className="col-span-2 flex items-end gap-6 rounded-lg border border-line bg-canvas/60 px-4 py-3"
        >
          <div>
            <dt className="label text-muted">WPM</dt>
            <dd className="text-5xl font-bold text-accent tabular-nums">{record.wpm}</dd>
          </div>
          <div>
            <dt className="label text-muted">Accuracy</dt>
            <dd className="text-3xl font-bold text-success tabular-nums">{record.accuracy}%</dd>
          </div>
        </motion.div>
        <StatCard label="Raw WPM" value={`${record.raw}`} />
        <StatCard label="Consistency" value={record.consistency === null ? '–' : `${record.consistency}%`} />
        <StatCard
          label="Errors"
          value={`${record.errors}`}
          tone={record.errors > 0 ? 'text-danger' : 'text-ink'}
        />
        <StatCard label="Time" value={formatTime(record.durationMs)} />
        <StatCard
          label="Characters"
          value={`${result.correctChars}/${result.incorrectChars}`}
          hint="correct / incorrect"
        />
        <StatCard
          label="Personal best"
          value={previousBest && !isPersonalBest ? `${previousBest.wpm}` : `${record.wpm}`}
          hint={modeKeyLabel(record.modeKey)}
        />
      </dl>

      <motion.div variants={reveal}>
        <WpmChart samples={samples} />
      </motion.div>

      {weakKeys.length > 0 && (
        <motion.div
          variants={reveal}
          className="flex flex-col gap-3 rounded-lg border border-line bg-canvas/60 px-4 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target size={14} aria-hidden className="text-accent" />
              <h3 className="label text-muted">Weak keys this run</h3>
            </div>
            {onDrillWeakKeys && (
              <button
                type="button"
                onClick={() => onDrillWeakKeys(weakKeys.map((entry) => entry.char))}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-accent/40 bg-accent-fill/10 px-3 text-xs font-semibold text-accent transition-ui hover:bg-accent-fill/20 active:scale-[0.99]"
              >
                <Target size={13} aria-hidden />
                Drill weak keys
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {weakKeys.map(({ char, count }) => {
              const { label, name } = formatKeyLabel(char);
              return (
                <span
                  key={char}
                  title={`${name}: ${count} ${count === 1 ? 'miss' : 'misses'}`}
                  aria-label={`${name}: ${count} ${count === 1 ? 'miss' : 'misses'}`}
                  className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-2.5 py-1 text-xs"
                >
                  <kbd className="font-mono font-bold text-ink">{label}</kbd>
                  <span className="text-2xs font-semibold text-danger tabular-nums">×{count}</span>
                </span>
              );
            })}
          </div>
        </motion.div>
      )}

      <motion.div variants={reveal} className="flex flex-col gap-3 border-t border-line pt-4">
        {!saved ? (
          <p className="text-xs text-muted">This run was too short to save. Type for a few seconds longer.</p>
        ) : ranked ? (
          <SubmitScore key={record.id} record={record} />
        ) : (
          <p className="text-xs text-muted">Zen and custom runs stay on your device and are not ranked.</p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onNext}
            aria-keyshortcuts="Tab"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-accent-fill px-4 text-sm font-bold text-accent-ink transition-ui hover:bg-accent-fill-hover active:scale-[0.99]"
          >
            Next snippet
            <ArrowRight size={16} aria-hidden />
            <span className="hidden sm:inline">
              <kbd className="rounded-sm border border-accent-ink/30 px-1.5 py-px text-2xs">Tab</kbd>
            </span>
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-line-strong px-4 text-sm text-ink-dim transition-ui hover:bg-raised hover:text-ink active:scale-[0.99]"
          >
            <RotateCcw size={14} aria-hidden />
            Try again
          </button>
          {saved && ranked && isPersonalBest && (
            <ShareCardButton
              card={{
                wpm: record.wpm,
                accuracy: record.accuracy,
                language: record.language,
                mode: record.modeKey,
                username: username || undefined,
                gain: previousBest ? record.wpm - previousBest.wpm : undefined,
              }}
            />
          )}
        </div>
      </motion.div>
    </motion.section>
  );
}
