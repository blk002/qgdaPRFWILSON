import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  Flame,
  HelpCircle,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { aggregateSimuladoTopics } from '../../lib/simuladoTopicsAnalytics';
import { triggerCaveiraPractice } from '../../hooks/useExtensionBridge';
import { getBlockShortCode } from './simuladoUtils';
import SimuladoTopicsSyncBar from './SimuladoTopicsSyncBar';

const STATUS_BADGE = {
  ponto_cego: {
    label: 'Ponto Cego',
    cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70',
  },
  critico: {
    label: 'Crítico',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  },
  fragil: {
    label: 'Acerto Frágil',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  },
  nao_testado: {
    label: 'Não testado',
    cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  dominado: {
    label: 'Dominado',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
};

export default function SimuladoTopTopicsPerformance() {
  const simuladoTopicsIntel = useStore((s) => s.simuladoTopicsIntel);
  const caveiraQuestions = useStore((s) => s.caveiraQuestions);
  const subjects = useStore((s) => s.subjects);
  const startPracticeMission = useStore((s) => s.startPracticeMission);
  const createFsrsCardFromSimuladoTopic = useStore((s) => s.createFsrsCardFromSimuladoTopic);

  const [blockFilter, setBlockFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('incidence'); // 'incidence' | 'net_lost' | 'worst_pct' | 'blind_spot'
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);
  const [openAppearancesKey, setOpenAppearancesKey] = useState(null);
  const [appearancesFilter, setAppearancesFilter] = useState('all');
  const [subtopicViewMode, setSubtopicViewMode] = useState('grouped'); // 'grouped' | 'exact'
  const [visibleLimit, setVisibleLimit] = useState(30);

  const { topics, summary } = useMemo(
    () =>
      aggregateSimuladoTopics(simuladoTopicsIntel, {
        examType: 'full',
        resolvedFilter: 'all',
        blockFilter,
        subjectFilter,
        search,
        caveiraQuestions,
        subjects,
      }),
    [simuladoTopicsIntel, blockFilter, subjectFilter, search, caveiraQuestions, subjects]
  );

  const filteredAndSorted = useMemo(() => {
    const list = topics.filter((t) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'critical_all') {
        return t.tacticalStatus === 'critico' || t.tacticalStatus === 'ponto_cego';
      }
      return t.tacticalStatus === statusFilter;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'net_lost') {
        return b.netLostPoints - a.netLostPoints || b.totalQuestionsAll - a.totalQuestionsAll;
      }
      if (sortBy === 'worst_pct') {
        const pA = a.pct === null ? 999 : a.pct;
        const pB = b.pct === null ? 999 : b.pct;
        return pA - pB || b.totalQuestionsAll - a.totalQuestionsAll;
      }
      if (sortBy === 'blind_spot') {
        return b.blindSpotErrors - a.blindSpotErrors || b.fragileHits - a.fragileHits || b.totalQuestionsAll - a.totalQuestionsAll;
      }
      // 'incidence'
      return b.totalQuestionsAll - a.totalQuestionsAll || b.examsCount - a.examsCount;
    });
  }, [topics, statusFilter, sortBy]);

  const visibleRows = filteredAndSorted.slice(0, visibleLimit);
  const topSum = summary.topTopicsSummary;
  const gAss = summary.globalAssurance;

  const handlePracticeInQg = (topicItem) => {
    const subNames = (topicItem.subtopics || []).map((s) => s.name).filter(Boolean);
    startPracticeMission?.({
      type: 'free_practice',
      title: topicItem.name,
      subjectName: topicItem.subjectName,
      topicName: topicItem.name,
      subtopics: subNames,
      targetCount: 10,
      curatedBeginnerMode: false,
      mode: 'in_qg',
    });
  };

  const handleOpenInCaveira = (topicItem) => {
    const subNames = (topicItem.subtopics || []).map((s) => s.name).filter(Boolean);
    triggerCaveiraPractice(topicItem.subjectName, [], topicItem.name, subNames);
  };

  const handleSendToFsrs = (topicItem) => {
    createFsrsCardFromSimuladoTopic?.({
      subjectName: topicItem.subjectName,
      topicName: topicItem.name,
      subtopics: topicItem.subtopics,
      stats: topicItem,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <SimuladoTopicsSyncBar />

      {summary.totalExams === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center flex flex-col items-center gap-2.5">
          <Target className="w-8 h-8 text-sky-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Nenhum assunto de simulado indexado ainda
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg">
            Clique em <strong>Puxar Assuntos do Caveira</strong> acima para mapear automaticamente o que mais cai nos simulados PRF (feitos e não feitos) e cruzar com o seu desempenho.
          </p>
        </section>
      ) : (
        <>
          {/* KPI Strip dos Mais Cobrados */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Top Assuntos Monitorados
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {topSum.testedCount}/{topSum.totalTracked}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">enfrentados</span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {topSum.untestedCount > 0
                  ? `${topSum.untestedCount} assunto(s) cobrado(s) ainda não enfrentado(s)`
                  : 'Todos os assuntos mais cobrados já foram testados'}
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Aproveitamento nos Mais Cobrados
              </span>
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-2xl font-mono font-bold tabular-nums ${
                    topSum.avgPct === null
                      ? 'text-slate-400'
                      : topSum.avgPct >= 75
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : topSum.avgPct >= 60
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {topSum.avgPct !== null ? `${topSum.avgPct}%` : '—'}
                </span>
                {topSum.deltaVsOthers !== null && (
                  <span
                    className={`text-xs font-mono font-semibold ${
                      topSum.deltaVsOthers >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-500 dark:text-red-400'
                    }`}
                  >
                    {topSum.deltaVsOthers >= 0 ? `+${topSum.deltaVsOthers}%` : `${topSum.deltaVsOthers}%`} vs turma
                  </span>
                )}
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {topSum.hits}✓ · {topSum.errors}✗ · Líq {topSum.liquida} ({topSum.resolvedQuestions}q)
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
                Pontos Cegos (Erro na Certeza)
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                  {topSum.blindSpotErrors}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  em {topSum.blindSpotTopicsCount} assunto(s)
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Prioridade máxima: convicção errada custa -1 pt líquido
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                Acertos Frágeis (Chute/Dúvida)
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {topSum.fragileHits}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">acertos sem domínio</span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Perda líquida total nos top assuntos: {topSum.netLostPoints} pts
              </span>
            </div>
          </div>

          {/* Radiografia Global de Confiança */}
          {summary.resolvedExams > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-sky-500" />
                Radiografia de Confiança ({summary.resolvedExams} simulado(s) feito(s)):
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Certeza: {gAss.right.pct !== null ? `${gAss.right.pct}%` : '—'} ({gAss.right.hits}/{gAss.right.total})
                </span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  Dúvida: {gAss.doubt.pct !== null ? `${gAss.doubt.pct}%` : '—'} ({gAss.doubt.hits}/{gAss.doubt.total})
                </span>
                <span className="text-orange-600 dark:text-orange-400 font-semibold">
                  Chute: {gAss.kick.pct !== null ? `${gAss.kick.pct}%` : '—'} ({gAss.kick.hits}/{gAss.kick.total})
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Brancos: {gAss.blank}
                </span>
              </div>
            </div>
          )}

          {/* Barra de Filtros + Lista */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Desempenho nos Assuntos Mais Cobrados ({filteredAndSorted.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ranking baseado em {summary.totalExams} simulado(s) completo(s) (mini-simulados ignorados) · clique em um assunto para ver subassuntos e ações
                  </p>
                </div>

                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                  {[
                    { id: 'all', label: 'Todos' },
                    { id: 'Bloco I', label: 'B1' },
                    { id: 'Bloco II', label: 'B2' },
                    { id: 'Bloco III', label: 'B3' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBlockFilter(tab.id)}
                      className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        blockFilter === tab.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <div className="relative lg:col-span-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setVisibleLimit(30);
                    }}
                    placeholder="Buscar assunto, resolução, lei ou subassunto..."
                    className="w-full h-8 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                  />
                </div>

                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                >
                  <option value="all">Todas as disciplinas</option>
                  {summary.availableSubjects.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                >
                  <option value="all">Todos os status</option>
                  <option value="critical_all">Críticos + Pontos Cegos</option>
                  <option value="ponto_cego">Apenas Pontos Cegos</option>
                  <option value="fragil">Acerto Frágil (Chute/Dúvida)</option>
                  <option value="nao_testado">Ainda não testados</option>
                  <option value="dominado">Dominados (≥ 80%)</option>
                </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                  >
                    <option value="incidence">Mais Cobrados</option>
                    <option value="net_lost">Maior Perda Líquida</option>
                    <option value="worst_pct">Pior Aproveitamento</option>
                    <option value="blind_spot">Mais Pontos Cegos</option>
                  </select>
              </div>
            </div>

            {visibleRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum assunto encontrado com os filtros atuais.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleRows.map((t) => {
                  const isExpanded = expandedKey === t.key;
                  const badge = STATUS_BADGE[t.tacticalStatus] || STATUS_BADGE.nao_testado;

                  return (
                    <div key={t.key} className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedKey(isExpanded ? null : t.key);
                          setOpenAppearancesKey(null);
                          setAppearancesFilter('all');
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors cursor-pointer flex flex-col lg:flex-row lg:items-center gap-3"
                      >
                        {/* Identificação */}
                        <div className="flex items-start gap-2.5 min-w-0 lg:w-[38%]">
                          <span className="font-mono text-[11px] font-bold text-slate-400 w-7 shrink-0 pt-0.5">
                            #{t.incidenceRank}
                          </span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                            {getBlockShortCode(t.bloco)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                              {t.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {t.subjectName}
                              {t.subtopics.length > 0 && ` · ${t.subtopics.length} subassunto(s)`}
                            </div>
                          </div>
                        </div>

                        {/* Incidência */}
                        <div className="flex items-center gap-2 lg:w-[20%] text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {t.totalQuestionsAll}q
                          </span>
                          <span className="text-slate-400">·</span>
                          <span>
                            {t.examsCount}/{t.totalExamsInScope} sim. ({t.incidencePct}%)
                          </span>
                        </div>

                        {/* Desempenho nos simulados feitos */}
                        <div className="flex-1 flex items-center gap-3 min-w-0">
                          {t.resolvedQuestions > 0 ? (
                            <>
                              <div className="flex-1 max-w-[140px] h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    t.pct >= 75
                                      ? 'bg-emerald-500'
                                      : t.pct >= 55
                                        ? 'bg-amber-500'
                                        : 'bg-red-500'
                                  }`}
                                  style={{ width: `${Math.max(0, Math.min(100, t.pct))}%` }}
                                />
                              </div>
                              <span
                                className={`text-xs font-mono font-bold tabular-nums w-9 text-right shrink-0 ${
                                  t.pct >= 75
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : t.pct >= 55
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {t.pct}%
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                <strong className="text-emerald-600 dark:text-emerald-400">{t.hits}✓</strong>{' '}
                                <strong className="text-red-600 dark:text-red-400">{t.errors}✗</strong>{' '}
                                {t.blank > 0 ? `${t.blank}○ ` : ''}
                                · Líq {t.liquida}
                              </span>
                              {t.deltaVsOthers !== null && (
                                <span
                                  title={`Média dos concorrentes: ${t.othersAvgPct}%`}
                                  className={`hidden sm:inline text-[11px] font-mono font-semibold whitespace-nowrap ${
                                    t.deltaVsOthers >= 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-red-500 dark:text-red-400'
                                  }`}
                                >
                                  ({t.deltaVsOthers >= 0 ? `+${t.deltaVsOthers}%` : `${t.deltaVsOthers}%`})
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Ainda não caiu nos seus feitos
                              {t.qgBankStats && (
                                <span className="ml-2 font-mono text-sky-600 dark:text-sky-400">
                                  · Banco QG: {t.qgBankStats.pct}% ({t.qgBankStats.hits}/{t.qgBankStats.total})
                                </span>
                              )}
                            </span>
                          )}
                        </div>

                        {/* Status + Expandir */}
                        <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {/* Drawer expandido */}
                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3">
                          {/* Confiança + Cruzamentos + Ações */}
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                              {t.resolvedQuestions > 0 && (
                                <>
                                  <span>
                                    Certeza: <strong>{t.assurance.rH}✓ / {t.assurance.rE}✗</strong>
                                  </span>
                                  <span>
                                    Dúvida: <strong>{t.assurance.dH}✓ / {t.assurance.dE}✗</strong>
                                  </span>
                                  <span>
                                    Chute: <strong>{t.assurance.kH}✓ / {t.assurance.kE}✗</strong>
                                  </span>
                                </>
                              )}
                              {t.qgBankStats && (
                                <span className="text-sky-600 dark:text-sky-400 font-sans font-semibold">
                                  Banco QG: {t.qgBankStats.pct}% ({t.qgBankStats.hits}/{t.qgBankStats.total}q)
                                </span>
                              )}
                              {t.editalProgress && (
                                <span className="text-slate-600 dark:text-slate-300 font-sans">
                                  Edital ({t.editalProgress.matchedTopicName}): {t.editalProgress.completed}/{t.editalProgress.total} aulas ({t.editalProgress.pct}%)
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handlePracticeInQg(t)}
                                className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" /> Treinar no QG
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenInCaveira(t)}
                                className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" /> Abrir no Caveira
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendToFsrs(t)}
                                className="h-7 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <BrainCircuit className="w-3 h-3" /> Revisão FSRS
                              </button>
                            </div>
                          </div>

                          {/* Subassuntos cobrados (Agrupados | Exatos) */}
                          {(t.subtopics.length > 0 || (t.groupedSubtopics && t.groupedSubtopics.length > 0)) && (() => {
                            const activeList =
                              subtopicViewMode === 'grouped' && Array.isArray(t.groupedSubtopics) && t.groupedSubtopics.length > 0
                                ? t.groupedSubtopics
                                : t.subtopics;
                            return (
                              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Subassuntos cobrados ({activeList.length} · {t.subtopicsCoveredQuestions}/{t.totalQuestionsAll}q detalhadas · do mais ao menos cobrado)
                                  </span>
                                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                                    {[
                                      { id: 'grouped', label: 'Agrupados' },
                                      { id: 'exact', label: 'Exatos' },
                                    ].map((m) => (
                                      <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setSubtopicViewMode(m.id)}
                                        className={`h-5 px-2 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                                          subtopicViewMode === m.id
                                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                            : 'text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        {m.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                {t.examsMissingSubtopics > 0 && (
                                  <div className="px-3 py-1.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-200">
                                    {t.examsMissingSubtopics} simulado(s) não feito(s) ainda sem subassuntos — recarregue a extensão v3.9.2 e clique em <strong>Sincronizar Agora</strong> acima para detalhar 100%.
                                  </div>
                                )}
                                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                  {activeList.map((st) => (
                                    <div
                                      key={st.key}
                                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                                          {st.displayName || st.name}
                                        </div>
                                        {subtopicViewMode === 'grouped' && Array.isArray(st.children) && st.children.length > 1 ? (
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Inclui:{' '}
                                            {st.children
                                              .slice(0, 4)
                                              .map((c) => `${c.displayName || c.name} (${c.total}q)`)
                                              .join(' · ')}
                                            {st.children.length > 4 ? ` (+${st.children.length - 4})` : ''}
                                          </div>
                                        ) : (
                                          st.path && (
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={st.path}>
                                              {st.path}
                                            </div>
                                          )
                                        )}
                                      </div>
                                      <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
                                        <span className="font-bold text-slate-900 dark:text-slate-100">{st.total}q</span>
                                        {st.resolvedTotal > 0 ? (
                                          <>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{st.hits}✓</span>
                                            <span className="text-red-600 dark:text-red-400 font-semibold">{st.errors}✗</span>
                                            {st.blank > 0 && <span className="text-slate-400">{st.blank}○</span>}
                                            <span
                                              className={`font-bold w-9 text-right ${
                                                st.pct >= 75
                                                  ? 'text-emerald-600 dark:text-emerald-400'
                                                  : st.pct >= 50
                                                    ? 'text-amber-600 dark:text-amber-400'
                                                    : 'text-red-600 dark:text-red-400'
                                              }`}
                                            >
                                              {st.pct}%
                                            </span>
                                            {st.blindSpotErrors > 0 && (
                                              <span className="text-red-600 dark:text-red-400 inline-flex items-center gap-0.5">
                                                <AlertTriangle className="w-3 h-3" /> {st.blindSpotErrors} cego
                                              </span>
                                            )}
                                          </>
                                        ) : (
                                          <span className="font-sans text-[11px] text-slate-400 dark:text-slate-500">
                                            não caiu nos feitos
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}

                          {/* Simulados em que apareceu (recolhido por padrão) */}
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setOpenAppearancesKey(openAppearancesKey === t.key ? null : t.key)}
                              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Simulados em que apareceu ({t.examAppearances.length})
                                <span className="ml-2 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                  {t.resolvedExamsCount} feitos · {t.unresolvedExamsCount} não feitos
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                                {openAppearancesKey === t.key ? 'Ocultar' : 'Mostrar'}
                                {openAppearancesKey === t.key ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </span>
                            </button>

                            {openAppearancesKey === t.key && (
                              <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
                                <div className="flex items-center gap-1">
                                  {[
                                    { id: 'all', label: 'Todos' },
                                    { id: 'resolved', label: `Feitos (${t.resolvedExamsCount})` },
                                    { id: 'unresolved', label: `Não feitos (${t.unresolvedExamsCount})` },
                                  ].map((f) => (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => setAppearancesFilter(f.id)}
                                      className={`h-6 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                        appearancesFilter === f.id
                                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                                <div className="max-h-52 overflow-y-auto custom-scrollbar flex flex-wrap gap-1.5 pr-1">
                                  {t.examAppearances
                                    .filter((app) =>
                                      appearancesFilter === 'resolved'
                                        ? app.resolved
                                        : appearancesFilter === 'unresolved'
                                          ? !app.resolved
                                          : true
                                    )
                                    .map((app) => (
                                      <span
                                        key={`${app.examId}-${app.teamId}`}
                                        className={`text-[11px] px-2 py-1 rounded-lg border font-mono tabular-nums ${
                                          app.resolved
                                            ? 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                            : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {app.title} · {app.total}q
                                        {app.resolved ? ` (${app.hits}✓ ${app.errors}✗ · ${app.pct}%)` : ' (não feito)'}
                                      </span>
                                    ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {filteredAndSorted.length > visibleLimit && (
              <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 30)}
                  className="h-8 px-4 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Mostrar mais ({filteredAndSorted.length - visibleLimit} restantes)
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
