import React, { useState, useMemo, useEffect } from 'react';
import { useStore, cleanAlternativeText } from '../store/useStore';
import { findCourseVideoMatch } from '../utils/caveiraAnalytics';
import { getSafeExternalUrl } from '../lib/safeUrl';
import { decodeHtmlEntities, getSafeImageUrl } from '../lib/htmlEntities';
import { getErrorCauseMeta } from '../lib/errorAutopsy';
import { analyzeQuestionErrorFocus, evaluateLuckyHitAudit } from '../lib/luckyHitDetector';
import { detectOutdatedLawRisk } from '../lib/outdatedLawRadar';
import { findHitPrecedentsForQuestion } from '../lib/precedentDetective';
import { splitStatementIntoClauses, evaluateErrorHuntSelection } from '../lib/questionAiService';
import FsrsErrorHuntMode from './fsrs/FsrsErrorHuntMode';
import FsrsPrecedentCard from './fsrs/FsrsPrecedentCard';
import FsrsAiSurgeryPanel from './fsrs/FsrsAiSurgeryPanel';
import { BrainCircuit, CheckCircle2, XCircle, ArrowRight, ArrowUpRight, Calendar, Save, Video, FileText, ChevronDown, ChevronUp, AlertTriangle, Crosshair } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const KNOWN_CAVEIRA_ALTERNATIVES = {
  Q111903: [
    { letter: 'A', text: 'Integrated Development Environment.' },
    { letter: 'B', text: 'Infrastructure as a Service.' },
    { letter: 'C', text: 'Platform as a Service.' },
    { letter: 'D', text: 'Azure Cloud Services.' },
    { letter: 'E', text: 'Software as a Service.' }
  ],
  Q112072: [
    { letter: 'A', text: 'Resumo de mensagem.' },
    { letter: 'B', text: 'Certificado digital.' },
    { letter: 'C', text: 'Envelope digital.' },
    { letter: 'D', text: 'Cifragem simétrica.' },
    { letter: 'E', text: 'Senha de uso único.' }
  ]
};

