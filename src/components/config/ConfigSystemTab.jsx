import React from 'react';
import { toast } from 'sonner';
import {
  Cloud,
  RefreshCw,
  History,
  Save,
  RotateCcw,
  Trash2,
  Download,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { useStore, getCleanInitialState, PERSISTED_KEYS } from '../../store/useStore';
import { formatBackupReasonLabel } from '../../lib/backupManager';
import { persistLocalCaveiraQuestions } from '../../lib/localWebDb';
import { APP_VERSION } from '../../version';
import ExtensionHealthPanel from '../ExtensionHealthPanel';

const formatSnapshotTimestamp = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function ConfigSystemTab({
  user,
  cloudSyncError,
  lastSyncedAt,
  saveToCloud,
  isSavingToCloud,
  createLocalRestorePoint,
  restorePoints,
  setRestoreVersion,
  isRestoringPoint,
  setIsRestoringPoint,
  restoreFromLocalPoint,
  deleteLocalRestorePoint,
  setGlobalModal,
  handleForceUpdate,
  setShowResetModal,
  executeTotalWipe,
}) {
  return (
    <div className="space-y-6">
      {/* Status da nuvem */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Cloud className={`w-5 h-5 shrink-0 mt-0.5 ${cloudSyncError ? 'text-amber-500' : 'text-sky-500'}`} />
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Sincronização na nuvem
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user
                ? cloudSyncError
                  ? cloudSyncError
                  : lastSyncedAt
                    ? `Última sincronização em ${formatSnapshotTimestamp(lastSyncedAt)} (${user.email})`
                    : `Conectado como ${user.email}`
                : 'Modo local ativo. Faça login para sincronizar entre dispositivos.'}
            </p>
          </div>
        </div>
        {user && (
          <button
            type="button"
            disabled={isSavingToCloud}
            onClick={async () => {
              const ok = await saveToCloud?.();
              if (ok) toast.success('Dados sincronizados com a nuvem.');
              else toast.error('Não foi possível sincronizar agora.');
            }}
            className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSavingToCloud ? 'animate-spin' : ''}`} />
            <span>{isSavingToCloud ? 'Sincronizando...' : 'Sincronizar agora'}</span>
          </button>
        )}
      </section>

      {/* Painel de Saúde da Extensão & Armazenamento */}
      <ExtensionHealthPanel />

      {/* Pontos de Restauração Automáticos */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-sky-500" />
              <span>Pontos de restauração locais</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Snapshots salvos automaticamente antes de ações destrutivas (reset, exclusão de matéria ou importação). Mantém até 8 versões recentes neste navegador.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const created = createLocalRestorePoint?.('manual', 'Ponto manual');
              if (created) {
                setRestoreVersion((v) => v + 1);
                toast.success('Ponto de restauração criado.');
              } else {
                toast.error('Nenhum dado para salvar no momento.');
              }
            }}
            className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Criar ponto agora</span>
          </button>
        </div>

        {restorePoints.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhum ponto de restauração salvo ainda. Clique em &quot;Criar ponto agora&quot; ou faça alterações para gerar snapshots automáticos.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {restorePoints.map((pt) => (
              <div key={pt.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {pt.label || formatBackupReasonLabel(pt.reason)}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                      {formatSnapshotTimestamp(pt.timestamp)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {pt.summary?.subjectsCount || 0} matérias · {pt.summary?.completedLessons || 0} aulas concluídas · {pt.summary?.reviewsCount || 0} revisões · {(pt.summary?.xp || 0).toLocaleString()} XP
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isRestoringPoint}
                    onClick={() => {
                      setGlobalModal({
                        title: 'Restaurar ponto salvo?',
                        message: `Seus dados atuais serão substituídos pelo snapshot de ${formatSnapshotTimestamp(pt.timestamp)}. Um ponto de segurança do estado atual será criado automaticamente antes.`,
                        onConfirm: async () => {
                          setIsRestoringPoint(true);
                          try {
                            const res = await restoreFromLocalPoint?.(pt.id);
                            if (res === true || res?.ok) {
                              setRestoreVersion((v) => v + 1);
                              toast.success('Ponto restaurado com sucesso.');
                            } else {
                              toast.error(res?.error || 'Não foi possível restaurar este ponto.');
                            }
                          } finally {
                            setIsRestoringPoint(false);
                          }
                        },
                      });
                    }}
                    className="h-8 px-3 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteLocalRestorePoint?.(pt.id);
                      setRestoreVersion((v) => v + 1);
                      toast.success('Ponto removido.');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Excluir ponto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Exportar / Importar Backup */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Exportar e importar backup (.json)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Salve uma cópia completa dos seus dados para guardar ou restaurar em outro computador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const state = useStore.getState();
              const dataToExport = {};
              PERSISTED_KEYS.forEach((k) => { if (state[k] !== undefined) dataToExport[k] = state[k]; });
              const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `qg_prf_backup_${new Date().toISOString().split('T')[0]}.json`;
              a.click();
              URL.revokeObjectURL(url);
              toast.success('Backup exportado.');
            }}
            className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar (.json)</span>
          </button>

          <label className="h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 dark:bg-slate-850 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar (.json)</span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async (event) => {
                  try {
                    const content = event.target.result;
                    const parsed = JSON.parse(content);

                    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
                      throw new Error('formato inválido');
                    }
                    if (!PERSISTED_KEYS.some((k) => parsed[k] !== undefined)) {
                      throw new Error('backup sem dados reconhecíveis');
                    }

                    createLocalRestorePoint?.('pre_import_backup', `Antes de importar ${file.name}`);

                    const merged = { ...getCleanInitialState() };
                    PERSISTED_KEYS.forEach((k) => { if (parsed[k] !== undefined) merged[k] = parsed[k]; });

                    if (merged.calendarDate) merged.calendarDate = new Date(merged.calendarDate);
                    if (merged.reviewCalendarDate) merged.reviewCalendarDate = new Date(merged.reviewCalendarDate);

                    useStore.setState(merged);
                    useStore.getState().syncDayRollover?.();
                    useStore.getState().syncAndRepairCaveiraReviews?.();
                    persistLocalCaveiraQuestions(merged.caveiraQuestions || [], user?.id || null);
                    await useStore.getState().saveToCloud();
                    setRestoreVersion((v) => v + 1);
                    toast.success('Backup restaurado com sucesso.');
                  } catch {
                    toast.error('Arquivo de backup inválido.');
                  }
                };
                reader.readAsText(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </section>

      {/* Versão e cache */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Versão do aplicativo
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {APP_VERSION}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Caso uma atualização recente não carregue automaticamente, limpe o cache local do navegador.
          </p>
        </div>
        <button
          type="button"
          onClick={handleForceUpdate}
          className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Limpar cache e recarregar</span>
        </button>
      </section>

      {/* Zona de perigo */}
      <section className="bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>Zona de perigo</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Escolha exatamente quais módulos deseja zerar (aulas assistidas, ciclo, Raio-X, revisões FSRS, carreira ou disciplinas). Um ponto de restauração local é salvo automaticamente antes de qualquer reset.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset seletivo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setGlobalModal({
                title: 'Zerar todos os dados?',
                message: 'Isto apagará todas as matérias, assuntos, histórico, moedas e progresso da nuvem. Um ponto de restauração local será preservado caso precise recuperar.',
                onConfirm: () => {
                  executeTotalWipe();
                  toast.error('Sistema zerado.');
                },
              });
            }}
            className="h-9 px-4 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold transition-colors cursor-pointer"
          >
            Zerar tudo agora
          </button>
        </div>
      </section>
    </div>
  );
}
