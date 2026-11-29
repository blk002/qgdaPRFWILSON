import React, { useState } from 'react';
import {
  Microscope,
  Dna,
  Flame,
  Siren,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  XCircle,
  BookmarkPlus,
  Loader2,
  Sparkles,
  Cpu,
} from 'lucide-react';
import {
  generateWrongSpanXray,
  generateQuestionMutation,
  generateDevilsAdvocate,
  generateBrOccurrenceCase,
  isOccurrenceRecommended,
  getStoredGeminiApiKey,
  saveStoredGeminiApiKey,
} from '../../lib/questionAiService';

// Painel Cirúrgico pós-resposta do FSRS (design plano, sem caixas aninhadas):
// #7 Raio-X da Palavra Errada + Frase Corrigida em 1 Linha
// #1 Mutador de Questão (2 variações inéditas interativas)
// #9 Advogado do Diabo (contra-argumento rápido)
// #14 Aplicar em Ocorrência na BR
export default function FsrsAiSurgeryPanel({
  qData,
  isHit = false,
  activeTool = null,
  onActiveToolChange,
  onSaveBizuText,
  onXrayReady,
}) {
  const [loadingTool, setLoadingTool] = useState(null);
  const [results, setResults] = useState({});
  const [mutationAnswers, setMutationAnswers] = useState({});
  const [devilPicked, setDevilPicked] = useState(null);
  const [occurrencePicked, setOccurrencePicked] = useState(null);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getStoredGeminiApiKey());
  const [hasKey, setHasKey] = useState(() => Boolean(getStoredGeminiApiKey()));
  const [bizuSavedToast, setBizuSavedToast] = useState(false);
  const [trackedQuestionId, setTrackedQuestionId] = useState(qData?.id);

  if (trackedQuestionId !== qData?.id) {
    setTrackedQuestionId(qData?.id);
    setLoadingTool(null);
    setResults({});
    setMutationAnswers({});
    setDevilPicked(null);
    setOccurrencePicked(null);
    setBizuSavedToast(false);
  }

  const runTool = async (toolId, forceRefresh = false) => {
    if (activeTool === toolId && !forceRefresh) {
      onActiveToolChange?.(null);
      return;
    }
    onActiveToolChange?.(toolId);

    if (!forceRefresh && results[toolId]) return;

    setLoadingTool(toolId);
    try {
      let data = null;
      if (toolId === 'xray') {
        data = await generateWrongSpanXray(qData, { forceRefresh });
        onXrayReady?.(data);
      } else if (toolId === 'mutator') {
        data = await generateQuestionMutation(qData, { forceRefresh });
        setMutationAnswers({});
      } else if (toolId === 'devil') {
        data = await generateDevilsAdvocate(qData, { forceRefresh });
        setDevilPicked(null);
      } else if (toolId === 'occurrence') {
        data = await generateBrOccurrenceCase(qData, { forceRefresh });
        setOccurrencePicked(null);
      }
      if (data) {
        setResults((prev) => ({ ...prev, [toolId]: data }));
      }
    } finally {
      setLoadingTool(null);
    }
  };

  const handleSaveKey = () => {
    saveStoredGeminiApiKey(apiKeyDraft);
    const clean = apiKeyDraft.trim();
    setHasKey(Boolean(clean));
    setShowKeyBox(false);
  };

  const occurrenceHighlight = isOccurrenceRecommended(qData);
  const devilRecommended = isHit && (qData?.confidence === 'duvida' || qData?.confidence === 'chute');
  const activeResult = activeTool ? results[activeTool] : null;

  const renderHighlightedStatement = (content, span, kind) => {
    const text = String(content || '');
    const cleanSpan = String(span || '').trim();
    if (!cleanSpan) return <span>{text}</span>;
    const idx = text.toLowerCase().indexOf(cleanSpan.toLowerCase());
    if (idx < 0) return <span>{text}</span>;
    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + cleanSpan.length);
    const after = text.slice(idx + cleanSpan.length);
    return (
      <span>
        {before}
        <mark
          className={`px-1 py-0.5 rounded font-semibold ${
            kind === 'erro'
              ? 'bg-red-500/20 text-red-700 dark:text-red-200 underline decoration-red-400/80 underline-offset-2'
              : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 underline decoration-emerald-400/80 underline-offset-2'
          }`}
        >
          {match}
        </mark>
        {after}
      </span>
    );
  };

  const tabs = [
    { id: 'xray', label: 'Raio-X do Erro', testId: 'btn-fsrs-xray', icon: Microscope },
    { id: 'mutator', label: 'Mutar', testId: 'btn-fsrs-mutator', icon: Dna },
    { id: 'devil', label: 'Advogado do Diabo', testId: 'btn-fsrs-devil', icon: Flame, badge: devilRecommended ? 'Dúvida' : null },
    { id: 'occurrence', label: 'Ocorrência BR', testId: 'btn-fsrs-occurrence', icon: Siren, dot: occurrenceHighlight },
  ];

  return (
    <div data-testid="fsrs-ai-surgery-panel" className="py-3.5">
      {/* Barra de abas silenciosa em linha única */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTool === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={tab.testId}
                onClick={() => runTool(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`text-[9px] uppercase font-bold px-1 rounded ${
                    isActive
                      ? 'bg-amber-400/25 text-amber-950 dark:text-amber-900'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  }`}>
                    {tab.badge}
                  </span>
                )}
                {!tab.badge && tab.dot && !isActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="btn-toggle-gemini-key"
          onClick={() => setShowKeyBox((v) => !v)}
          className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer inline-flex items-center gap-1.5"
          title="Configurar chave Gemini IA (Google AI Studio)"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${hasKey ? 'bg-emerald-400' : 'bg-slate-400'}`} />
          <KeyRound className="w-3 h-3" />
          <span>{hasKey ? 'Gemini IA' : 'Chave Gemini'}</span>
        </button>
      </div>

      {/* Micro-painel de Chave Gemini */}
      {showKeyBox && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 text-xs space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Cole sua chave gratuita do <strong>Google AI Studio</strong> (mesma do Scanner OCR). Sem chave, roda no motor local offline.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={handleSaveKey}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 font-bold text-[11px] cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </div>
      )}

      {/* Conteúdo plano da ferramenta ativa (sem caixa externa pesada) */}
      {activeTool && (
        <div
          data-testid={`fsrs-ai-body-${activeTool}`}
          className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80 text-xs space-y-3"
        >
          {loadingTool === activeTool ? (
            <div className="py-4 flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
              <span>Analisando questão...</span>
            </div>
          ) : activeResult ? (
            <>
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  {activeResult.source === 'gemini' ? (
                    <>
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Gemini IA</span>
                    </>
                  ) : (
                    <>
                      <Cpu className="w-3 h-3 text-sky-400" />
                      <span>Motor Local</span>
                    </>
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => runTool(activeTool, true)}
                  className="hover:text-slate-700 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer normal-case font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Regenerar</span>
                </button>
              </div>

              {/* #7 — RAIO-X DA PALAVRA ERRADA + FRASE CORRIGIDA */}
              {activeTool === 'xray' && (
                <div className="space-y-2.5">
                  <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                    {renderHighlightedStatement(
                      qData?.content,
                      activeResult.highlightSpan,
                      activeResult.highlightKind
                    )}
                  </p>

                  <div className="border-l-2 border-emerald-500/70 pl-3 py-0.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        Frase corrigida em 1 linha
                      </span>
                      {onSaveBizuText && activeResult.correctedSentence && (
                        <button
                          type="button"
                          data-testid="btn-save-xray-bizu"
                          onClick={() => {
                            onSaveBizuText(activeResult.correctedSentence);
                            setBizuSavedToast(true);
                          }}
                          className="text-[11px] font-semibold text-amber-600 dark:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>{bizuSavedToast ? 'Salvo como Bizu!' : 'Salvar como Bizu'}</span>
                        </button>
                      )}
                    </div>
                    <p className="font-medium text-slate-800 dark:text-slate-100 leading-snug">
                      {activeResult.correctedSentence}
                    </p>
                  </div>

                  {activeResult.explanation &&
                    activeResult.explanation.trim() !== String(activeResult.correctedSentence || '').trim() && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {activeResult.explanation}
                    </p>
                  )}
                </div>
              )}

              {/* #1 — MUTADOR DE QUESTÃO */}
              {activeTool === 'mutator' && Array.isArray(activeResult.variations) && (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                  {activeResult.variations.map((v, idx) => {
                    const picked = mutationAnswers[idx];
                    const isCorrectVar = picked && picked === v.correctChoice;
                    return (
                      <div key={v.id || idx} className={`${idx > 0 ? 'pt-3 mt-3' : ''} space-y-2`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-300">
                            {v.badge}
                          </span>
                          {picked && (
                            <span
                              className={`text-[11px] font-bold inline-flex items-center gap-1 ${
                                isCorrectVar ? 'text-emerald-500 dark:text-emerald-300' : 'text-red-500 dark:text-red-300'
                              }`}
                            >
                              {isCorrectVar ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                              Gab: {v.correctChoice}
                            </span>
                          )}
                        </div>

                        <p className="text-slate-800 dark:text-slate-100 leading-relaxed">{v.statement}</p>

                        <div className="flex items-center gap-2">
                          {['C', 'E'].map((letter) => (
                            <button
                              key={letter}
                              type="button"
                              data-testid={`mutation-choice-${idx}-${letter}`}
                              onClick={() =>
                                setMutationAnswers((prev) => ({ ...prev, [idx]: letter }))
                              }
                              className={`px-3 py-1 rounded-lg font-semibold text-[11px] border transition-colors cursor-pointer ${
                                picked === letter
                                  ? letter === v.correctChoice
                                    ? 'bg-emerald-600 text-white border-emerald-500'
                                    : 'bg-red-600 text-white border-red-500'
                                  : picked && letter === v.correctChoice
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-200 border-emerald-500/40'
                                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-transparent hover:border-purple-400/60'
                              }`}
                            >
                              {letter === 'C' ? 'Certo' : 'Errado'}
                            </button>
                          ))}
                        </div>

                        {picked && v.explanation && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed border-l-2 border-purple-400/50 pl-2.5">
                            {v.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* #9 — ADVOGADO DO DIABO */}
              {activeTool === 'devil' && (
                <div className="space-y-2.5">
                  <p className="text-orange-700 dark:text-orange-200 font-medium leading-relaxed">
                    {activeResult.challenge}
                  </p>

                  <div className="space-y-1.5">
                    {(activeResult.options || []).map((opt, idx) => {
                      const isSelected = devilPicked === opt.id;
                      return (
                        <button
                          key={opt.id || idx}
                          type="button"
                          data-testid={`devil-opt-${idx}`}
                          onClick={() => setDevilPicked(opt.id)}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            devilPicked
                              ? opt.isCorrect
                                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-100'
                                : isSelected
                                  ? 'bg-red-500/15 border-red-500/50 text-red-700 dark:text-red-100'
                                  : 'bg-transparent border-slate-200 dark:border-slate-800 text-slate-400'
                              : 'bg-slate-100/70 dark:bg-slate-800/60 border-transparent text-slate-700 dark:text-slate-200 hover:border-orange-400/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {devilPicked && (
                    <div
                      data-testid="devil-verdict"
                      className="border-l-2 border-orange-400/70 pl-3 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-0.5"
                    >
                      <p className="font-semibold text-orange-600 dark:text-orange-300">{activeResult.verdict}</p>
                      {activeResult.takeaway && (
                        <p className="opacity-90">
                          <strong>Regra de ouro:</strong> {activeResult.takeaway}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* #14 — APLICAR EM OCORRÊNCIA NA BR */}
              {activeTool === 'occurrence' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                    <span className="font-mono font-bold text-sky-600 dark:text-sky-300">
                      🚔 {activeResult.highway}
                    </span>
                    <span className="text-slate-400">{activeResult.legalBasis}</span>
                  </div>

                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{activeResult.scenario}</p>

                  <p className="border-l-2 border-sky-500/60 pl-3 py-0.5 text-slate-800 dark:text-slate-100 font-medium leading-relaxed">
                    {activeResult.assertion}
                  </p>

                  <div className="flex items-center gap-2">
                    {['C', 'E'].map((letter) => (
                      <button
                        key={letter}
                        type="button"
                        data-testid={`occurrence-choice-${letter}`}
                        onClick={() => setOccurrencePicked(letter)}
                        className={`px-3 py-1 rounded-lg font-semibold text-[11px] border transition-colors cursor-pointer ${
                          occurrencePicked === letter
                            ? letter === activeResult.correctChoice
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : 'bg-red-600 text-white border-red-500'
                            : occurrencePicked && letter === activeResult.correctChoice
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-200 border-emerald-500/40'
                              : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-transparent hover:border-sky-400/60'
                        }`}
                      >
                        {letter === 'C' ? 'Certo' : 'Errado'}
                      </button>
                    ))}
                  </div>

                  {occurrencePicked && (
                    <div
                      data-testid="occurrence-feedback"
                      className={`border-l-2 pl-3 py-0.5 text-[11px] leading-relaxed ${
                        occurrencePicked === activeResult.correctChoice
                          ? 'border-emerald-500 text-emerald-700 dark:text-emerald-200'
                          : 'border-amber-500 text-amber-700 dark:text-amber-200'
                      }`}
                    >
                      <p className="font-bold">
                        {occurrencePicked === activeResult.correctChoice
                          ? '✅ Conduta policial correta!'
                          : `❌ Gabarito da ocorrência: ${activeResult.correctChoice === 'C' ? 'Certo' : 'Errado'}`}
                      </p>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{activeResult.explanation}</p>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