export default function CaveiraReviewQuestionModal({ review, onClose, inline = false, onCompleted }) {
  const { handleReviewSubmit, caveiraQuestions = [], caveiraCourseIndexMap = {}, subjects = {}, updateCaveiraQuestion, updateFsrsCard, getLocalDateStr, getTodayDate } = useStore();

  // Resolve dados completos da questão mesmo se o cartão for antigo (pré-migração)
  const qData = useMemo(() => {
    const idMatch =
      String(review.caveiraQuestionId || '').match(/Q\d+/i) ||
      String(review.questionData?.id || '').match(/Q\d+/i) ||
      String(review.id || '').match(/Q\d+/i) ||
      String(review.topicName || '').match(/Q\d+/i);
    const qId = idMatch ? idMatch[0].toUpperCase() : (review.questionData?.id || review.caveiraQuestionId || review.id);
    const qIdUpper = String(qId || '').toUpperCase();

    const storeMatch = caveiraQuestions.find(q => String(q.id || '').toUpperCase() === qIdUpper);

    let parsedContent = '';
    let parsedCorrect = 'C';
    let parsedUser = 'E';
    if (review.notes) {
      const enunMatch = review.notes.match(/Enunciado:\s*([\s\S]*?)(?:\nGabarito:|$)/i);
      if (enunMatch) parsedContent = enunMatch[1].trim();
      const gabMatch = review.notes.match(/Gabarito:\s*([A-E])\s*\(Voc[eê] marcou:\s*([A-E])\)/i);
      if (gabMatch) {
        parsedCorrect = gabMatch[1].toUpperCase();
        parsedUser = gabMatch[2].toUpperCase();
      }
    }

    const rawTitleClean = String(review.topicName || '').replace(/^\[Caveira\s*Q?\d*\]\s*/i, '').trim();
    const titleParts = rawTitleClean.split(/\s*(?:->|➔)\s*/);
    const fallbackSub = review.customSubjectName || titleParts[0] || 'Questão Caveira';
    const fallbackTop = titleParts.slice(1).join(' ➔ ') || fallbackSub;

    const rawAlts = storeMatch?.alternatives || review.questionData?.alternatives || KNOWN_CAVEIRA_ALTERNATIVES[qId] || null;
    const validAlts = Array.isArray(rawAlts) && rawAlts.some(a => a && a.text && a.text.trim() !== '' && a.text.trim().toUpperCase() !== a.letter)
      ? rawAlts.map(alt => ({
          ...alt,
          text: decodeHtmlEntities(cleanAlternativeText(alt?.text || alt?.label || '', alt?.letter))
        }))
      : (KNOWN_CAVEIRA_ALTERNATIVES[qId] || null);

    return {
      id: qId,
      content: decodeHtmlEntities(storeMatch?.content || review.questionData?.content || parsedContent || rawTitleClean),
      supportingContent: decodeHtmlEntities(
        storeMatch
          ? (storeMatch.supportingContent ?? '')
          : (review.questionData?.supportingContent || '')
      ),
      supportingImages: storeMatch && Array.isArray(storeMatch.supportingImages)
        ? storeMatch.supportingImages
        : (Array.isArray(review.questionData?.supportingImages) ? review.questionData.supportingImages : []),
      contentImages: storeMatch && Array.isArray(storeMatch.contentImages)
        ? storeMatch.contentImages
        : (Array.isArray(review.questionData?.contentImages) ? review.questionData.contentImages : []),
      alternatives: validAlts,
      userChoice: storeMatch?.userChoice || review.questionData?.userChoice || parsedUser,
      correctChoice: storeMatch?.correctChoice || review.questionData?.correctChoice || parsedCorrect,
      subject: storeMatch?.subject || review.questionData?.subject || fallbackSub,
      topic: storeMatch?.topic || review.questionData?.topic || fallbackTop,
      canonicalSubject: review.customSubjectName || storeMatch?.canonicalSubject || review.questionData?.canonicalSubject || fallbackSub,
      banca: storeMatch?.banca || review.questionData?.banca || '',
      ano: storeMatch?.ano || review.questionData?.ano || '',
      hit: storeMatch ? Boolean(storeMatch.hit) : Boolean(review.questionData?.hit),
      confidence: storeMatch?.confidence || review.questionData?.confidence || 'sabia',
      errorReason: storeMatch?.errorReason || review.questionData?.errorReason || '',
      userNote: storeMatch?.userNote || review.questionData?.userNote || '',
      teacherComment: decodeHtmlEntities(storeMatch?.teacherComment || review.questionData?.teacherComment || ''),
      commentSource: storeMatch?.commentSource || review.questionData?.commentSource || '',
      communityCorrectPct: storeMatch?.communityCorrectPct ?? review.questionData?.communityCorrectPct ?? null,
      communityErrorPct: storeMatch?.communityErrorPct ?? review.questionData?.communityErrorPct ?? null,
      isPegadinha: Boolean(storeMatch?.isPegadinha ?? review.questionData?.isPegadinha),
      isAvoidableError: Boolean(storeMatch?.isAvoidableError ?? review.questionData?.isAvoidableError),
      attempts: Array.isArray(storeMatch?.attempts) ? storeMatch.attempts : (review.questionData?.attempts || []),
      courseVideoUrl: storeMatch?.courseVideoUrl || review.questionData?.courseVideoUrl || '',
      courseTimestampSec: storeMatch?.courseTimestampSec ?? review.questionData?.courseTimestampSec,
      mirrorProven: Boolean(storeMatch?.mirrorProven ?? review.questionData?.mirrorProven ?? review.mirrorDowngraded),
      mirrorQuestionId: storeMatch?.mirrorQuestionId || review.questionData?.mirrorQuestionId || ''
    };
  }, [review, caveiraQuestions]);

  const videoMatch = useMemo(
    () => findCourseVideoMatch(qData, caveiraCourseIndexMap, subjects),
    [qData, caveiraCourseIndexMap, subjects]
  );
  
  // Opção marcada nesta rodada de revisão
  const [selectedChoice, setSelectedChoice] = useState(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isEditingBizu, setIsEditingBizu] = useState(false);
  const [bizuDraft, setBizuDraft] = useState('');
  const [isEditingTeacherComment, setIsEditingTeacherComment] = useState(false);
  const [teacherCommentDraft, setTeacherCommentDraft] = useState('');
  const [isSupportOpen, setIsSupportOpen] = useState(true);
  const [zoomedImageUrl, setZoomedImageUrl] = useState('');
  const [isEditingSupport, setIsEditingSupport] = useState(false);
  const [supportTextDraft, setSupportTextDraft] = useState('');
  const [supportImageUrlDraft, setSupportImageUrlDraft] = useState('');
  const [pickedErrorAxis, setPickedErrorAxis] = useState(null);
  const [luckyAuditOverride, setLuckyAuditOverride] = useState(false);
  const [errorHuntEnabled, setErrorHuntEnabled] = useState(false);
  const [errorHuntPickedIndex, setErrorHuntPickedIndex] = useState(null);
  const [activeAiTool, setActiveAiTool] = useState(null);
  const [xrayData, setXrayData] = useState(null);
  const [trackedReviewId, setTrackedReviewId] = useState(review?.id);

  if (trackedReviewId !== review?.id) {
    setTrackedReviewId(review?.id);
    setSelectedChoice(null);
    setHasSubmitted(false);
    setPickedErrorAxis(null);
    setLuckyAuditOverride(false);
    setErrorHuntEnabled(false);
    setErrorHuntPickedIndex(null);
    setActiveAiTool(null);
    setXrayData(null);
  }

  const safeSupportImages = useMemo(
    () => (Array.isArray(qData.supportingImages) ? qData.supportingImages.map((u) => getSafeImageUrl(u)).filter(Boolean) : []),
    [qData.supportingImages]
  );
  const safeContentImages = useMemo(
    () => (Array.isArray(qData.contentImages) ? qData.contentImages.map((u) => getSafeImageUrl(u)).filter(Boolean) : []),
    [qData.contentImages]
  );
  const hasSupport = Boolean(qData.supportingContent || safeSupportImages.length > 0);

  const correctChoice = (qData.correctChoice || 'C').toUpperCase();
  const userPrevChoice = (qData.userChoice || '').toUpperCase();
  const hasFullAlternatives = Array.isArray(qData.alternatives) && qData.alternatives.length > 2;
  const bancaUpper = (qData.banca || '').toUpperCase();
  const isKnownMultipleChoiceBanca = ['FGV', 'FCC', 'VUNESP', 'CESGRANRIO', 'IBFC', 'AOCP', 'IDECAN', 'QUADRIX', 'CONSULPLAN', 'OBJETIVA', 'FUNDATEC'].some(b => bancaUpper.includes(b));
  const isMultipleChoiceLetters =
    hasFullAlternatives ||
    ['A', 'B', 'D'].includes(correctChoice) ||
    ['A', 'B', 'D'].includes(userPrevChoice) ||
    isKnownMultipleChoiceBanca;
  const isCebraspeStyle = !isMultipleChoiceLetters;
  const isHit = selectedChoice === correctChoice;

  const luckyAuditAnalysis = useMemo(() => {
    if (!isCebraspeStyle || correctChoice !== 'E') return null;
    return analyzeQuestionErrorFocus(qData);
  }, [isCebraspeStyle, correctChoice, qData]);

  const luckyAuditResult = useMemo(() => {
    if (!luckyAuditAnalysis || !pickedErrorAxis) return null;
    return evaluateLuckyHitAudit(luckyAuditAnalysis, pickedErrorAxis);
  }, [luckyAuditAnalysis, pickedErrorAxis]);

  const isLuckyHitFlagged = Boolean(isHit && luckyAuditResult?.isLuckyHit && !luckyAuditOverride);

  // #11 Radar de Questão Desatualizada
  const outdatedRisk = useMemo(() => detectOutdatedLawRisk(qData), [qData]);

  // #17 Detetive de Precedentes (100% Local)
  const hitPrecedents = useMemo(
    () => findHitPrecedentsForQuestion(qData, caveiraQuestions),
    [qData, caveiraQuestions]
  );

  // #8 Modo "Caça ao Erro" (segmentos clicáveis)
  const statementClauses = useMemo(
    () => splitStatementIntoClauses(qData.content),
    [qData.content]
  );

  const errorHuntEvaluation = useMemo(() => {
    if (!hasSubmitted || errorHuntPickedIndex === null) return null;
    return evaluateErrorHuntSelection(qData, statementClauses, errorHuntPickedIndex, xrayData);
  }, [hasSubmitted, errorHuntPickedIndex, qData, statementClauses, xrayData]);

  // Simulação do agendamento FSRS para todos os graus (1: Repetir, 2: Difícil, 3: Bom, 4: Fácil)
  const fsrsOptions = useMemo(() => {
    if (!hasSubmitted) return null;
    const buildOption = (rating) => {
      const pred = updateFsrsCard(review, rating);
      const nextDate = getTodayDate ? getTodayDate() : new Date();
      nextDate.setDate(nextDate.getDate() + pred.nextInterval);
      const nextDateStr = getLocalDateStr(nextDate);
      const [y, m, d] = nextDateStr.split('-');
      return {
        ...pred,
        formattedDate: `${d}/${m}/${y}`,
        shortDate: `${d}/${m}`
      };
    };
    return {
      1: buildOption(1), // Repetir (performance 0.0)
      2: buildOption(2), // Difícil (performance 0.65)
      3: buildOption(3), // Bom (performance 0.85)
      4: buildOption(4)  // Fácil (performance 1.0)
    };
  }, [hasSubmitted, review, updateFsrsCard, getLocalDateStr, getTodayDate]);

  const fsrsPreview = fsrsOptions ? (isHit ? fsrsOptions[3] : fsrsOptions[1]) : null;

  const handleSubmitAnswer = () => {
    if (!selectedChoice) return;
    setHasSubmitted(true);
  };

  const handleFinishReview = (customPerformance, meta = {}) => {
    // 1.0 = Fácil (rating 4), 0.85 = Bom (rating 3), 0.65 = Difícil (rating 2), 0.0 = Repetir (rating 1)
    const performance = typeof customPerformance === 'number'
      ? customPerformance
      : (isHit && !isLuckyHitFlagged ? 0.85 : 0.0);
    const submitMeta = isLuckyHitFlagged && meta?.luckyHit !== false ? { luckyHit: true, ...meta } : meta;
    handleReviewSubmit(review.id, performance, submitMeta);
    if (onCompleted) onCompleted();
    if (onClose) onClose();
  };

  // Atalhos de teclado (A-E / C-E para selecionar, Enter para confirmar, 1/2/3/Enter para graduar FSRS)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (zoomedImageUrl) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setZoomedImageUrl('');
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (inline && document.querySelector('[aria-modal="true"]')) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toUpperCase();
      if (!hasSubmitted) {
        if (isCebraspeStyle && (key === 'C' || key === 'E')) {
          e.preventDefault();
          setSelectedChoice(key);
        } else if (!isCebraspeStyle && ['A', 'B', 'C', 'D', 'E'].includes(key)) {
          e.preventDefault();
          setSelectedChoice(key);
        } else if (e.key === 'Enter' && selectedChoice) {
          e.preventDefault();
          setHasSubmitted(true);
        }
      } else {
        if (activeAiTool !== null) return;
        if (isHit && !isLuckyHitFlagged && key === '1') {
          e.preventDefault();
          handleReviewSubmit(review.id, 0.65);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (isHit && !isLuckyHitFlagged && key === '2') {
          e.preventDefault();
          handleReviewSubmit(review.id, 0.85);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (isHit && !isLuckyHitFlagged && key === '3') {
          e.preventDefault();
          handleReviewSubmit(review.id, 1.0);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (isLuckyHitFlagged) {
            handleReviewSubmit(review.id, 0.0, { luckyHit: true });
          } else {
            const performance = isHit ? 0.85 : 0.0;
            handleReviewSubmit(review.id, performance);
          }
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasSubmitted, isCebraspeStyle, selectedChoice, isHit, isLuckyHitFlagged, activeAiTool, review.id, handleReviewSubmit, onCompleted, onClose, inline, zoomedImageUrl]);

  const handleSaveSupport = () => {
    if (qData.id) {
      const parsedImgs = supportImageUrlDraft
        .split(/\r?\n/)
        .map((line) => getSafeImageUrl(line.trim()))
        .filter(Boolean)
        .slice(0, 8);
      updateCaveiraQuestion(qData.id, {
        supportingContent: supportTextDraft.trim(),
        supportingImages: parsedImgs,
      });
    }
    setIsEditingSupport(false);
    setIsSupportOpen(true);
  };

  const handleSaveBizu = () => {
    if (qData.id) {
      updateCaveiraQuestion(qData.id, { userNote: bizuDraft.trim() });
    }
    setIsEditingBizu(false);
  };

  const handleSaveTeacherComment = () => {
    if (qData.id) {
      updateCaveiraQuestion(qData.id, { teacherComment: teacherCommentDraft.trim() });
    }
    setIsEditingTeacherComment(false);
  };

  const cardInner = (
    <motion.div
      initial={{ scale: inline ? 0.99 : 0.95, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: inline ? 0.99 : 0.95, opacity: 0 }}
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl w-full p-5 sm:p-7 flex flex-col font-sans ${
        inline ? '' : 'max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar'
      }`}
    >
        {/* Cabeçalho do Card de Revisão */}
        <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="bg-purple-600/15 text-purple-400 border border-purple-500/25 text-xs font-black uppercase px-2.5 py-1 rounded-lg flex items-center gap-1.5">
              <BrainCircuit className="w-3.5 h-3.5" /> FSRS • Refazer Questão
            </span>
            <span className="font-mono text-xs font-black text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-lg">
              {qData.id || review.id}
            </span>
            <span className="text-[11px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-850 px-2.5 py-1 rounded-lg">
              {qData.canonicalSubject || qData.subject || 'PRF'}
            </span>
            {qData.hit && qData.confidence === 'chute' ? (
              <span className="text-[11px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg">
                🎲 Acertou no Chute
              </span>
            ) : qData.hit && qData.confidence === 'duvida' ? (
              <span className="text-[11px] font-black uppercase bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 px-2.5 py-1 rounded-lg">
                🤔 Acertou com Dúvida
              </span>
            ) : qData.hit ? (
              <span className="text-[11px] font-black uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                ✓ Acertou • Revisão Manual
              </span>
            ) : (
              <>
                <span className="text-[11px] font-black uppercase bg-red-500/15 text-red-400 border border-red-500/25 px-2.5 py-1 rounded-lg">
                  ✗ Errou no Caveira
                </span>
                {qData.errorReason && (() => {
                  const meta = getErrorCauseMeta(qData.errorReason);
                  return (
                    <span className={`text-[10px] font-black uppercase border px-2 py-1 rounded-lg ${meta.badgeClass}`} title={`Autópsia do erro: ${meta.label}`}>
                      {meta.icon} {meta.shortLabel}
                    </span>
                  );
                })()}
              </>
            )}
            {qData.isAvoidableError && (
              <span className="text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-1 rounded-lg">
                ⚠️ Erro Evitável ({qData.communityCorrectPct}% acertaram)
              </span>
            )}
            {qData.isPegadinha && (
              <span className="text-[10px] font-black uppercase bg-purple-500/15 text-purple-300 border border-purple-500/30 px-2 py-1 rounded-lg">
                💀 Pegadinha ({qData.communityErrorPct}% erraram)
              </span>
            )}
            {Array.isArray(qData.attempts) && qData.attempts.length >= 2 && (
              <span className="text-[10px] font-mono font-bold bg-slate-800/80 text-slate-200 border border-slate-700 px-2 py-1 rounded-lg">
                {qData.attempts.slice(-4).map(a => a?.hit ? '✓' : '✗').join(' → ')} ({qData.attempts.length}x)
              </span>
            )}
            {videoMatch && getSafeExternalUrl(videoMatch.url) && (
              <a
                href={getSafeExternalUrl(videoMatch.url)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  try { navigator.clipboard?.writeText(`${videoMatch.mmss} ${videoMatch.topicLabel}`); } catch (_) {}
                  if (videoMatch.seconds > 0) {
                    try {
                      const cidMatch = String(videoMatch.url || '').match(/\/courses\/(\d+)/i);
                      window.postMessage(
                        {
                          source: 'QG_WEB_APP',
                          type: 'QG_PRF_PREPARE_VIDEO_SEEK',
                          payload: {
                            seconds: videoMatch.seconds,
                            courseId: cidMatch?.[1] || '',
                            lessonTitle: videoMatch.lessonTitle || '',
                            topicLabel: videoMatch.topicLabel || '',
                          },
                        },
                        window.location.origin
                      );
                    } catch (_) {}
                  }
                }}
                className="group inline-flex items-center gap-1.5 text-[10px] font-black uppercase bg-sky-500/12 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/30 hover:border-sky-500/50 hover:shadow-xs active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 pl-1.5 pr-2 py-1 rounded-lg transition-all duration-200 cursor-pointer"
                title={`Ir para ${videoMatch.lessonTitle} (${videoMatch.topicLabel || videoMatch.mmss})`}
              >
                <span className="w-4 h-4 rounded-full bg-sky-500/20 text-sky-600 dark:text-sky-300 group-hover:bg-sky-600 dark:group-hover:bg-sky-400 group-hover:text-white dark:group-hover:text-slate-950 group-hover:scale-110 flex items-center justify-center shrink-0 transition-all duration-200">
                  <Video className="w-2.5 h-2.5" />
                </span>
                <span className="group-hover:translate-x-0.5 transition-transform duration-200">
                  {videoMatch.seconds > 0 ? `Aula · ${videoMatch.mmss}` : 'Rever na Aula'}
                </span>
                <ArrowUpRight className="w-3 h-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-200" />
              </a>
            )}
            {qData.mirrorProven && (
              <span
                className="text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-1 rounded-lg"
                title={qData.mirrorQuestionId ? `Questão-espelho ${qData.mirrorQuestionId} superada` : 'Questão-espelho superada'}
              >
                🪞 Espelho {qData.mirrorQuestionId || '✓'}
              </span>
            )}
          </div>

          {!inline && onClose && (
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white text-sm p-1 rounded-lg transition-colors cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        {/* Trilha do Assunto */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="text-xs font-normal normal-case text-slate-500 dark:text-slate-400">
            📂 {qData.subject} {qData.topic && qData.topic !== qData.subject ? `➔ ${qData.topic}` : ''}
          </p>
          {!hasSupport && !isEditingSupport && (
            <button
              type="button"
              onClick={() => {
                setSupportTextDraft(qData.supportingContent || '');
                setSupportImageUrlDraft(safeSupportImages.join('\n'));
                setIsEditingSupport(true);
              }}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
            >
              + Adicionar texto/imagem de apoio
            </button>
          )}
        </div>

        {/* #11 Radar de Questão Desatualizada */}
        {outdatedRisk && (
          <div
            data-testid="outdated-law-banner"
            className={`mb-4 p-3 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              outdatedRisk.riskLevel === 'alto'
                ? 'bg-amber-500/12 border-amber-500/40 text-amber-200'
                : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-amber-100">
                  ⚠️ Atenção: possível questão desatualizada ({outdatedRisk.lawLabel}
                  {outdatedRisk.year ? ` · Questão ${outdatedRisk.year}` : ''})
                </p>
                <p className="text-[11px] opacity-90 leading-snug">{outdatedRisk.summary}</p>
              </div>
            </div>
            {qData.id && (
              <button
                type="button"
                data-testid="btn-confirm-law-status"
                onClick={() => updateCaveiraQuestion(qData.id, { lawStatusConfirmed: true })}
                className="px-2.5 py-1.5 rounded-lg bg-black/30 hover:bg-black/50 border border-amber-400/40 text-[10px] font-black uppercase tracking-wider text-amber-100 shrink-0 cursor-pointer"
              >
                ✓ Marcar como conferida
              </button>
            )}
          </div>
        )}

        {/* Texto / Conteúdo de Apoio */}
        {isEditingSupport ? (
          <div className="mb-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-850 border border-sky-500/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-sky-600 dark:text-sky-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" /> Texto / Conteúdo de Apoio
              </span>
            </div>
            <textarea
              rows={4}
              autoFocus
              value={supportTextDraft}
              onChange={(e) => setSupportTextDraft(e.target.value)}
              placeholder="Cole o texto de apoio da questão (ou abra a questão no Projeto Caveira com a extensão v3.6.5 para capturar automaticamente)..."
              className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-sky-500/30 rounded-xl p-2.5 text-xs text-slate-800 dark:text-white outline-none resize-y"
            />
            <textarea
              rows={2}
              value={supportImageUrlDraft}
              onChange={(e) => setSupportImageUrlDraft(e.target.value)}
              placeholder="URL(s) da imagem/gráfico de apoio (https://..., uma por linha, opcional)"
              className="w-full bg-white dark:bg-black/40 border border-slate-200 dark:border-sky-500/30 rounded-xl p-2.5 text-xs font-mono text-slate-800 dark:text-white outline-none resize-y"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingSupport(false)}
                className="text-xs font-bold text-slate-400 hover:text-slate-700 dark:hover:text-white px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveSupport}
                className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Salvar Apoio
              </button>
            </div>
          </div>
        ) : hasSupport ? (
          <div className="mb-4 rounded-2xl border border-sky-500/25 bg-sky-500/[0.04] dark:bg-slate-850/90 overflow-hidden">
            <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-sky-500/15">
              <button
                type="button"
                onClick={() => setIsSupportOpen((v) => !v)}
                className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Texto / Conteúdo de Apoio</span>
                {safeSupportImages.length > 0 && (
                  <span className="text-[11px] font-mono opacity-75">
                    ({safeSupportImages.length} {safeSupportImages.length === 1 ? 'imagem' : 'imagens'})
                  </span>
                )}
                {isSupportOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSupportTextDraft(qData.supportingContent || '');
                  setSupportImageUrlDraft(safeSupportImages.join('\n'));
                  setIsEditingSupport(true);
                }}
                className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300 hover:underline cursor-pointer"
              >
                Editar
              </button>
            </div>
            {isSupportOpen && (
              <div className="p-4 space-y-3">
                {qData.supportingContent && (
                  <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {qData.supportingContent}
                  </div>
                )}
                {safeSupportImages.length > 0 && (
                  <div className="flex flex-wrap gap-3">
                    {safeSupportImages.map((imgUrl, idx) => (
                      <button
                        key={`${imgUrl}-${idx}`}
                        type="button"
                        onClick={() => setZoomedImageUrl(imgUrl)}
                        className="bg-white rounded-xl p-2.5 border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full"
                        title="Clique para ampliar gráfico/imagem"
                      >
                        <img
                          src={imgUrl}
                          alt={`Conteúdo de apoio ${idx + 1}`}
                          loading="lazy"
                          className="max-h-80 max-w-full object-contain mx-auto rounded-lg"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* Enunciado da Questão (ou #8 Modo Caça ao Erro) */}
        <div className="text-[15px] sm:text-[16px] font-medium text-slate-800 dark:text-slate-100 leading-[1.6] bg-slate-50 dark:bg-slate-850 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 mb-5 space-y-3">
          {errorHuntEnabled && statementClauses.length >= 2 ? (
            <FsrsErrorHuntMode
              clauses={statementClauses}
              selectedClauseIndex={errorHuntPickedIndex}
              onSelectClause={(idx) => setErrorHuntPickedIndex(idx)}
              hasSubmitted={hasSubmitted}
              evaluation={errorHuntEvaluation}
            />
          ) : (
            <div className="whitespace-pre-line">
              {qData.content || 'Sem texto de enunciado cadastrado.'}
            </div>
          )}

          {isCebraspeStyle && !hasSubmitted && selectedChoice === 'E' && statementClauses.length >= 2 && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                data-testid="btn-toggle-error-hunt"
                onClick={() => {
                  setErrorHuntEnabled((v) => !v);
                  setErrorHuntPickedIndex(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  errorHuntEnabled
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-amber-500/12 text-amber-300 border-amber-500/35 hover:border-amber-400'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>
                  {errorHuntEnabled
                    ? 'Modo Caça ao Erro ativo (clique no trecho falso acima)'
                    : '🎯 Caça ao Erro: apontar o trecho falso antes de confirmar'}
                </span>
              </button>
            </div>
          )}
          {safeContentImages.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-1">
              {safeContentImages.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  onClick={() => setZoomedImageUrl(imgUrl)}
                  className="bg-white rounded-xl p-2.5 border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full"
                  title="Clique para ampliar imagem"
                >
                  <img
                    src={imgUrl}
                    alt={`Imagem da questão ${idx + 1}`}
                    loading="lazy"
                    className="max-h-80 max-w-full object-contain mx-auto rounded-lg"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Alternativas Interativas */}
        <div className="space-y-2.5 mb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
            Selecione a alternativa correta:
          </p>

          {isCebraspeStyle ? (
            /* Estilo Cebraspe: Certo / Errado */
            <div className="grid grid-cols-2 gap-3">
              {[
                { letter: 'C', label: 'Certo' },
                { letter: 'E', label: 'Errado' }
              ].map(opt => {
                const isSelected = selectedChoice === opt.letter;
                let btnStyle = 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 hover:border-slate-400';

                if (hasSubmitted) {
                  if (opt.letter === correctChoice) {
                    btnStyle = 'border-emerald-500 bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-500/40';
                  } else if (isSelected && !isHit) {
                    btnStyle = 'border-red-500 bg-red-500/20 text-red-300 ring-2 ring-red-500/40';
                  }
                } else if (isSelected) {
                  btnStyle = 'border-purple-500 bg-purple-500/20 text-white ring-2 ring-purple-500/40';
                }

                return (
                  <button
                    key={opt.letter}
                    disabled={hasSubmitted}
                    onClick={() => setSelectedChoice(opt.letter)}
                    className={`p-4 rounded-xl border text-center font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${btnStyle}`}
                  >
                    <span className="w-6 h-6 rounded-md bg-black/20 flex items-center justify-center font-mono text-xs">
                      {opt.letter}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          ) : hasFullAlternatives ? (
            /* Estilo Múltipla Escolha com Texto Completo (A, B, C, D, E) */
            <div className="space-y-2">
              {qData.alternatives.map(alt => {
                const isSelected = selectedChoice === alt.letter;
                let btnStyle = 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 hover:border-slate-400 text-slate-700 dark:text-slate-200';

                if (hasSubmitted) {
                  if (alt.letter === correctChoice) {
                    btnStyle = 'border-emerald-500 bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-500/40';
                  } else if (isSelected && !isHit) {
                    btnStyle = 'border-red-500 bg-red-500/20 text-red-300 ring-2 ring-red-500/40';
                  }
                } else if (isSelected) {
                  btnStyle = 'border-purple-500 bg-purple-500/20 text-white ring-2 ring-purple-500/40';
                }

                return (
                  <button
                    key={alt.letter}
                    disabled={hasSubmitted}
                    onClick={() => setSelectedChoice(alt.letter)}
                    className={`w-full p-3 sm:p-3.5 rounded-xl border text-left text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-start gap-3 ${btnStyle}`}
                  >
                    <span className="w-6 h-6 rounded-md bg-black/20 shrink-0 flex items-center justify-center font-mono font-bold text-xs mt-0.5">
                      {alt.letter}
                    </span>
                    <span className="leading-snug">{cleanAlternativeText(alt.text || alt.label || alt.letter, alt.letter)}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Estilo Múltipla Escolha (Botões A, B, C, D, E para questões sem texto das alternativas salvo) */
            <div className="grid grid-cols-5 gap-2.5">
              {['A', 'B', 'C', 'D', 'E'].map(letter => {
                const isSelected = selectedChoice === letter;
                let btnStyle = 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 hover:border-slate-400 text-slate-700 dark:text-slate-200';

                if (hasSubmitted) {
                  if (letter === correctChoice) {
                    btnStyle = 'border-emerald-500 bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-500/40';
                  } else if (isSelected && !isHit) {
                    btnStyle = 'border-red-500 bg-red-500/20 text-red-300 ring-2 ring-red-500/40';
                  }
                } else if (isSelected) {
                  btnStyle = 'border-purple-500 bg-purple-500/20 text-white ring-2 ring-purple-500/40';
                }

                return (
                  <button
                    key={letter}
                    disabled={hasSubmitted}
                    onClick={() => setSelectedChoice(letter)}
                    className={`p-3.5 rounded-xl border text-center font-mono font-black text-sm transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${btnStyle}`}
                  >
                    <span>{letter}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Feedback Imediato pós-resposta */}
        <AnimatePresence>
          {hasSubmitted && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              className={`p-4 rounded-2xl border mb-5 ${
                isHit
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              <div className="flex items-center gap-2 mb-2 font-black text-sm">
                {isHit ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span>PARABÉNS! VOCÊ ACERTOU NA REVISÃO!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-red-400" />
                    <span>ATENÇÃO! VOCÊ ERROU NOVAMENTE!</span>
                  </>
                )}
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Gabarito oficial: <strong>{correctChoice}</strong> (Você marcou hoje: <strong>{selectedChoice}</strong>).
                {isHit
                  ? ' O FSRS calculou um aumento de estabilidade e espaçou sua próxima revisão.'
                  : ' O FSRS reajustou a estabilidade para fixação prioritária.'}
              </p>

              {fsrsPreview && (
                <div className="mt-3 p-3 rounded-xl bg-black/25 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-4">
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Dificuldade</span>
                      <span className="font-black text-white">{typeof fsrsPreview?.difficulty === 'number' ? fsrsPreview.difficulty.toFixed(1) : '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Estabilidade</span>
                      <span className="font-black text-emerald-400">{typeof fsrsPreview?.stability === 'number' ? fsrsPreview.stability.toFixed(1) + 'd' : '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 block font-bold">Novo Intervalo</span>
                      <span className="font-black text-blue-400">+{fsrsPreview.nextInterval} {fsrsPreview.nextInterval === 1 ? 'dia' : 'dias'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {fsrsPreview.calibrationMultiplier && fsrsPreview.calibrationMultiplier !== 1 && (
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-1 rounded-lg border ${
                          fsrsPreview.calibrationMultiplier < 1
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                        title={`Auto-Calibração FSRS em ${fsrsPreview.subjectLabel}: multiplicador ${fsrsPreview.calibrationMultiplier.toFixed(2)}x`}
                      >
                        🎛️ {fsrsPreview.subjectLabel} · {fsrsPreview.calibrationMultiplier.toFixed(2)}x
                      </span>
                    )}
                    <div className="flex items-center gap-1.5 text-slate-200 font-bold bg-white/5 px-2.5 py-1.5 rounded-lg">
                      <Calendar className="w-3.5 h-3.5 text-purple-400" />
                      <span>Próxima revisão: <strong>{fsrsPreview.formattedDate}</strong></span>
                    </div>
                  </div>
                </div>
              )}

              {/* #21 Detector de Acerto por Sorte (itens Cebraspe gabarito Errado) */}
              {isCebraspeStyle && correctChoice === 'E' && isHit && luckyAuditAnalysis && (
                <div
                  data-testid="lucky-hit-detector-box"
                  className="mt-3 p-3 rounded-xl bg-slate-900/60 border border-purple-500/30 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-purple-200 flex items-center gap-1.5">
                      🧨 Onde estava o erro da assertiva?
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      1 clique · anti-acerto por sorte
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {luckyAuditAnalysis.chips.map((chip) => {
                      const active = pickedErrorAxis === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          data-testid={`lucky-chip-${chip.id}`}
                          onClick={() => {
                            setPickedErrorAxis(chip.id);
                            setLuckyAuditOverride(false);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                            active
                              ? 'bg-purple-600 text-white border-purple-400 shadow-xs'
                              : 'bg-black/30 text-slate-200 border-white/10 hover:border-purple-400/50'
                          }`}
                        >
                          <span>{chip.icon}</span>
                          <span>{chip.shortLabel}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="lucky-chip-unsure"
                      onClick={() => {
                        setPickedErrorAxis('unsure');
                        setLuckyAuditOverride(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1 ${
                        pickedErrorAxis === 'unsure'
                          ? 'bg-amber-600 text-white border-amber-400 shadow-xs'
                          : 'bg-black/30 text-amber-200/80 border-amber-500/25 hover:border-amber-400/50'
                      }`}
                    >
                      <span>🎲</span>
                      <span>Não lembro o motivo</span>
                    </button>
                  </div>

                  {luckyAuditResult && (
                    <div
                      data-testid="lucky-hit-audit-result"
                      className={`p-2.5 rounded-lg border text-[11px] leading-relaxed ${
                        isLuckyHitFlagged
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                      }`}
                    >
                      <div className="font-bold flex items-center justify-between gap-2 flex-wrap">
                        <span>
                          {isLuckyHitFlagged ? '⚠️ Acerto por sorte detectado!' : '✅ Motivo confirmado!'}
                        </span>
                        {isLuckyHitFlagged && (
                          <button
                            type="button"
                            onClick={() => setLuckyAuditOverride(true)}
                            className="text-[10px] underline text-amber-100 hover:text-white cursor-pointer"
                          >
                            Eu sabia o motivo real (usar FSRS normal)
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 opacity-95">{luckyAuditResult.reason}</p>
                      {isLuckyHitFlagged && luckyAuditResult.evidenceSnippet && (
                        <p className="mt-1 text-[10px] italic text-amber-100/85 border-l-2 border-amber-400/60 pl-2">
                          Trecho do gabarito: &ldquo;{luckyAuditResult.evidenceSnippet}&rdquo;
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* #17 Detetive de Precedentes (100% Local) */}
              <FsrsPrecedentCard precedents={hitPrecedents} currentHit={isHit} />

              {/* #1 Mutador · #7 Raio-X do Erro · #9 Advogado do Diabo · #14 Ocorrência na BR */}
              <FsrsAiSurgeryPanel
                qData={qData}
                isHit={isHit}
                activeTool={activeAiTool}
                onActiveToolChange={setActiveAiTool}
                onXrayReady={setXrayData}
                onSaveBizuText={(text) => {
                  if (qData.id && text) {
                    updateCaveiraQuestion(qData.id, { userNote: text.trim() });
                  }
                }}
              />

              {/* Comentário do Professor / Gabarito Comentado */}
              {!isEditingTeacherComment ? (
                <div className="mt-3 p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-100">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-blue-300 flex items-center gap-1.5">
                      {qData.commentSource === 'charlie'
                        ? '🤖 Explicação Charlie IA:'
                        : qData.commentSource === 'aluno'
                        ? '💬 Comentário da Comunidade:'
                        : '🎓 Comentário do Professor / Gabarito Comentado:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherCommentDraft(qData.teacherComment || '');
                        setIsEditingTeacherComment(true);
                      }}
                      className="text-[11px] font-bold uppercase tracking-wider text-blue-300 hover:text-white underline shrink-0 cursor-pointer"
                    >
                      {qData.teacherComment ? 'Editar Comentário' : '+ Colar Comentário'}
                    </button>
                  </div>
                  {qData.teacherComment ? (
                    <div className="text-slate-200 leading-relaxed whitespace-pre-line max-h-48 overflow-y-auto custom-scrollbar pr-1 mt-1">
                      {qData.teacherComment}
                    </div>
                  ) : (
                    <p className="text-[11px] text-blue-200/70 italic">
                      Nenhum comentário salvo ainda. Ao abrir a aba &ldquo;Comentário do Professor&rdquo; no Projeto Caveira, a extensão captura automaticamente — ou clique em &ldquo;+ Colar Comentário&rdquo; acima.
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3 space-y-2 bg-black/30 p-3 rounded-xl border border-blue-500/40">
                  <textarea
                    rows={4}
                    autoFocus
                    value={teacherCommentDraft}
                    onChange={(e) => setTeacherCommentDraft(e.target.value)}
                    placeholder="Cole ou digite aqui o comentário do professor / fundamentação legal do gabarito..."
                    className="w-full bg-black/40 border border-blue-500/30 rounded-xl p-2.5 text-xs text-white outline-none resize-y"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingTeacherComment(false)}
                      className="text-xs font-bold text-slate-400 hover:text-white px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveTeacherComment}
                      className="bg-blue-500 hover:bg-blue-400 text-slate-950 font-black text-xs uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" /> Salvar Comentário
                    </button>
                  </div>
                </div>
              )}

              {!isEditingBizu ? (
                <div className="mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    💡 <strong>Seu Bizu Tático:</strong>{' '}
                    {qData.userNote || <em className="opacity-70">Nenhum bizu salvo nesta questão.</em>}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBizuDraft(qData.userNote || '');
                      setIsEditingBizu(true);
                    }}
                    className="text-[11px] font-bold uppercase tracking-wider text-amber-300 hover:text-white underline shrink-0 cursor-pointer"
                  >
                    {qData.userNote ? 'Editar Bizu' : '+ Adicionar Bizu'}
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={bizuDraft}
                    onChange={(e) => setBizuDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveBizu()}
                    placeholder="Anote a pegadinha ou artigo da lei para a próxima revisão..."
                    className="flex-1 bg-black/30 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveBizu}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase px-3 py-2 rounded-xl flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Salvar
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Botão de Ação / Graduação FSRS */}
        <div className="mt-auto pt-2">
          {!hasSubmitted ? (
            <button
              disabled={!selectedChoice}
              onClick={handleSubmitAnswer}
              className="w-full py-3.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:grayscale text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all cursor-pointer"
            >
              Confirmar Resposta (Enter)
            </button>
          ) : isHit && isLuckyHitFlagged ? (
            <button
              type="button"
              data-testid="btn-submit-lucky-hit"
              onClick={() => handleFinishReview(0.0, { luckyHit: true })}
              className="w-full py-3.5 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-500 text-white"
            >
              <span>
                ⚠️ Reagendar Curto (+1d) · Acerto por Sorte (Enter)
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : isHit && fsrsOptions ? (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 text-center">
                Avalie o grau de esforço desta questão para agendar no FSRS (Teclas 1, 2 ou 3):
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleFinishReview(0.65)}
                  className="py-3 px-2 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 shadow-md"
                >
                  <span className="text-xs font-black uppercase tracking-wider">😓 Difícil (1)</span>
                  <span className="text-[11px] font-bold text-amber-300">
                    +{fsrsOptions[2].nextInterval}d ({fsrsOptions[2].shortDate})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleFinishReview(0.85)}
                  className="py-3 px-2 rounded-xl border border-emerald-500/50 bg-emerald-600 hover:bg-emerald-500 text-white transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 shadow-lg ring-2 ring-emerald-500/30"
                >
                  <span className="text-xs font-black uppercase tracking-wider">🎯 Bom (2 / Enter)</span>
                  <span className="text-[11px] font-bold text-emerald-100">
                    +{fsrsOptions[3].nextInterval}d ({fsrsOptions[3].shortDate})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleFinishReview(1.0)}
                  className="py-3 px-2 rounded-xl border border-blue-500/40 bg-blue-500/15 hover:bg-blue-500/25 text-blue-200 transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 shadow-md"
                >
                  <span className="text-xs font-black uppercase tracking-wider">⚡ Fácil (3)</span>
                  <span className="text-[11px] font-bold text-blue-300">
                    +{fsrsOptions[4].nextInterval}d ({fsrsOptions[4].shortDate})
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleFinishReview(0.0)}
              className="w-full py-3.5 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white"
            >
              <span>
                🔁 Reagendar para Amanhã (+{fsrsOptions?.[1]?.nextInterval || 1}d) e Ir para a Próxima (Enter)
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
    </motion.div>
  );

  const lightboxOverlay = zoomedImageUrl ? (
    <div
      className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setZoomedImageUrl('')}
    >
      <div
        className="relative max-w-5xl max-h-[90vh] bg-white rounded-2xl p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoomedImageUrl('')}
          className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-slate-900 text-white border border-white/20 flex items-center justify-center text-sm font-bold shadow-lg hover:bg-slate-800 cursor-pointer"
          aria-label="Fechar imagem ampliada"
        >
          ✕
        </button>
        <img
          src={zoomedImageUrl}
          alt="Imagem ampliada"
          className="max-h-[84vh] max-w-full object-contain rounded-xl"
        />
      </div>
    </div>
  ) : null;

  if (inline) {
    return (
      <>
        {cardInner}
        {lightboxOverlay}
      </>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center z-[130] p-3 sm:p-4 font-sans">
      {cardInner}
      {lightboxOverlay}
    </div>
  );
}
