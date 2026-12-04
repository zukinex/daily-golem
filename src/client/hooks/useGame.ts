import { useCallback, useEffect, useState } from 'react';
import type {
  FightResult,
  InitResponse,
  SubmitResultResponse,
} from '../../shared/api';

export type GameInit =
  | { status: 'loading' }
  | { status: 'ready'; data: InitResponse }
  | { status: 'error'; message: string };

export const useGame = () => {
  const [init, setInit] = useState<GameInit>({ status: 'loading' });
  const [submitting, setSubmitting] = useState(false);

  // Pure fetch: returns the data (or throws). setState happens only in
  // .then()/.catch() callbacks — calling setState synchronously inside an
  // effect body is a lint error (react-hooks/set-state-in-effect).
  const fetchInit = useCallback(async (): Promise<InitResponse> => {
    const res = await fetch('/api/init');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as InitResponse;
    if (data.type !== 'init') throw new Error('Unexpected response');
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchInit()
      .then((data) => {
        if (!cancelled) setInit({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error('Failed to init Daily Golem', err);
          setInit({
            status: 'error',
            message: 'Failed to load Daily Golem. Try again.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchInit]);

  // Retry from the error screen.
  const reload = useCallback(() => {
    setInit({ status: 'loading' });
    fetchInit()
      .then((data) => setInit({ status: 'ready', data }))
      .catch((err: unknown) => {
        console.error('Failed to init Daily Golem', err);
        setInit({
          status: 'error',
          message: 'Failed to load Daily Golem. Try again.',
        });
      });
  }, [fetchInit]);

  // Re-fetch init WITHOUT the loading flash (e.g. after a submit, so the
  // result screen shows the fresh leaderboard instead of the pre-fight one).
  const refresh = useCallback((): Promise<void> => {
    return fetchInit()
      .then((data) => {
        setInit({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        console.error('Failed to refresh Daily Golem', err);
      });
  }, [fetchInit]);

  const submitResult = useCallback(
    async (result: FightResult): Promise<SubmitResultResponse | null> => {
      setSubmitting(true);
      try {
        const res = await fetch('/api/result', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(result),
        });
        const data = (await res.json()) as SubmitResultResponse;
        if (data.type !== 'submit-result')
          throw new Error('Unexpected response');
        return data;
      } catch (err) {
        console.error('Failed to submit result', err);
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    []
  );

  return { init, reload, refresh, submitResult, submitting } as const;
};
