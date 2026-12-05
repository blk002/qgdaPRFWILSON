import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import {
  formatStopwatchHMS,
  computeElapsedSeconds,
  computeReviewCreditMinutes,
  readTodayReviewSeconds,
  writeTodayReviewSeconds,
} from '../lib/reviewSessionTimer';

export function useReviewSessionTimer({ todayDateStr, addStudyMinutes }) {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'paused'
  const [accumulatedSec, setAccumulatedSec] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState(null);
  const [tickMs, setTickMs] = useState(() => Date.now());
  const [completedInSession, setCompletedInSession] = useState(0);
  const [trackedDateStr, setTrackedDateStr] = useState(todayDateStr);
  const [todayBaseSeconds, setTodayBaseSeconds] = useState(() => readTodayReviewSeconds(todayDateStr));

  if (todayDateStr && trackedDateStr !== todayDateStr) {
    setTrackedDateStr(todayDateStr);
    setTodayBaseSeconds(readTodayReviewSeconds(todayDateStr));
  }

  const addStudyMinutesRef = useRef(addStudyMinutes);
  useEffect(() => {
    addStudyMinutesRef.current = addStudyMinutes;
  }, [addStudyMinutes]);

  const sessionRef = useRef({
    status: 'idle',
    accumulatedSec: 0,
    startedAtMs: null,
    flushedElapsedSec: 0,
    creditedMinutes: 0,
    sessionDateStr: todayDateStr || '',
    todayBaseSeconds: readTodayReviewSeconds(todayDateStr),
  });

  const flushMinutes = useCallback((totalElapsedSec, { flushRemainder = false } = {}) => {
    const refState = sessionRef.current;
    const unflushed = Math.max(0, totalElapsedSec - refState.flushedElapsedSec);
    const { creditedMinutes, remainingSeconds } = computeReviewCreditMinutes(unflushed, {
      flushRemainder,
      totalCreditedSoFar: refState.creditedMinutes,
    });

    if (creditedMinutes > 0 && typeof addStudyMinutesRef.current === 'function') {
      addStudyMinutesRef.current(creditedMinutes, refState.sessionDateStr || todayDateStr || null, {
        skipXp: true,
      });
      refState.creditedMinutes += creditedMinutes;
    }

    if (flushRemainder) {
      refState.flushedElapsedSec = totalElapsedSec;
    } else {
      refState.flushedElapsedSec = Math.max(0, totalElapsedSec - remainingSeconds);
    }

    return creditedMinutes;
  }, [todayDateStr]);

  useEffect(() => {
    if (status !== 'running' || !startedAtMs) return undefined;

    const syncTick = () => {
      setTickMs(Date.now());
    };

    const intervalId = setInterval(syncTick, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncTick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [status, startedAtMs]);

  useEffect(() => {
    return () => {
      const refState = sessionRef.current;
      if (refState.status === 'idle') return;
      const elapsed =
        refState.status === 'running'
          ? computeElapsedSeconds(refState.accumulatedSec, refState.startedAtMs, Date.now())
          : refState.accumulatedSec;
      const unflushed = Math.max(0, elapsed - refState.flushedElapsedSec);
      const { creditedMinutes } = computeReviewCreditMinutes(unflushed, {
        flushRemainder: true,
        totalCreditedSoFar: refState.creditedMinutes,
      });
      if (creditedMinutes > 0 && typeof addStudyMinutesRef.current === 'function') {
        addStudyMinutesRef.current(creditedMinutes, refState.sessionDateStr || null, {
          skipXp: true,
        });
      }
      if (refState.sessionDateStr && elapsed > 0) {
        writeTodayReviewSeconds(refState.sessionDateStr, refState.todayBaseSeconds + elapsed);
      }
    };
  }, []);

  const startSession = useCallback(() => {
    const now = Date.now();
    const baseSec = readTodayReviewSeconds(todayDateStr);
    sessionRef.current = {
      status: 'running',
      accumulatedSec: 0,
      startedAtMs: now,
      flushedElapsedSec: 0,
      creditedMinutes: 0,
      sessionDateStr: todayDateStr || '',
      todayBaseSeconds: baseSec,
    };
    setTodayBaseSeconds(baseSec);
    setAccumulatedSec(0);
    setStartedAtMs(now);
    setTickMs(now);
    setCompletedInSession(0);
    setStatus('running');
  }, [todayDateStr]);

  const pauseSession = useCallback(() => {
    const refState = sessionRef.current;
    if (refState.status !== 'running') return;
    const now = Date.now();
    const elapsed = computeElapsedSeconds(refState.accumulatedSec, refState.startedAtMs, now);
    refState.status = 'paused';
    refState.accumulatedSec = elapsed;
    refState.startedAtMs = null;

    flushMinutes(elapsed, { flushRemainder: false });
    if (refState.sessionDateStr) {
      writeTodayReviewSeconds(refState.sessionDateStr, refState.todayBaseSeconds + elapsed);
    }

    setAccumulatedSec(elapsed);
    setStartedAtMs(null);
    setStatus('paused');
  }, [flushMinutes]);

  const resumeSession = useCallback(() => {
    const refState = sessionRef.current;
    if (refState.status !== 'paused') return;
    const now = Date.now();
    refState.status = 'running';
    refState.startedAtMs = now;
    setStartedAtMs(now);
    setTickMs(now);
    setStatus('running');
  }, []);

  const stopSession = useCallback(({ completedAll = false, silent = false } = {}) => {
    const refState = sessionRef.current;
    if (refState.status === 'idle') return;
    const now = Date.now();
    const elapsed =
      refState.status === 'running'
        ? computeElapsedSeconds(refState.accumulatedSec, refState.startedAtMs, now)
        : refState.accumulatedSec;

    flushMinutes(elapsed, { flushRemainder: true });
    const totalCredited = refState.creditedMinutes;
    const nextTodayBase = refState.todayBaseSeconds + elapsed;

    if (refState.sessionDateStr) {
      writeTodayReviewSeconds(refState.sessionDateStr, nextTodayBase);
    }

    sessionRef.current = {
      status: 'idle',
      accumulatedSec: 0,
      startedAtMs: null,
      flushedElapsedSec: 0,
      creditedMinutes: 0,
      sessionDateStr: todayDateStr || '',
      todayBaseSeconds: nextTodayBase,
    };

    setTodayBaseSeconds(nextTodayBase);
    setAccumulatedSec(0);
    setStartedAtMs(null);
    setCompletedInSession(0);
    setStatus('idle');

    if (!silent) {
      const formatted = formatStopwatchHMS(elapsed);
      if (completedAll) {
        toast.success(
          totalCredited > 0
            ? `Revisão concluída em ${formatted} (+${totalCredited} min contabilizados).`
            : `Revisão concluída em ${formatted}.`
        );
      } else if (elapsed >= 5) {
        toast.info(
          totalCredited > 0
            ? `Revisão encerrada (${formatted} · +${totalCredited} min registrados).`
            : `Revisão encerrada (${formatted}).`
        );
      }
    }
  }, [flushMinutes, todayDateStr]);

  const recordCompletedItem = useCallback((remainingAfterThis) => {
    const refState = sessionRef.current;
    if (refState.status === 'idle') return;
    const now = Date.now();
    const elapsed =
      refState.status === 'running'
        ? computeElapsedSeconds(refState.accumulatedSec, refState.startedAtMs, now)
        : refState.accumulatedSec;

    setCompletedInSession((c) => c + 1);
    flushMinutes(elapsed, { flushRemainder: false });
    if (refState.sessionDateStr) {
      writeTodayReviewSeconds(refState.sessionDateStr, refState.todayBaseSeconds + elapsed);
    }

    if (Number(remainingAfterThis) <= 0) {
      stopSession({ completedAll: true });
    }
  }, [flushMinutes, stopSession]);

  const sessionElapsedSec =
    status === 'running'
      ? computeElapsedSeconds(accumulatedSec, startedAtMs, tickMs)
      : accumulatedSec;
  const todayTotalSec = todayBaseSeconds + sessionElapsedSec;

  return {
    status,
    isActive: status !== 'idle',
    isRunning: status === 'running',
    isPaused: status === 'paused',
    sessionElapsedSec,
    todayTotalSec,
    completedInSession,
    startSession,
    pauseSession,
    resumeSession,
    stopSession,
    recordCompletedItem,
  };
}
