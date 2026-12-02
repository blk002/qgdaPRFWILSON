import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  BarChart3,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Layers,
  Search,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import {
  aggregateSimuladoTopics,
  groupSimuladoTopicsBySubject,
} from '../../lib/simuladoTopicsAnalytics';
import { triggerCaveiraPractice } from '../../hooks/useExtensionBridge';
import { getBlockShortCode } from './simuladoUtils';
import SimuladoTopicsSyncBar from './SimuladoTopicsSyncBar';

const BLOCK_COLOR = {
  'Bloco I': '#2563eb',
  'Bloco II': '#d97706',
  'Bloco III': '#059669',
};

function IncidenceTooltip({ active, payload }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg px-3 py-2 text-xs max-w-[280px]">
      <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">
        {d.fullName}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
        {d.subjectName}
      </div>
      <div className="font-mono font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
        {d.questions} questões ({d.examsCount} sim. · {d.incidencePct}%)
      </div>
    </div>
  );
}

function TopicDetailPanel({
  topic,
  subtopicViewMode,
  setSubtopicViewMode,
  openAppearancesKey,
  setOpenAppearancesKey,
  appearancesFilter,
  setAppearancesFilter,
  onStartPractice,
  onCreateFsrs,
}) {
  const t = topic;
  const activeList =
    subtopicViewMode === 'grouped' && Array.isArray(t.groupedSubtopics) && t.groupedSubtopics.length > 0
      ? t.groupedSubtopics
      : t.subtopics;

  return (
    <div className="px-4 pb-4 pt-2 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-600 dark:text-slate-300">
          Média de <strong>{t.avgQuestionsWhenPresent}</strong> questão(ões) por simulado em que aparece
          {t.editalProgress && ` · Edital: ${t.editalProgress.completed}/${t.editalProgress.total} aulas (${t.editalProgress.pct}%)`}
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() =>
              onStartPractice?.({
                type: 'free_practice',
                title: t.name,
                subjectName: t.subjectName,
                topicName: t.name,
                subtopics: (t.subtopics || []).map((s) => s.name),
                targetCount: 10,
                curatedBeginnerMode: false,
                mode: 'in_qg',
              })
            }
            className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" /> Treinar no QG
          </button>
          <button
            type="button"
            onClick={() =>
              triggerCaveiraPractice(
                t.subjectName,
                [],
                t.name,
                (t.subtopics || []).map((s) => s.name)
              )
            }
            className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <ExternalLink className="w-3 h-3" /> Caveira
          </button>
          <button
            type="button"
            onClick={() =>
              onCreateFsrs?.({
                subjectName: t.subjectName,
                topicName: t.name,
                subtopics: t.subtopics,
                stats: t,
              })
            }
            className="h-7 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <BrainCircuit className="w-3 h-3" /> FSRS
          </button>
        </div>
      </div>

      {/* Subassuntos cobrados (Agrupados | Exatos) */}
      {(t.subtopics.length > 0 || (t.groupedSubtopics && t.groupedSubtopics.length > 0)) && (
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
              {t.examsMissingSubtopics} simulado(s) não feito(s) ainda sem subassuntos — recarregue a extensão e clique em <strong>Sincronizar Agora</strong> acima para detalhar 100%.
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
                <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0 text-slate-700 dark:text-slate-200">
                  <span className="font-bold text-slate-900 dark:text-slate-100">{st.total}q</span>
                  {st.resolvedTotal > 0 ? (
                    <>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{st.hits}✓</span>
                      <span className="text-red-600 dark:text-red-400 font-semibold">{st.errors}✗</span>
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
      )}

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
                    {app.resolved ? ` (${app.pct}%)` : ' (não feito)'}
                  </span>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SimuladoTopicsIncidenceRadar() {
  const simuladoTopicsIntel = useStore((s) => s.simuladoTopicsIntel);
  const caveiraQuestions = useStore((s) => s.caveiraQuestions);
  const subjects = useStore((s) => s.subjects);
  const startPracticeMission = useStore((s) => s.startPracticeMission);
  const createFsrsCardFromSimuladoTopic = useStore((s) => s.createFsrsCardFromSimuladoTopic);

  const [resolvedFilter, setResolvedFilter] = useState('all'); // 'all' | 'unresolved' | 'resolved'
  const [selectedTeamIds, setSelectedTeamIds] = useState([]);
  const [blockFilter, setBlockFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);
  const [openAppearancesKey, setOpenAppearancesKey] = useState(null);
  const [appearancesFilter, setAppearancesFilter] = useState('all');
  const [subtopicViewMode, setSubtopicViewMode] = useState('grouped'); // 'grouped' | 'exact'
  const [visibleLimit, setVisibleLimit] = useState(35);
  const [mapViewMode, setMapViewMode] = useState('topics'); // 'topics' | 'by_subject'
  const [subjectSortBy, setSubjectSortBy] = useState('incidence'); // 'incidence' | 'worst_pct' | 'bloco'
  const [expandedSubjectName, setExpandedSubjectName] = useState(null);
  const [subjectDetailTab, setSubjectDetailTab] = useState('topics'); // 'topics' | 'subtopics'
  const [subjectSubtopicLimit, setSubjectSubtopicLimit] = useState(30);

  const { topics, summary } = useMemo(
    () =>
      aggregateSimuladoTopics(simuladoTopicsIntel, {
        teamIds: selectedTeamIds,
        examType: 'full',
        resolvedFilter,
        blockFilter,
        subjectFilter,
        search,
        caveiraQuestions,
        subjects,
      }),
    [
      simuladoTopicsIntel,
      selectedTeamIds,
      resolvedFilter,
      blockFilter,
      subjectFilter,
      search,
      caveiraQuestions,
      subjects,
    ]
  );

  const topChartData = useMemo(
    () =>
      topics.slice(0, 12).map((t) => ({
        name: t.name.length > 32 ? `${t.name.slice(0, 30)}…` : t.name,
        fullName: t.name,
        subjectName: t.subjectName,
        bloco: t.bloco,
        questions: t.totalQuestionsAll,
        examsCount: t.examsCount,
        incidencePct: t.incidencePct,
      })),
    [topics]
  );

  const toggleTeam = (teamId) => {
    setSelectedTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const visibleRows = topics.slice(0, visibleLimit);

  const subjectGroups = useMemo(() => {
    const raw = groupSimuladoTopicsBySubject(topics);
    if (subjectSortBy === 'worst_pct') {
      return [...raw].sort((a, b) => {
        const pA = a.pct === null ? 999 : a.pct;
        const pB = b.pct === null ? 999 : b.pct;
        return pA - pB || b.totalQuestionsAll - a.totalQuestionsAll;
      });
    }
    if (subjectSortBy === 'bloco') {
      const blocoRank = { 'Bloco I': 1, 'Bloco II': 2, 'Bloco III': 3 };
      return [...raw].sort(
        (a, b) =>
          (blocoRank[a.bloco] || 9) - (blocoRank[b.bloco] || 9) ||
          b.totalQuestionsAll - a.totalQuestionsAll
      );
    }
    return raw;
  }, [topics, subjectSortBy]);

  return (
    <div className="flex flex-col gap-5">
      <SimuladoTopicsSyncBar />

      {summary.totalExams === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center flex flex-col items-center gap-2.5">
          <BarChart3 className="w-8 h-8 text-sky-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Radar de Incidência vazio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg">
            Sincronize acima para descobrir exatamente quais assuntos, capítulos do CTB e Resoluções do CONTRAN mais aparecem nos simulados completos da PRF (mini-simulados ignorados).
          </p>
        </section>
      ) : (
        <>
          {/* Filtros do Radar */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'all', label: `Simulados Completos (${summary.totalExams})` },
                  { id: 'unresolved', label: 'Somente Não Feitos' },
                  { id: 'resolved', label: 'Somente Feitos' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setResolvedFilter(f.id)}
                    className={`h-7 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      resolvedFilter === f.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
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
                    className={`h-6 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      blockFilter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Turmas PRF */}
            {summary.availableTeams.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                  Turmas:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTeamIds([])}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                    selectedTeamIds.length === 0
                      ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Todas
                </button>
                {summary.availableTeams.map((tm) => {
                  const active = selectedTeamIds.includes(Number(tm.teamId));
                  return (
                    <button
                      key={tm.teamId}
                      type="button"
                      onClick={() => toggleTeam(Number(tm.teamId))}
                      className={`h-6 px-2.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500'
                          : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {tm.teamName}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleLimit(35);
                  }}
                  placeholder="Filtrar assunto, resolução ou subassunto..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-500"
                />
              </div>

              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-sky-500"
              >
                <option value="all">Todas as disciplinas ({summary.availableSubjects.length})</option>
                {summary.availableSubjects.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Gráfico Top 12 Assuntos Mais Cobrados */}
          {topChartData.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Top 12 Assuntos com Maior Incidência ({summary.totalQuestionsIndexed} questões mapeadas)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Apenas simulados completos (mini-simulados ignorados)
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#2563eb]" /> B1</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#d97706]" /> B2</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#059669]" /> B3</span>
                </div>
              </div>

              <div className="w-full h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topChartData} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.16)" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.25)' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={195}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.25)' }}
                    />
                    <Tooltip
                      content={<IncidenceTooltip />}
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    />
                    <Bar dataKey="questions" radius={[0, 4, 4, 0]}>
                      {topChartData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={BLOCK_COLOR[entry.bloco] || '#2563eb'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Tabela de Incidência Completa (Por Assunto ou Por Disciplina) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                <button
                  type="button"
                  onClick={() => setMapViewMode('topics')}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mapViewMode === 'topics'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Mapa Completo de Assuntos ({topics.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMapViewMode('by_subject')}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    mapViewMode === 'by_subject'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Por Disciplina ({subjectGroups.length})</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {mapViewMode === 'by_subject' && (
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                    {[
                      { id: 'incidence', label: 'Mais cobradas' },
                      { id: 'worst_pct', label: 'Pior %' },
                      { id: 'bloco', label: 'Bloco' },
                    ].map((sOpt) => (
                      <button
                        key={sOpt.id}
                        type="button"
                        onClick={() => setSubjectSortBy(sOpt.id)}
                        className={`h-6 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          subjectSortBy === sOpt.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    ))}
                  </div>
                )}
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {summary.totalExams} simulado(s) completo(s)
                </span>
              </div>
            </div>

            {mapViewMode === 'topics' ? (
              <>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleRows.map((t) => {
                    const isExpanded = expandedKey === t.key;
                    return (
                      <div key={t.key} className="flex flex-col">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedKey(isExpanded ? null : t.key);
                            setOpenAppearancesKey(null);
                            setAppearancesFilter('all');
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="font-mono text-[11px] font-bold text-slate-400 w-7 shrink-0 pt-0.5">
                              #{t.incidenceRank}
                            </span>
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5">
                              {getBlockShortCode(t.bloco)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{t.name}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {t.subjectName}
                                {t.subtopics.length > 0 && ` · ${t.subtopics.length} subassunto(s)`}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {t.totalQuestionsAll} quest.
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {t.examsCount}/{t.totalExamsInScope} sim. ({t.incidencePct}%)
                            </span>
                            {t.pct !== null && (
                              <span
                                className={`font-bold ${
                                  t.pct >= 75
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : t.pct >= 55
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                Você: {t.pct}%
                              </span>
                            )}
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                          </div>
                        </button>

                        {isExpanded && (
                          <TopicDetailPanel
                            topic={t}
                            subtopicViewMode={subtopicViewMode}
                            setSubtopicViewMode={setSubtopicViewMode}
                            openAppearancesKey={openAppearancesKey}
                            setOpenAppearancesKey={setOpenAppearancesKey}
                            appearancesFilter={appearancesFilter}
                            setAppearancesFilter={setAppearancesFilter}
                            onStartPractice={startPracticeMission}
                            onCreateFsrs={createFsrsCardFromSimuladoTopic}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {topics.length > visibleLimit && (
                  <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((prev) => prev + 35)}
                      className="h-8 px-4 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Mostrar mais ({topics.length - visibleLimit} restantes)
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {subjectGroups.map((sg) => {
                  const isSubjectExpanded = expandedSubjectName === sg.subjectName;
                  const activeSubtopics =
                    subtopicViewMode === 'grouped' && sg.groupedSubtopics.length > 0
                      ? sg.groupedSubtopics
                      : sg.exactSubtopics;
                  const visibleSubtopics = activeSubtopics.slice(0, subjectSubtopicLimit);

                  return (
                    <div key={sg.subjectName} className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedSubjectName(isSubjectExpanded ? null : sg.subjectName);
                          setExpandedKey(null);
                          setOpenAppearancesKey(null);
                          setAppearancesFilter('all');
                          setSubjectSubtopicLimit(30);
                        }}
                        className="w-full text-left px-4 py-3.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="font-mono text-[11px] font-bold text-slate-400 w-7 shrink-0 pt-0.5">
                            #{sg.rank}
                          </span>
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0 mt-0.5">
                            {getBlockShortCode(sg.bloco)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {sg.subjectName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {sg.topicsCount} assunto(s) · {sg.subtopicsCount} subassunto(s)
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {sg.totalQuestionsAll} quest.
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {sg.examsCount}/{sg.totalExamsInScope} sim. ({sg.incidencePct}%)
                          </span>
                          {sg.pct !== null && (
                            <span
                              className={`font-bold ${
                                sg.pct >= 75
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : sg.pct >= 55
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              Você: {sg.pct}%
                            </span>
                          )}
                          {isSubjectExpanded ? (
                            <ChevronUp className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {isSubjectExpanded && (
                        <div className="px-4 pb-4 pt-3 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/70">
                              <button
                                type="button"
                                onClick={() => setSubjectDetailTab('topics')}
                                className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  subjectDetailTab === 'topics'
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                Assuntos ({sg.topicsCount})
                              </button>
                              <button
                                type="button"
                                onClick={() => setSubjectDetailTab('subtopics')}
                                className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  subjectDetailTab === 'subtopics'
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                Subassuntos ({activeSubtopics.length})
                              </button>
                            </div>

                            {subjectDetailTab === 'subtopics' && (
                              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70">
                                {[
                                  { id: 'grouped', label: 'Agrupados' },
                                  { id: 'exact', label: 'Exatos' },
                                ].map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => setSubtopicViewMode(m.id)}
                                    className={`h-6 px-2.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                      subtopicViewMode === m.id
                                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {m.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {subjectDetailTab === 'topics' ? (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                              {sg.topics.map((t, tIdx) => {
                                const isTopicExp = expandedKey === t.key;
                                return (
                                  <div key={t.key} className="flex flex-col">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setExpandedKey(isTopicExp ? null : t.key);
                                        setOpenAppearancesKey(null);
                                        setAppearancesFilter('all');
                                      }}
                                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                    >
                                      <div className="flex items-start gap-2 min-w-0 flex-1">
                                        <span className="font-mono text-[11px] font-bold text-slate-400 w-6 shrink-0 pt-0.5">
                                          #{tIdx + 1}
                                        </span>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                            {t.name}
                                          </div>
                                          {t.subtopics.length > 0 && (
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                              {t.subtopics.length} subassunto(s)
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3.5 text-xs font-mono tabular-nums shrink-0">
                                        <span className="font-bold text-slate-900 dark:text-slate-100">
                                          {t.totalQuestionsAll} quest.
                                        </span>
                                        <span className="text-slate-500 dark:text-slate-400">
                                          {t.examsCount}/{t.totalExamsInScope} sim. ({t.incidencePct}%)
                                        </span>
                                        {t.pct !== null && (
                                          <span
                                            className={`font-bold ${
                                              t.pct >= 75
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : t.pct >= 55
                                                  ? 'text-amber-600 dark:text-amber-400'
                                                  : 'text-red-600 dark:text-red-400'
                                            }`}
                                          >
                                            Você: {t.pct}%
                                          </span>
                                        )}
                                        {isTopicExp ? (
                                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                                        ) : (
                                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                                        )}
                                      </div>
                                    </button>

                                    {isTopicExp && (
                                      <TopicDetailPanel
                                        topic={t}
                                        subtopicViewMode={subtopicViewMode}
                                        setSubtopicViewMode={setSubtopicViewMode}
                                        openAppearancesKey={openAppearancesKey}
                                        setOpenAppearancesKey={setOpenAppearancesKey}
                                        appearancesFilter={appearancesFilter}
                                        setAppearancesFilter={setAppearancesFilter}
                                        onStartPractice={startPracticeMission}
                                        onCreateFsrs={createFsrsCardFromSimuladoTopic}
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                              {activeSubtopics.length === 0 ? (
                                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                  Nenhum subassunto detalhado ainda para esta disciplina. Clique em <strong>Sincronizar Agora</strong> acima para puxar os subassuntos dos simulados completos.
                                </div>
                              ) : (
                                <>
                                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                    {visibleSubtopics.map((st, sIdx) => (
                                      <div
                                        key={st.key}
                                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="flex items-start gap-2 min-w-0 flex-1">
                                          <span className="font-mono text-[11px] font-bold text-slate-400 w-6 shrink-0 pt-0.5">
                                            #{sIdx + 1}
                                          </span>
                                          <div className="min-w-0 flex-1">
                                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                                              {st.displayName || st.name}
                                            </div>
                                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                              Assunto: {st.parentTopicName}
                                              {subtopicViewMode === 'grouped' && Array.isArray(st.children) && st.children.length > 1
                                                ? ` · Inclui: ${st.children
                                                    .slice(0, 3)
                                                    .map((c) => `${c.displayName || c.name} (${c.total}q)`)
                                                    .join(', ')}${st.children.length > 3 ? ` (+${st.children.length - 3})` : ''}`
                                                : st.path
                                                  ? ` · ${st.path}`
                                                  : ''}
                                            </div>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0 text-slate-700 dark:text-slate-200">
                                          <span className="font-bold text-slate-900 dark:text-slate-100">
                                            {st.total}q
                                          </span>
                                          {st.resolvedTotal > 0 ? (
                                            <>
                                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                                {st.hits}✓
                                              </span>
                                              <span className="text-red-600 dark:text-red-400 font-semibold">
                                                {st.errors}✗
                                              </span>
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
                                            </>
                                          ) : (
                                            <span className="font-sans text-[11px] text-slate-400 dark:text-slate-500">
                                              não caiu nos feitos
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              startPracticeMission?.({
                                                type: 'free_practice',
                                                title: st.displayName || st.name,
                                                subjectName: sg.subjectName,
                                                topicName: st.parentTopicName,
                                                subtopics:
                                                  Array.isArray(st.children) && st.children.length > 0
                                                    ? st.children.map((c) => c.name)
                                                    : [st.name],
                                                targetCount: 10,
                                                curatedBeginnerMode: false,
                                                mode: 'in_qg',
                                              })
                                            }
                                            className="h-6 px-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 font-sans text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            <Sparkles className="w-2.5 h-2.5" /> Treinar
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>

                                  {activeSubtopics.length > subjectSubtopicLimit && (
                                    <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 text-center">
                                      <button
                                        type="button"
                                        onClick={() => setSubjectSubtopicLimit((prev) => prev + 40)}
                                        className="h-7 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                      >
                                        Mostrar mais ({activeSubtopics.length - subjectSubtopicLimit} restantes)
                                      </button>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
