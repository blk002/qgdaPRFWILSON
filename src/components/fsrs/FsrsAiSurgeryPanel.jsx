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

// Painel Cirúrgico pós-resposta do FSRS:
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

  // Reseta estado interativo quando muda a questão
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
          className={`px-1 py-0.5 rounded font-bold ${
            kind === 'erro'
              ? 'bg-red-500/30 text-red-100 border-b-2 border-red-400'
              : 'bg-emerald-500/30 text-emerald-100 border-b-2 border-emerald-400'
          }`}
        >
          {match}
        </mark>
        {after}
      </span>
    );
  };

  return (
    <div data-testid="fsrs-ai-surgery-panel" className="mt-3 space-y-2.5">
      {/* Barra de Ações Cirúrgicas */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="btn-fsrs-xray"
            onClick={() => runTool('xray')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              activeTool === 'xray'
                ? 'bg-rose-600 text-white border-rose-400 shadow-xs'
                : 'bg-black/30 text-rose-200 border-rose-500/30 hover:border-rose-400/70'
            }`}
          >
            <Microscope className="w-3.5 h-3.5" />
            <span>Raio-X do Erro</span>
          </button>

          <button
            type="button"
            data-testid="btn-fsrs-mutator"
            onClick={() => runTool('mutator')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              activeTool === 'mutator'
                ? 'bg-purple-600 text-white border-purple-400 shadow-xs'
                : 'bg-black/30 text-purple-200 border-purple-500/30 hover:border-purple-400/70'
            }`}
          >
            <Dna className="w-3.5 h-3.5" />
            <span>Mutar Questão</span>
          </button>

          <button
            type="button"
            data-testid="btn-fsrs-devil"
            onClick={() => runTool('devil')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              activeTool === 'devil'
                ? 'bg-orange-600 text-white border-orange-400 shadow-xs'
                : 'bg-black/30 text-orange-200 border-orange-500/30 hover:border-orange-400/70'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Advogado do Diabo</span>
            {devilRecommended && (
              <span className="text-[9px] uppercase px-1 py-0.2 rounded bg-orange-400/25 text-orange-100">
                Dúvida
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="btn-fsrs-occurrence"
            onClick={() => runTool('occurrence')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              activeTool === 'occurrence'
                ? 'bg-sky-600 text-white border-sky-400 shadow-xs'
                : occurrenceHighlight
                  ? 'bg-sky-500/15 text-sky-200 border-sky-500/35 hover:border-sky-400/70'
                  : 'bg-black/30 text-slate-200 border-white/15 hover:border-sky-400/60'
            }`}
          >
            <Siren className="w-3.5 h-3.5" />
            <span>Aplicar na BR</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="btn-toggle-gemini-key"
          onClick={() => setShowKeyBox((v) => !v)}
          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
            hasKey
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : 'bg-black/25 text-slate-300 border-white/15 hover:border-white/30'
          }`}
          title="Configurar chave Gemini IA (Google AI Studio)"
        >
          <KeyRound className="w-3 h-3" />
          <span>{hasKey ? 'Gemini IA Ativo' : 'Chave Gemini'}</span>
        </button>
      </div>

      {/* Micro-painel de Chave Gemini */}
      {showKeyBox && (
        <div className="p-2.5 rounded-xl bg-black/40 border border-white/15 text-xs space-y-2">
          <p className="text-[11px] text-slate-300">
            Cole sua chave gratuita do <strong>Google AI Studio</strong> (mesma usada no Scanner OCR). Sem chave, os modos funcionam offline via motor local.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={handleSaveKey}
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-[11px] cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </div>
      )}

      {/* Área de Conteúdo da Ferramenta Ativa */}
      {activeTool && (
        <div
          data-testid={`fsrs-ai-body-${activeTool}`}
          className="p-3.5 rounded-xl bg-slate-950/70 border border-white/15 text-xs space-y-3"
        >
          {loadingTool === activeTool ? (
            <div className="py-5 flex items-center justify-center gap-2 text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
              <span>Analisando questão...</span>
            </div>
          ) : activeResult ? (
            <>
              {/* Cabeçalho de Origem + Regenerar */}
              <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-300">
                  {activeResult.source === 'gemini' ? (
                    <>
                      <Sparkles className="w-3 h-3 text-amber-300" />
                      <span>Gerado por Gemini IA</span>
                    </>
                  ) : (
                    <>
                      <Cpu className="w-3 h-3 text-sky-300" />
                      <span>Motor Local (Offline)</span>
                    </>
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => runTool(activeTool, true)}
                  className="text-[10px] font-bold text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Regenerar</span>
                </button>
              </div>

              {/* #7 — RAIO-X DA PALAVRA ERRADA + FRASE CORRIGIDA EM 1 LINHA */}
              {activeTool === 'xray' && (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-lg bg-black/35 border border-white/10 leading-relaxed text-slate-100">
                    {renderHighlightedStatement(
                      qData?.content,
                      activeResult.highlightSpan,
                      activeResult.highlightKind
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-100 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        Frase Corrigida em 1 Linha
                      </span>
                      {onSaveBizuText && activeResult.correctedSentence && (
                        <button
                          type="button"
                          data-testid="btn-save-xray-bizu"
                          onClick={() => {
                            onSaveBizuText(activeResult.correctedSentence);
                            setBizuSavedToast(true);
                          }}
                          className="text-[10px] font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>{bizuSavedToast ? 'Salvo como Bizu!' : 'Salvar como Bizu'}</span>
                        </button>
                      )}
                    </div>
                    <p className="font-semibold leading-snug">{activeResult.correctedSentence}</p>
                  </div>

                  {activeResult.explanation &&
                    activeResult.explanation.trim() !== String(activeResult.correctedSentence || '').trim() && (
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {activeResult.explanation}
                    </p>
                  )}
                </div>
              )}

              {/* #1 — MUTADOR DE QUESTÃO */}
              {activeTool === 'mutator' && Array.isArray(activeResult.variations) && (
                <div className="space-y-3">
                  {activeResult.variations.map((v, idx) => {
                    const picked = mutationAnswers[idx];
                    const isCorrectVar = picked && picked === v.correctChoice;
                    return (
                      <div
                        key={v.id || idx}
                        className="p-3 rounded-xl bg-black/35 border border-purple-500/25 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                            {v.badge}
                          </span>
                          {picked && (
                            <span
                              className={`text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                                isCorrectVar ? 'text-emerald-300' : 'text-red-300'
                              }`}
                            >
                              {isCorrectVar ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              Gab: {v.correctChoice}
                            </span>
                          )}
                        </div>

                        <p className="text-slate-100 leading-relaxed">{v.statement}</p>

                        <div className="flex items-center gap-2">
                          {['C', 'E'].map((letter) => (
                            <button
                              key={letter}
                              type="button"
                              data-testid={`mutation-choice-${idx}-${letter}`}
                              onClick={() =>
                                setMutationAnswers((prev) => ({ ...prev, [idx]: letter }))
                              }
                              className={`px-3 py-1 rounded-lg font-bold text-[11px] border transition-colors cursor-pointer ${
                                picked === letter
                                  ? letter === v.correctChoice
                                    ? 'bg-emerald-600 text-white border-emerald-400'
                                    : 'bg-red-600 text-white border-red-400'
                                  : picked && letter === v.correctChoice
                                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                                    : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-purple-400'
                              }`}
                            >
                              {letter === 'C' ? 'Certo' : 'Errado'}
                            </button>
                          ))}
                        </div>

                        {picked && v.explanation && (
                          <p className="text-[11px] text-slate-300 leading-relaxed pt-1 border-t border-white/10">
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
                  <p className="text-orange-200 font-semibold leading-relaxed">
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
                          className={`w-full text-left p-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            devilPicked
                              ? opt.isCorrect
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                                : isSelected
                                  ? 'bg-red-500/20 border-red-400 text-red-100'
                                  : 'bg-black/25 border-white/10 text-slate-400'
                              : 'bg-black/30 border-white/15 text-slate-200 hover:border-orange-400/60'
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
                      className="p-2.5 rounded-lg bg-black/35 border border-white/10 text-[11px] text-slate-200 space-y-1"
                    >
                      <p className="font-bold text-orange-300">{activeResult.verdict}</p>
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
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-200 border border-sky-500/35 font-mono text-[10px] font-bold">
                      🚔 {activeResult.highway}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {activeResult.legalBasis}
                    </span>
                  </div>

                  <p className="text-slate-200 leading-relaxed">{activeResult.scenario}</p>

                  <div className="p-2.5 rounded-lg bg-black/35 border border-sky-500/25 text-slate-100 font-medium leading-relaxed">
                    {activeResult.assertion}
                  </div>

                  <div className="flex items-center gap-2">
                    {['C', 'E'].map((letter) => (
                      <button
                        key={letter}
                        type="button"
                        data-testid={`occurrence-choice-${letter}`}
                        onClick={() => setOccurrencePicked(letter)}
                        className={`px-3 py-1.5 rounded-lg font-bold text-[11px] border transition-colors cursor-pointer ${
                          occurrencePicked === letter
                            ? letter === activeResult.correctChoice
                              ? 'bg-emerald-600 text-white border-emerald-400'
                              : 'bg-red-600 text-white border-red-400'
                            : occurrencePicked && letter === activeResult.correctChoice
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                              : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-sky-400'
                        }`}
                      >
                        {letter === 'C' ? 'Certo' : 'Errado'}
                      </button>
                    ))}
                  </div>

                  {occurrencePicked && (
                    <div
                      data-testid="occurrence-feedback"
                      className={`p-2.5 rounded-lg border text-[11px] leading-relaxed ${
                        occurrencePicked === activeResult.correctChoice
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-100'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-100'
                      }`}
                    >
                      <p className="font-bold">
                        {occurrencePicked === activeResult.correctChoice
                          ? '✅ Conduta policial correta!'
                          : `❌ Gabarito da ocorrência: ${activeResult.correctChoice === 'C' ? 'Certo' : 'Errado'}`}
                      </p>
                      <p className="mt-0.5">{activeResult.explanation}</p>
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
