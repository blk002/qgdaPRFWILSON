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
  Search,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { aggregateSimuladoTopics } from '../../lib/simuladoTopicsAnalytics';
import { triggerCaveiraPractice } from '../../hooks/useExtensionBridge';
import { getBlockShortCode } from './simuladoUtils';
import SimuladoTopicsSyncBar from './SimuladoTopicsSyncBar';

const BLOCK_COLOR = {
  'Bloco I': '#2563eb',
  'Bloco II': '#d97706',
  'Bloco III': '#059669',
};

export default function SimuladoTopicsIncidenceRadar() {
  const simuladoTopicsIntel = useStore((s) => s.simuladoTopicsIntel);
  const caveiraQuestions = useStore((s) => s.caveiraQuestions);
  const subjects = useStore((s) => s.subjects);
  const startPracticeMission = useStore((s) => s.startPracticeMission);
  const createFsrsCardFromSimuladoTopic = useStore((s) => s.createFsrsCardFromSimuladoTopic);

  const [resolvedFilter, setResolvedFilter] = useState('all'); // 'all' | 'unresolved' | 'resolved'
  const [selectedTeamIds, setSelectedTeamIds] = useState([]);
  const [examType, setExamType] = useState('all');
  const [blockFilter, setBlockFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(35);

  const { topics, summary } = useMemo(
    () =>
      aggregateSimuladoTopics(simuladoTopicsIntel, {
        teamIds: selectedTeamIds,
        examType,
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
      examType,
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
            Sincronize acima para descobrir exatamente quais assuntos, capítulos do CTB e Resoluções do CONTRAN mais aparecem nos simulados da PRF.
          </p>
        </section>
      ) : (
        <>
          {/* Filtros do Radar */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'all', label: `Todos os Simulados (${summary.totalExams})` },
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
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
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
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  className="h-7 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Completos + Minis</option>
                  <option value="full">Somente Completos (120q)</option>
                  <option value="mini">Somente Minis (30q)</option>
                </select>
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
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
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
                          : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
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
                  placeholder="Filtrar assunto ou resolução..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
                />
              </div>

              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-sky-500"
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
                    Total de questões em que cada assunto aparece no recorte selecionado
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#2563eb]" /> B1</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#d97706]" /> B2</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#059669]" /> B3</span>
                </div>
              </div>

              <div className="w-full h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topChartData} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.18} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={190} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val, _name, props) => [
                        `${val} questões (${props.payload.examsCount} sim. · ${props.payload.incidencePct}%)`,
                        props.payload.subjectName,
                      ]}
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.fullName || ''}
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

          {/* Tabela de Incidência Completa */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Mapa Completo de Assuntos ({topics.length})
              </span>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {summary.totalExams} simulado(s) no filtro
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleRows.map((t) => {
                const isExpanded = expandedKey === t.key;
                return (
                  <div key={t.key} className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isExpanded ? null : t.key)}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="font-mono text-[11px] font-bold text-slate-400 w-7 shrink-0 pt-0.5">
                          #{t.incidenceRank}
                        </span>
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                          {getBlockShortCode(t.bloco)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{t.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.subjectName}</div>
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
                                startPracticeMission?.({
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
                                createFsrsCardFromSimuladoTopic?.({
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

                        <div className="flex flex-wrap gap-1.5">
                          {t.examAppearances.map((app) => (
                            <span
                              key={`${app.examId}-${app.teamId}`}
                              className={`text-[11px] px-2 py-1 rounded-lg border font-mono tabular-nums ${
                                app.resolved
                                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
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
          </section>
        </>
      )}
    </div>
  );
}
