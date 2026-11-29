import React, { useState, useMemo } from 'react';
import {
  Clock,
  Scale,
  Search,
  ArrowRight,
  Dices,
  BookOpen,
  AlertTriangle,
  Fingerprint,
  Scale as BiasIcon,
  Magnet,
  BrainCircuit
} from 'lucide-react';

export default function RaioXIntelligence({
  forgettingCurveRows,
  legalRadarList,
  selectedLegalDevice,
  decorebaRows,
  filteredDecorebaRows,
  decorebaCategory,
  setDecorebaCategory,
  decorebaSearch,
  setDecorebaSearch,
  trapFingerprint,
  choiceBiasReport,
  disguisedErrorClusters = [],
  onSendClusterToFsrs,
  onOpenNotebookWithFilter
}) {
  const [legalSearch, setLegalSearch] = useState('');

  const visibleLegalRadar = useMemo(() => {
    const q = legalSearch.trim().toLowerCase();
    if (!q) return legalRadarList;
    return legalRadarList.filter((dev) =>
      `${dev.label} ${dev.category} ${dev.subject || ''}`.toLowerCase().includes(q)
    );
  }, [legalRadarList, legalSearch]);

  const renderHeatCell = (b) => {
    if (!b || b.pct === null) {
      return (
        <span className="inline-flex items-center justify-center w-16 h-8 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-slate-400 dark:text-slate-600 font-mono text-xs">
          —
        </span>
      );
    }
    const tone =
      b.pct >= 80
        ? 'bg-emerald-500/18 text-emerald-800 dark:text-emerald-300'
        : b.pct >= 65
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
          : b.pct >= 50
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
            : 'bg-red-500/15 text-red-700 dark:text-red-300';

    return (
      <span
        className={`inline-flex flex-col items-center justify-center w-16 h-9 rounded-lg font-mono leading-none tabular-nums ${tone}`}
      >
        <span className="text-xs font-bold">{b.pct}%</span>
        <span className="text-[10px] opacity-75 mt-0.5">{b.total}q</span>
      </span>
    );
  };

  const trapTerms = Array.isArray(trapFingerprint?.terms) ? trapFingerprint.terms : [];
  const biasDisciplines = Array.isArray(choiceBiasReport?.disciplines) ? choiceBiasReport.disciplines : [];
  const biasGlobal = choiceBiasReport?.global || null;

  return (
    <div className="space-y-5">
      {/* #2 — DETECTOR DE VIÉS CERTO VS. ERRADO (RAIO-X DA INTUIÇÃO) */}
      <section
        data-testid="choice-bias-panel"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BiasIcon className="w-4 h-4 text-sky-500 shrink-0" />
              <span>Detector de Viés Certo vs. Errado · Raio-X da Intuição</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Mede se você marca Certo demais (otimista) ou Errado demais (paranoico), especialmente em dúvida ou chute.
            </p>
          </div>

          {biasGlobal && biasGlobal.total > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold">
                Marcou C: {biasGlobal.pctC}% ({biasGlobal.errorRateWhenC ?? 0}% erro)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25 font-semibold">
                Marcou E: {biasGlobal.pctE}% ({biasGlobal.errorRateWhenE ?? 0}% erro)
              </span>
            </div>
          )}
        </div>

        {!biasGlobal || biasGlobal.total === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Resolva questões estilo Certo/Errado para mapear seu viés de intuição por disciplina.
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Barra Global C vs E */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
                <span>CERTO ({biasGlobal.markedC}q · {biasGlobal.pctC}%)</span>
                <span>ERRADO ({biasGlobal.markedE}q · {biasGlobal.pctE}%)</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-red-500/35 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${biasGlobal.pctC}%` }}
                />
              </div>
            </div>

            {choiceBiasReport?.worstInsights?.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Alertas de Intuição Detectados:</span>
                </p>
                <ul className="space-y-0.5 pl-5 list-disc text-[11px]">
                  {choiceBiasReport.worstInsights.map((ins) => (
                    <li key={ins.subject}>{ins.headline}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {biasDisciplines.slice(0, 9).map((d) => {
                const badge =
                  d.biasDirection === 'otimista'
                    ? { label: 'Otimista (C+)', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' }
                    : d.biasDirection === 'paranoico'
                      ? { label: 'Paranoico (E+)', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' }
                      : { label: 'Equilibrado', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' };

                return (
                  <button
                    key={d.subject}
                    type="button"
                    onClick={() => onOpenNotebookWithFilter({ subject: d.subject, filterType: 'errors' })}
                    className="text-left p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-sky-400/60 transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {d.subject}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      {d.headline}
                    </p>

                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>C: {d.markedC}q ({d.errorRateWhenC ?? '—'}% err)</span>
                      <span>E: {d.markedE}q ({d.errorRateWhenE ?? '—'}% err)</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* #10 — AGRUPADOR DE "MESMO ERRO DISFARÇADO" */}
      <section
        data-testid="error-clusters-panel"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Magnet className="w-4 h-4 text-purple-500 shrink-0" />
              <span>Agrupador de &ldquo;Mesmo Erro Disfarçado&rdquo; ({disguisedErrorClusters.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Questões diferentes (anos/bancas distintos) onde você errou a mesma regra, artigo de lei ou fórmula.
            </p>
          </div>
        </div>

        {disguisedErrorClusters.length === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <Magnet className="w-8 h-8 mx-auto text-slate-400 opacity-60" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Nenhum erro recorrente disfarçado detectado ainda
            </p>
            <p>Quando você errar 2 ou mais questões diferentes cobrando o mesmo artigo/regra, elas aparecem agrupadas aqui.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {disguisedErrorClusters.slice(0, 12).map((cluster) => (
              <div
                key={cluster.id}
                data-testid={`error-cluster-card-${cluster.id}`}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30 font-mono text-[10px] font-black uppercase">
                      Erro repetido {cluster.errorCount}x
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-purple-500/12 text-purple-700 dark:text-purple-300 border border-purple-500/25 text-[10px] font-bold">
                      {cluster.matchLabel}
                    </span>
                    {cluster.yearsSpan && (
                      <span className="text-[11px] font-mono text-slate-400">
                        {cluster.yearsSpan}
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {cluster.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    {cluster.questions.map((cq) => (
                      <span
                        key={cq.id}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        title={cq.snippet}
                      >
                        {cq.id}{cq.ano ? ` (${cq.ano})` : ''}
                      </span>
                    ))}
                    {cluster.sharedKeywords?.length > 0 && (
                      <span className="text-slate-400 font-sans">
                        · {cluster.sharedKeywords.slice(0, 3).join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNotebookWithFilter({ errorCluster: cluster, filterType: 'errors' })
                    }
                    className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Ver cluster no Caderno</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  {typeof onSendClusterToFsrs === 'function' && (
                    <button
                      type="button"
                      onClick={() => onSendClusterToFsrs(cluster)}
                      className="h-8 px-3 rounded-lg bg-purple-600/15 hover:bg-purple-600/25 text-purple-700 dark:text-purple-300 border border-purple-500/30 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BrainCircuit className="w-3.5 h-3.5" />
                      <span>Enviar ao FSRS</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 0. IMPRESSÃO DIGITAL DA PEGADINHA CEBRASPE (#2) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Impressão Digital da Pegadinha Cebraspe ({trapTerms.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Termos restritivos, exceções e absolutos que mais derrubam seu desempenho. Termos com ≥50% de erro ativam o Radar ao vivo no Caveira.
            </p>
          </div>

          {trapFingerprint?.totalTrapQuestions > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold">
                Com pegadinha: {trapFingerprint.overallTrapErrorRate}% erro
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                Sem pegadinha: {trapFingerprint.overallNonTrapErrorRate}% erro
              </span>
              {trapFingerprint.trapPenaltyDelta > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25 font-bold">
                  +{trapFingerprint.trapPenaltyDelta}% impacto
                </span>
              )}
            </div>
          )}
        </div>

        {trapTerms.length === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
            <Fingerprint className="w-8 h-8 mx-auto text-slate-400 opacity-60" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Nenhum termo-gatilho mapeado ainda
            </p>
            <p>
              Resolva questões com palavras como &ldquo;exclusivamente&rdquo;, &ldquo;salvo&rdquo;, &ldquo;vedado&rdquo; ou &ldquo;prescindível&rdquo; para montar sua assinatura de erro.
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {trapTerms.slice(0, 12).map((term) => {
              const riskMeta =
                term.riskLevel === 'critico'
                  ? { label: 'Crítico', cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30', bar: 'bg-red-500' }
                  : term.riskLevel === 'alerta'
                    ? { label: 'Alerta', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30', bar: 'bg-amber-500' }
                    : term.riskLevel === 'monitorando'
                      ? { label: 'Monitorando', cls: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25', bar: 'bg-sky-500' }
                      : { label: 'Dominado', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25', bar: 'bg-emerald-500' };

              return (
                <button
                  key={term.id}
                  type="button"
                  onClick={() =>
                    onOpenNotebookWithFilter({
                      trapTerm: term,
                      filterType: term.errors > 0 ? 'errors' : 'all'
                    })
                  }
                  className="text-left p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-amber-400/60 hover:bg-amber-50/30 dark:hover:bg-slate-800/50 transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white block truncate">
                        &ldquo;{term.label}&rdquo;
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {term.category}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase shrink-0 ${riskMeta.cls}`}>
                      {riskMeta.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {term.errorRate}% erro
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {term.errors}E / {term.total}q
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${riskMeta.bar}`}
                        style={{ width: `${Math.max(term.errors > 0 ? 12 : 100, term.errorRate)}%` }}
                      />
                    </div>
                  </div>

                  {term.subjects.length > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {term.subjects.slice(0, 2).join(' · ')}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 1. SPLIT PRINCIPAL: RADAR DE LEI SECA + TABELA DECOREBA PRF */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
        {/* Esquerda: Radar de Lei Seca */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Scale className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Radar de Lei Seca ({legalRadarList.length})</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Artigos, leis, súmulas e resoluções CONTRAN mais cobrados. Clique para revisar no Caderno.
                </p>
              </div>
            </div>

            {legalRadarList.length > 5 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={legalSearch}
                  onChange={(e) => setLegalSearch(e.target.value)}
                  placeholder="Buscar artigo, lei, CTB, CONTRAN..."
                  className="w-full h-8 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg pl-8 pr-3 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-sky-500"
                />
              </div>
            )}
          </div>

          {visibleLegalRadar.length === 0 ? (
            <div className="my-auto py-14 px-6 text-center text-slate-500 dark:text-slate-400 text-xs space-y-1.5">
              <Scale className="w-8 h-8 mx-auto text-slate-400 opacity-60" />
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                Nenhum dispositivo legal encontrado
              </p>
              <p>Artigos, leis e resoluções citados nas questões aparecem aqui automaticamente.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[480px] overflow-y-auto custom-scrollbar">
              {visibleLegalRadar.slice(0, 30).map((dev, idx) => {
                const isSelected = selectedLegalDevice?.key === dev.key;
                const errorPct = dev.total > 0 ? Math.round((dev.errors / dev.total) * 100) : 0;
                return (
                  <button
                    key={dev.key}
                    type="button"
                    onClick={() => onOpenNotebookWithFilter({ legalDevice: dev })}
                    className={`w-full px-4 sm:px-5 py-3 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-amber-50/80 dark:bg-amber-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="font-mono text-xs font-bold text-slate-400 w-5 shrink-0 tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 block truncate">
                          {dev.label}
                        </span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {dev.category} · {dev.total}{' '}
                            {dev.total === 1 ? 'questão' : 'questões'}
                          </span>
                          <div className="hidden sm:block w-16 h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={
                                dev.errors > 0 ? 'h-full bg-red-500' : 'h-full bg-emerald-500'
                              }
                              style={{ width: `${dev.errors > 0 ? Math.max(15, errorPct) : 100}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-xs font-mono font-bold tabular-nums">
                      <span
                        className={
                          dev.errors > 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        {dev.errors > 0
                          ? `${dev.errors} ${dev.errors === 1 ? 'erro' : 'erros'}`
                          : '100%'}
                      </span>
                      {dev.guessesOrDoubts > 0 && (
                        <span
                          className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5"
                          title="Respondida com dúvida ou chute"
                        >
                          <Dices className="w-3 h-3" />
                          {dev.guessesOrDoubts}
                        </span>
                      )}
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Direita: Tabela Decoreba PRF */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-500 shrink-0" />
                <span>Tabela Decoreba PRF ({decorebaRows.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Prazos, multas e penas extraídos automaticamente dos seus enunciados, comentários e bizus.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                {['Todos', 'Prazo', 'Multa/CTB', 'Pena'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDecorebaCategory(cat)}
                    className={`h-7 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      decorebaCategory === cat
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={decorebaSearch}
                  onChange={(e) => setDecorebaSearch(e.target.value)}
                  placeholder="Filtrar prazo ou valor..."
                  className="w-full h-8 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg pl-8 pr-2.5 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {filteredDecorebaRows.length === 0 ? (
            <div className="my-auto py-14 px-6 text-center text-slate-500 dark:text-slate-400 text-xs">
              Nenhum prazo, multa ou pena encontrado neste filtro.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[480px] overflow-y-auto custom-scrollbar">
              {filteredDecorebaRows.map((row) => (
                <div
                  key={row.id}
                  className="px-4 sm:px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                        {row.highlight}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {row.category}
                      </span>
                      <span className="text-slate-400">
                        {row.subject} ({row.sourceLabel})
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-snug">{row.snippet}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNotebookWithFilter({ searchQuery: row.questionId, filterType: 'all' })
                    }
                    className="shrink-0 text-sky-600 dark:text-sky-400 hover:underline font-mono text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 self-start sm:self-center"
                  >
                    <span>{row.questionId}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 2. HEATMAP DA CURVA DE ESQUECIMENTO REAL */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500 shrink-0" />
              <span>Retenção no Tempo (Curva de Esquecimento)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Compare seu desempenho recente (0–7d) com questões antigas (16–30d / 30d+). Quedas sinalizam revisão urgente.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/60" /> ≥65%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/60" /> 50–64%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-500/60" /> &lt;50%
            </span>
          </div>
        </div>

        {forgettingCurveRows.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
            <Clock className="w-8 h-8 mx-auto text-slate-400 opacity-60" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Ainda não há janelas temporais suficientes
            </p>
            <p>Resolva questões ao longo dos dias para visualizar o decaimento de retenção.</p>
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[620px]">
              <thead className="bg-slate-50/70 dark:bg-slate-950/40 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pl-5 pr-3">Disciplina</th>
                  <th className="py-2.5 px-2 text-center">0–7d</th>
                  <th className="py-2.5 px-2 text-center">8–15d</th>
                  <th className="py-2.5 px-2 text-center">16–30d</th>
                  <th className="py-2.5 px-2 text-center">30d+</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Tendência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {forgettingCurveRows.map((row) => (
                  <tr
                    key={row.discipline}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-2.5 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNotebookWithFilter({ subject: row.discipline, filterType: 'all' })
                        }
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 text-left cursor-pointer"
                      >
                        {row.discipline}
                      </button>
                    </td>
                    <td className="py-2.5 px-2 text-center">{renderHeatCell(row.buckets.b0_7)}</td>
                    <td className="py-2.5 px-2 text-center">{renderHeatCell(row.buckets.b8_15)}</td>
                    <td className="py-2.5 px-2 text-center">{renderHeatCell(row.buckets.b16_30)}</td>
                    <td className="py-2.5 px-2 text-center">{renderHeatCell(row.buckets.b30p)}</td>
                    <td className="py-2.5 pl-2 pr-5 text-right font-mono font-bold tabular-nums">
                      {row.decayDelta === null ? (
                        <span className="text-slate-400">—</span>
                      ) : row.decayDelta < -5 ? (
                        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {row.decayDelta}% ↓
                        </span>
                      ) : row.decayDelta > 5 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{row.decayDelta}% ↑
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400 font-medium">
                          Estável
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
