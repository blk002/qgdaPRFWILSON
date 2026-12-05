import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Database,
  Cloud,
} from 'lucide-react';
import {
  getInstalledExtensionInfo,
  isExtensionVersionAtLeast,
  requestExtensionHealth,
  requestExtensionForceSync,
} from '../hooks/useExtensionBridge';
import { getLocalStorageBudgetStats } from '../lib/localWebDb';
import { getNormalizedSyncStatus } from '../lib/normalizedCloudSync';
import { toast } from 'sonner';

const RECOMMENDED_EXT_VERSION = [3, 9, 10];

function formatRelativeTime(ts) {
  if (!ts) return '—';
  const ms = typeof ts === 'number' ? ts : Date.parse(String(ts));
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return `há ${diffSec}s`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin}m`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `há ${diffH}h`;
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export default function ExtensionHealthPanel({ compact = false }) {
  const [checking, setChecking] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [bridgeInfo, setBridgeInfo] = useState(() => getInstalledExtensionInfo());
  const [extHealth, setExtHealth] = useState(null);
  const [storageStats, setStorageStats] = useState(null);
  const [normStatus, setNormStatus] = useState(() => getNormalizedSyncStatus());

  const runDiagnostics = useCallback(async () => {
    setChecking(true);
    try {
      const info = getInstalledExtensionInfo();
      setBridgeInfo(info);
      setNormStatus(getNormalizedSyncStatus());
      const [healthRes, budget] = await Promise.all([
        info.installed ? requestExtensionHealth() : Promise.resolve(null),
        getLocalStorageBudgetStats(),
      ]);
      if (healthRes?.ok && healthRes.health) {
        setExtHealth(healthRes.health);
      } else {
        setExtHealth(null);
      }
      setStorageStats(budget);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runDiagnostics();
  }, [runDiagnostics]);

  const handleForceSync = async () => {
    setSyncingNow(true);
    try {
      const res = await requestExtensionForceSync();
      if (res?.ok) {
        toast.success('Sincronização da extensão concluída.');
        await runDiagnostics();
      } else {
        toast.error('Não foi possível sincronizar a extensão agora.');
      }
    } finally {
      setSyncingNow(false);
    }
  };

  const installed = Boolean(bridgeInfo?.installed);
  const extVersion = extHealth?.version || bridgeInfo?.version || '';
  const isVersionCurrent = installed && isExtensionVersionAtLeast(extVersion, RECOMMENDED_EXT_VERSION);
  const outboxPending = Number(extHealth?.outboxPendingCount) || 0;
  const hasAttention =
    installed &&
    (!isVersionCurrent ||
      outboxPending > 0 ||
      (extHealth && !extHealth.hasCloudAuth));

  const statusBadge = !installed
    ? {
        label: 'Extensão não detectada',
        tone: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/25',
        Icon: XCircle,
      }
    : hasAttention
      ? {
          label: !isVersionCurrent ? `Atualizar p/ v3.9.10` : 'Atenção',
          tone: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25',
          Icon: AlertTriangle,
        }
      : {
          label: 'Saudável',
          tone: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
          Icon: CheckCircle2,
        };

  const StatusIcon = statusBadge.Icon;

  if (compact) {
    return (
      <div
        data-testid="extension-health-panel"
        className="px-4 sm:px-6 py-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-950/25 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold border ${statusBadge.tone}`}>
            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Saúde da extensão: {statusBadge.label}</span>
          </span>
          {installed && (
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              v{extVersion || '?'}
              {extHealth?.lastCapturedAt ? ` · Última captura ${formatRelativeTime(extHealth.lastCapturedAt)}` : ''}
              {outboxPending > 0 ? ` · ${outboxPending} pendente(s)` : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={runDiagnostics}
          disabled={checking}
          className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
          <span>Verificar</span>
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid="extension-health-panel"
      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Activity className="w-4 h-4 text-sky-500 shrink-0" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Saúde da Extensão & Armazenamento
            </h2>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadge.tone}`}>
              <StatusIcon className="w-3 h-3 shrink-0" />
              <span>{statusBadge.label}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Diagnóstico da ponte com o Projeto Caveira, banco local IndexedDB e tabelas incrementais do Supabase.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={runDiagnostics}
            disabled={checking}
            className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>Verificar agora</span>
          </button>

          {installed && (
            <button
              type="button"
              onClick={handleForceSync}
              disabled={syncingNow}
              className="h-9 px-3 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Cloud className={`w-3.5 h-3.5 ${syncingNow ? 'animate-pulse' : ''}`} />
              <span>{syncingNow ? 'Sincronizando...' : 'Forçar sync'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Versão da extensão</span>
          <p className="font-mono font-bold text-slate-900 dark:text-white">
            {installed ? `v${extVersion || '?'}` : 'Não instalada'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Recomendada: v3.9.10
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Captura & Fila Outbox</span>
          <p className="font-mono font-bold text-slate-900 dark:text-white">
            {extHealth ? `${extHealth.totalIndexedDbQuestions} questões` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {extHealth
              ? `Última captura: ${formatRelativeTime(extHealth.lastCapturedAt)} · Outbox: ${outboxPending}`
              : 'Abra o QG com a extensão ativa'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <Database className="w-3 h-3 text-sky-500" />
            <span>Cache Web Local</span>
          </span>
          <p className="font-mono font-bold text-slate-900 dark:text-white">
            {storageStats?.engine || 'IndexedDB (Dexie)'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {storageStats
              ? `${storageStats.idbQuestionCount} no IDB · localStorage ${storageStats.localStoragePctOf5MB}% de 5MB`
              : 'Calculando uso...'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Sync Supabase</span>
          <p className="font-mono font-bold text-slate-900 dark:text-white">
            {normStatus.mode === 'normalized'
              ? 'Tabelas normalizadas'
              : normStatus.mode === 'partial'
                ? 'Híbrido parcial'
                : 'Fallback JSONB'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {extHealth
              ? `Token extensão: ${extHealth.hasCloudAuth ? 'Ativo' : 'Ausente'}`
              : 'Modo econômico ativo'}
          </p>
        </div>
      </div>
    </section>
  );
}
