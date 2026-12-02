import React, { useState, useMemo } from 'react';
import { toast } from 'sonner';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { isFullSimuladoRecord } from '../../lib/simuladoTopicsAnalytics';
import {
  getInstalledExtensionInfo,
  isExtensionVersionAtLeast,
  requestCaveiraSimuladoTeams,
  requestSimuladoTopicsSync,
} from '../../hooks/useExtensionBridge';

function formatSyncTimestamp(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function SimuladoTopicsSyncBar({ compact = false, onSyncComplete }) {
  const simuladoTopicsIntel = useStore((s) => s.simuladoTopicsIntel);
  const setSimuladoTopicsIntel = useStore((s) => s.setSimuladoTopicsIntel);
  const importCaveiraSimulados = useStore((s) => s.importCaveiraSimulados);

  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);
  const [showTeamsPanel, setShowTeamsPanel] = useState(false);
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [availableTeams, setAvailableTeams] = useState([]);
  const [selectedTeamIds, setSelectedTeamIds] = useState([]);
  const [forceRefresh, setForceRefresh] = useState(false);

  const extInfo = getInstalledExtensionInfo();
  const hasMinExt = extInfo.installed && isExtensionVersionAtLeast(extInfo.version, [3, 9, 0]);
  const hasSubtopicsExt = extInfo.installed && isExtensionVersionAtLeast(extInfo.version, [3, 9, 2]);

  const stats = useMemo(() => {
    const exams = Object.values(simuladoTopicsIntel?.exams || {}).filter(isFullSimuladoRecord);
    const resolved = exams.filter((e) => e && e.resolved).length;
    const unresolved = exams.filter((e) => e && !e.resolved).length;
    const missingSubtopicsCount = exams.filter(
      (e) =>
        e &&
        !e.resolved &&
        (!Array.isArray(e.subtopicTuples) || e.subtopicTuples.length === 0) &&
        (!Array.isArray(e.subtopics) || e.subtopics.length === 0)
    ).length;
    const teams = Array.isArray(simuladoTopicsIntel?.teams) ? simuladoTopicsIntel.teams : [];
    const teamsSummaryText =
      teams.length > 4
        ? `${teams.slice(0, 3).map((t) => t.teamName).join(' · ')} +${teams.length - 3} turmas`
        : teams.map((t) => t.teamName).join(' · ');
    return {
      total: exams.length,
      resolved,
      unresolved,
      missingSubtopicsCount,
      teams,
      teamsSummaryText,
      teamsFullText: teams.map((t) => t.teamName).join(' · '),
      syncedAtLabel: formatSyncTimestamp(simuladoTopicsIntel?.syncedAt),
    };
  }, [simuladoTopicsIntel]);

  const handleToggleTeamsPanel = async () => {
    const next = !showTeamsPanel;
    setShowTeamsPanel(next);
    if (!next || availableTeams.length > 0 || loadingTeams) return;

    setLoadingTeams(true);
    const resp = await requestCaveiraSimuladoTeams();
    setLoadingTeams(false);
    if (resp?.ok) {
      const list = resp.prfTeams?.length > 0 ? resp.prfTeams : resp.teams || [];
      setAvailableTeams(list);
      if (selectedTeamIds.length === 0) {
        const syncedIds = stats.teams.map((t) => Number(t.teamId)).filter(Boolean);
        setSelectedTeamIds(syncedIds.length > 0 ? syncedIds : list.slice(0, 3).map((t) => t.id));
      }
    } else if (resp?.error) {
      toast.error(resp.error);
    }
  };

  const toggleTeamId = (id) => {
    setSelectedTeamIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSync = async () => {
    if (syncing) return;
    setErrorBanner(null);

    if (!extInfo.installed) {
      setErrorBanner({
        type: 'ext',
        message: 'Extensão QG da PRF não detectada nesta aba. Instale ou ative a extensão para sincronizar.',
      });
      return;
    }
    if (!hasMinExt) {
      setErrorBanner({
        type: 'ext_ver',
        message: `Extensão detectada (v${extInfo.version || '?'}). Recarregue a pasta "extensao PC" para v3.9.0 em chrome://extensions e recarregue esta página.`,
      });
      return;
    }

    const existingExams = Object.values(simuladoTopicsIntel?.exams || {});
    const cachedResolvedExamIds = forceRefresh
      ? []
      : existingExams.filter((e) => e?.resolved && e.examId).map((e) => e.examId);
    const cachedUnresolvedExamIds = forceRefresh
      ? []
      : existingExams
          .filter(
            (e) =>
              !e?.resolved &&
              e.examId &&
              ((Array.isArray(e.subtopicTuples) && e.subtopicTuples.length > 0) ||
                (Array.isArray(e.subtopics) && e.subtopics.length > 0))
          )
          .map((e) => e.examId);

    setSyncing(true);
    setProgress({ phase: 'teams', current: 0, total: 1, label: 'Conectando ao Projeto Caveira...' });

    const res = await requestSimuladoTopicsSync(
      {
        teamIds: selectedTeamIds,
        includeUnresolved: true,
        includeDetailedSubtopics: true,
        forceRefresh,
        cachedResolvedExamIds,
        cachedUnresolvedExamIds,
      },
      {
        onProgress: (p) => setProgress(p),
      }
    );

    setSyncing(false);
    setProgress(null);

    if (!res || !res.ok) {
      const msg = res?.error || 'Não foi possível sincronizar os assuntos dos simulados.';
      setErrorBanner({
        type: res?.code || 'error',
        message: msg,
      });
      toast.error(msg);
      return;
    }

    if (Array.isArray(res.resolvedSimulados) && res.resolvedSimulados.length > 0) {
      importCaveiraSimulados?.(res.resolvedSimulados);
    }
    setSimuladoTopicsIntel?.({
      version: res.version || 2,
      syncedAt: res.syncedAt,
      teams: res.teamsSummary || [],
      subtopicCatalog: res.subtopicCatalog || {},
      exams: res.exams || {},
    });
    setForceRefresh(false);

    const fetched = Number(res.stats?.fetchedExams) || 0;
    const skipped = Number(res.stats?.skippedCached) || 0;
    const totalRes = Number(res.stats?.resolvedCount) || 0;
    const totalUnres = Number(res.stats?.unresolvedCount) || 0;

    if (fetched > 0) {
      toast.success(
        `Assuntos sincronizados: ${fetched} simulado(s) atualizados (${totalRes} feitos · ${totalUnres} não feitos).`
      );
    } else if (skipped > 0) {
      toast.info(`Todos os ${skipped} simulado(s) já estavam sincronizados.`);
    } else {
      toast.info('Nenhum simulado novo encontrado nas turmas selecionadas.');
    }

    if (typeof onSyncComplete === 'function') onSyncComplete(res);
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleSync}
        disabled={syncing}
        title="Puxar assuntos e subassuntos de todos os simulados (feitos e não feitos) do Caveira"
        className="h-9 px-3 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
        <span>
          {syncing
            ? progress?.total > 0
              ? `Sincronizando (${progress.current}/${progress.total})...`
              : 'Sincronizando...'
            : stats.total > 0
              ? `Atualizar Assuntos (${stats.total})`
              : 'Sincronizar Assuntos'}
        </span>
      </button>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Sincronização de Assuntos (Projeto Caveira)
              </h3>
              {stats.total > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                  <CheckCircle2 className="w-3 h-3" />
                  {stats.resolved} feitos · {stats.unresolved} não feitos
                </span>
              )}
            </div>
            <p
              className="text-xs text-slate-500 dark:text-slate-400 mt-0.5"
              title={stats.total > 0 ? stats.teamsFullText : undefined}
            >
              {stats.total > 0
                ? `${stats.teamsSummaryText}${stats.syncedAtLabel ? ` · Atualizado em ${stats.syncedAtLabel}` : ''}`
                : 'Puxa automaticamente os assuntos dos simulados completos (120q) já feitos e dos liberados ainda não feitos (mini-simulados ignorados).'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleToggleTeamsPanel}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Turmas PRF</span>
            {showTeamsPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Sincronizando...' : stats.total > 0 ? 'Sincronizar Agora' : 'Puxar Assuntos do Caveira'}</span>
          </button>
        </div>
      </div>

      {stats.missingSubtopicsCount > 0 && !syncing && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
          <span>
            <strong>{stats.missingSubtopicsCount}</strong> simulado(s) não feito(s) ainda sem subassuntos detalhados
            {!hasSubtopicsExt
              ? ' — recarregue a extensão para v3.9.2 em chrome://extensions e clique em Sincronizar Agora.'
              : ' — clique em Sincronizar Agora para detalhar 100% dos subassuntos.'}
          </span>
        </div>
      )}

      {syncing && progress && (
        <div className="flex flex-col gap-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
            <span className="truncate pr-2">{progress.label || 'Processando...'}</span>
            {progress.total > 0 && (
              <span className="font-mono font-semibold tabular-nums shrink-0">
                {progress.current}/{progress.total}
              </span>
            )}
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-500 rounded-full transition-all duration-200"
              style={{
                width: `${
                  progress.total > 0
                    ? Math.max(6, Math.min(100, Math.round((progress.current / progress.total) * 100)))
                    : 20
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {showTeamsPanel && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Selecione as turmas para mapear:
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
              />
              <span>Forçar atualização completa (ignorar cache)</span>
            </label>
          </div>

          {loadingTeams ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Carregando turmas do Caveira...</p>
          ) : availableTeams.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {availableTeams.map((t) => {
                const active = selectedTeamIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTeamId(t.id)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                    }`}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Por padrão, o QG puxa automaticamente as 3 turmas PRF mais recentes + todas as turmas PRF com simulados já resolvidos.
            </p>
          )}
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{errorBanner.message}</span>
          </div>
          {errorBanner.type === 'CAVEIRA_AUTH_REQUIRED' && (
            <a
              href="https://app.caveira.com/home"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 font-semibold underline hover:text-amber-900 dark:hover:text-amber-100"
            >
              Abrir Caveira <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
