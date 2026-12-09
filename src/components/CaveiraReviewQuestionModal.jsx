import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useStore, cleanAlternativeText } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import { findCourseVideoMatch } from '../utils/caveiraAnalytics';
import { getSafeExternalUrl } from '../lib/safeUrl';
import { decodeHtmlEntities, getSafeImageUrl } from '../lib/htmlEntities';
import { getInstalledExtensionInfo, requestCaveiraQuestionComment } from '../hooks/useExtensionBridge';
import { analyzeQuestionErrorFocus, evaluateLuckyHitAudit } from '../lib/luckyHitDetector';
import { detectOutdatedLawRisk } from '../lib/outdatedLawRadar';
import { findHitPrecedentsForQuestion } from '../lib/precedentDetective';
import { splitStatementIntoClauses, evaluateErrorHuntSelection } from '../lib/questionAiService';
import { buildReviewOriginBadgeInfo } from '../lib/reviewSyncMerge';
import { sanitizeSubjectOnlyLabel } from '../lib/reviewSessionTimer';
import FsrsErrorHuntMode from './fsrs/FsrsErrorHuntMode';
import FsrsPrecedentCard from './fsrs/FsrsPrecedentCard';
import FsrsAiSurgeryPanel from './fsrs/FsrsAiSurgeryPanel';
import RichQuestionText from './RichQuestionText';
import {
  BrainCircuit,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowUpRight,
  Save,
  Video,
  FileText,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Crosshair,
  X,
  Lightbulb,
  MessageSquare,
  GraduationCap,
  Bot,
  RotateCcw,
  RefreshCw,
  Plus,
  Microscope,
  Link2,
  Check,
  BookOpen,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';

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

export default function CaveiraReviewQuestionModal({ review, onClose, inline = false, embedded = false, onCompleted, submitMeta = null, progressiveMeta = null }) {
  const { handleReviewSubmit, caveiraQuestions = [], caveiraCourseIndexMap = {}, subjects = {}, updateCaveiraQuestion, updateFsrsCard, getLocalDateStr, getTodayDate } = useStore(
    useShallow((s) => ({
      handleReviewSubmit: s.handleReviewSubmit,
      caveiraQuestions: s.caveiraQuestions,
      caveiraCourseIndexMap: s.caveiraCourseIndexMap,
      subjects: s.subjects,
      updateCaveiraQuestion: s.updateCaveiraQuestion,
      updateFsrsCard: s.updateFsrsCard,
      getLocalDateStr: s.getLocalDateStr,
      getTodayDate: s.getTodayDate,
    }))
  );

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
      contentHtml: storeMatch?.contentHtml || review.questionData?.contentHtml || '',
      supportingContent: decodeHtmlEntities(
        storeMatch
          ? (storeMatch.supportingContent ?? '')
          : (review.questionData?.supportingContent || '')
      ),
      supportingHtml: storeMatch
        ? (storeMatch.supportingHtml || '')
        : (review.questionData?.supportingHtml || ''),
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
      teacherCommentHtml: storeMatch?.teacherCommentHtml || review.questionData?.teacherCommentHtml || '',
      teacherCommentImages: storeMatch && Array.isArray(storeMatch.teacherCommentImages)
        ? storeMatch.teacherCommentImages
        : (Array.isArray(review.questionData?.teacherCommentImages) ? review.questionData.teacherCommentImages : []),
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
  const [isRefreshingComment, setIsRefreshingComment] = useState(false);
  const autoFetchedCommentIdsRef = useRef(new Set());
  const [isSupportOpen, setIsSupportOpen] = useState(false);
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
  const [dossierTab, setDossierTab] = useState('gabarito');
  const [trackedReviewId, setTrackedReviewId] = useState(review?.id);

  if (trackedReviewId !== review?.id) {
    setTrackedReviewId(review?.id);
    setSelectedChoice(null);
    setHasSubmitted(false);
    setIsSupportOpen(false);
    setPickedErrorAxis(null);
    setLuckyAuditOverride(false);
    setErrorHuntEnabled(false);
    setErrorHuntPickedIndex(null);
    setActiveAiTool(null);
    setXrayData(null);
    setDossierTab('gabarito');
  }

  const safeSupportImages = useMemo(
    () => (Array.isArray(qData.supportingImages) ? qData.supportingImages.map((u) => getSafeImageUrl(u)).filter(Boolean) : []),
    [qData.supportingImages]
  );
  const safeContentImages = useMemo(
    () => (Array.isArray(qData.contentImages) ? qData.contentImages.map((u) => getSafeImageUrl(u)).filter(Boolean) : []),
    [qData.contentImages]
  );
  const safeTeacherCommentImages = useMemo(
    () => (Array.isArray(qData.teacherCommentImages) ? qData.teacherCommentImages.map((u) => getSafeImageUrl(u)).filter(Boolean) : []),
    [qData.teacherCommentImages]
  );
  const numericApiId = useMemo(() => {
    const m = String(qData.id || '').match(/(\d{3,})/);
    return m ? Number(m[1]) : null;
  }, [qData.id]);
  const hasSupport = Boolean(qData.supportingContent || safeSupportImages.length > 0);

  const refreshTeacherCommentFromCaveira = useCallback(async (silent = false) => {
    if (!numericApiId) return;
    if (!silent) setIsRefreshingComment(true);
    const res = await requestCaveiraQuestionComment(numericApiId);
    if (!silent) setIsRefreshingComment(false);
    if (res?.ok && (res.commentText || res.commentHtml || (Array.isArray(res.commentImages) && res.commentImages.length > 0))) {
      const nextText = String(res.commentText || '').trim();
      const prevText = String(qData.teacherComment || '').trim();
      const nextImages = Array.isArray(res.commentImages) ? res.commentImages : [];
      const patch = {
        ...(nextText.length >= prevText.length ? { teacherComment: nextText } : {}),
        ...(res.commentHtml ? { teacherCommentHtml: res.commentHtml } : {}),
        ...(nextImages.length > 0 ? { teacherCommentImages: nextImages } : {}),
        commentSource: 'professor',
      };
      if (Object.keys(patch).length > 0) {
        const hasStoreQuestion = caveiraQuestions.some((q) => String(q.id || '').toUpperCase() === String(qData.id || '').toUpperCase());
        if (hasStoreQuestion) {
          updateCaveiraQuestion(qData.id, patch);
        } else {
          updateFsrsCard?.(review.id, {
            questionData: {
              ...(review.questionData || {}),
              ...patch,
            },
          });
        }
      }
      if (!silent) toast.success('Comentário atualizado do Projeto Caveira!');
    } else if (!silent) {
      toast.info('Não foi possível obter comentário completo do Caveira agora.');
    }
  }, [numericApiId, qData.id, qData.teacherComment, caveiraQuestions, updateCaveiraQuestion, updateFsrsCard, review.id, review.questionData]);

  const looksIncompleteComment = useMemo(() => {
    const txt = String(qData.teacherComment || '').trim();
    if (!txt) return safeTeacherCommentImages.length === 0;
    const hasUnclosedParen = (txt.match(/\(/g) || []).length > (txt.match(/\)/g) || []).length;
    const endsMidWordOrColon = /[A-Za-zÀ-ÿ0-9,:;(\-–—]\s*$/.test(txt) && !/[.!?…)"'”’\]\d]\s*$/.test(txt);
    const hasBlankImageGap = /\n{2,}/.test(txt) && safeTeacherCommentImages.length === 0 && !qData.teacherCommentHtml;
    return hasUnclosedParen || endsMidWordOrColon || hasBlankImageGap;
  }, [qData.teacherComment, qData.teacherCommentHtml, safeTeacherCommentImages.length]);

  useEffect(() => {
    if (!hasSubmitted || !numericApiId || !looksIncompleteComment) return;
    const { installed } = getInstalledExtensionInfo();
    if (!installed) return;
    const qKey = qData.id || String(numericApiId);
    if (autoFetchedCommentIdsRef.current.has(qKey)) return;
    autoFetchedCommentIdsRef.current.add(qKey);
    const t = setTimeout(() => {
      refreshTeacherCommentFromCaveira(true);
    }, 0);
    return () => clearTimeout(t);
  }, [hasSubmitted, numericApiId, looksIncompleteComment, qData.id, refreshTeacherCommentFromCaveira]);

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

  const originBadge = useMemo(() => {
    const todayStr = getLocalDateStr ? getLocalDateStr() : '';
    return buildReviewOriginBadgeInfo(review, qData, todayStr);
  }, [review, qData, getLocalDateStr]);

  const handleSubmitAnswer = () => {
    if (!selectedChoice) return;
    setHasSubmitted(true);
  };

  const handleFinishReview = (customPerformance, meta = {}) => {
    if (progressiveMeta?.onAdvanceProgressive) {
      progressiveMeta.onAdvanceProgressive({ selectedChoice, isHit });
      if (onCompleted) onCompleted();
      setSelectedChoice(null);
      setHasSubmitted(false);
      return;
    }
    // 1.0 = Fácil (rating 4), 0.85 = Bom (rating 3), 0.65 = Difícil (rating 2), 0.0 = Repetir (rating 1)
    const performance = typeof customPerformance === 'number'
      ? customPerformance
      : (isHit && !isLuckyHitFlagged ? 0.85 : 0.0);
    const mergedMeta = {
      ...(submitMeta || {}),
      ...(isLuckyHitFlagged && meta?.luckyHit !== false ? { luckyHit: true } : {}),
      ...meta,
    };
    handleReviewSubmit(review.id, performance, mergedMeta);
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
        if (progressiveMeta?.onAdvanceProgressive) {
          if (e.key === 'Enter') {
            e.preventDefault();
            progressiveMeta.onAdvanceProgressive({ selectedChoice, isHit });
            if (onCompleted) onCompleted();
            setSelectedChoice(null);
            setHasSubmitted(false);
          }
          return;
        }
        const baseMeta = submitMeta || {};
        if (isHit && !isLuckyHitFlagged && key === '1') {
          e.preventDefault();
          handleReviewSubmit(review.id, 0.65, baseMeta);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (isHit && !isLuckyHitFlagged && key === '2') {
          e.preventDefault();
          handleReviewSubmit(review.id, 0.85, baseMeta);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (isHit && !isLuckyHitFlagged && key === '3') {
          e.preventDefault();
          handleReviewSubmit(review.id, 1.0, baseMeta);
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (isLuckyHitFlagged) {
            handleReviewSubmit(review.id, 0.0, { ...baseMeta, luckyHit: true });
          } else {
            const performance = isHit ? 0.85 : 0.0;
            handleReviewSubmit(review.id, performance, baseMeta);
          }
          if (onCompleted) onCompleted();
          if (onClose) onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasSubmitted, isCebraspeStyle, selectedChoice, isHit, isLuckyHitFlagged, activeAiTool, review.id, handleReviewSubmit, onCompleted, onClose, inline, zoomedImageUrl, submitMeta, progressiveMeta]);

  const handleSaveSupport = () => {
    if (qData.id) {
      const parsedImgs = supportImageUrlDraft
        .split(/\r?\n/)
        .map((line) => getSafeImageUrl(line.trim()))
        .filter(Boolean)
        .slice(0, 8);
      updateCaveiraQuestion(qData.id, {
        supportingContent: supportTextDraft.trim(),
        supportingHtml: null,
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
      updateCaveiraQuestion(qData.id, {
        teacherComment: teacherCommentDraft.trim(),
        teacherCommentHtml: null,
      });
    }
    setIsEditingTeacherComment(false);
  };

  const primarySubjectLabel = sanitizeSubjectOnlyLabel(
    subjects?.[review.subjectId]?.name || qData.canonicalSubject || qData.subject || 'PRF'
  );

  const effectiveDossierTab =
    dossierTab === 'precedentes' && hitPrecedents.length === 0 ? 'gabarito' : dossierTab;

  const shellClass = inline
    ? embedded
      ? 'w-full pt-1 flex flex-col flex-1 font-sans space-y-4'
      : 'bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 rounded-2xl w-full p-5 sm:p-6 flex flex-col font-sans space-y-4'
    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col font-sans space-y-4';

  const cardInner = (
    <motion.div
      initial={{ opacity: 0, y: inline ? 3 : 8, scale: inline ? 1 : 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: inline ? 3 : 8, scale: inline ? 1 : 0.985 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className={shellClass}
    >
      {/* BLOCO 1: MASTHEAD EDITORIAL + TELEMETRIA ESTRUTURADA */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {/* Eyebrow técnico limpo */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs">
              <span className="font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                {qData.id || review.id}
              </span>
              {(qData.banca || qData.ano) && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
                  <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {[qData.banca, qData.ano].filter(Boolean).join(' · ')}
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">/</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <BrainCircuit className="w-3 h-3 text-sky-500 dark:text-sky-400 shrink-0" />
                <span>
                  {progressiveMeta
                    ? `Revisão de Aula · ${progressiveMeta.levelLabel} (${progressiveMeta.currentIndex}/${progressiveMeta.totalQuestions})`
                    : 'Revisão FSRS'}
                </span>
              </span>
              {originBadge && (
                <span
                  title={originBadge.tooltip}
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-medium border ${
                    originBadge.tone === 'amber'
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                      : originBadge.tone === 'sky'
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border-slate-200/80 dark:border-slate-700/70'
                  }`}
                >
                  {originBadge.label}
                </span>
              )}
            </div>

            {/* Título apenas com o nome da Disciplina (sem assunto para não dar spoiler) */}
            <h3 className="font-display text-base sm:text-[17px] font-bold text-slate-900 dark:text-white tracking-tight leading-snug">
              {primarySubjectLabel}
            </h3>
          </div>

          {/* Ações de topo: Link para Videoaula + Fechar (modal) */}
          <div className="flex items-center gap-1.5 shrink-0">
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
                className="h-8 px-3 rounded-lg border border-sky-500/30 bg-sky-500/[0.08] hover:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                title={hasSubmitted ? `Ir para ${videoMatch.lessonTitle} (${videoMatch.topicLabel || videoMatch.mmss})` : 'Rever videoaula relacionada à questão'}
              >
                <Video className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono tabular-nums">
                  {videoMatch.seconds > 0 ? `Aula · ${videoMatch.mmss}` : 'Rever aula'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-75 shrink-0" />
              </a>
            )}

            {!inline && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar revisão"
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BLOCO 2: PALCO DE LEITURA UNIFICADO ("CADERNO DE PROVA") */}
      <div
        className={`rounded-2xl border bg-slate-50/85 dark:bg-[#0B0F17] overflow-hidden transition-colors ${
          hasSubmitted
            ? isHit
              ? 'border-emerald-500/35'
              : 'border-red-500/35'
            : 'border-slate-200/90 dark:border-slate-800'
        }`}
      >
        {/* Corpo Principal do Enunciado com controles integrados */}
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <BookOpen className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>Enunciado</span>
              </span>

              {hasSupport && !isEditingSupport && (
                <>
                  <span aria-hidden="true" className="h-3.5 w-px bg-slate-200 dark:bg-slate-700/80" />
                  <button
                    type="button"
                    onClick={() => setIsSupportOpen((v) => !v)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isSupportOpen
                        ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/30'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 border border-transparent'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Texto de apoio
                      {safeSupportImages.length > 0 ? ` (${safeSupportImages.length} img)` : ''}
                    </span>
                    {isSupportOpen ? (
                      <ChevronUp className="w-3.5 h-3.5 opacity-75" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                    )}
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isCebraspeStyle && !hasSubmitted && selectedChoice === 'E' && statementClauses.length >= 2 && (
                <button
                  type="button"
                  data-testid="btn-toggle-error-hunt"
                  onClick={() => {
                    setErrorHuntEnabled((v) => !v);
                    setErrorHuntPickedIndex(null);
                  }}
                  className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    errorHuntEnabled
                      ? 'bg-amber-500 text-slate-950 border-amber-500'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:border-amber-400'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                  <span>{errorHuntEnabled ? 'Caça ao Erro ativa' : 'Caça ao Erro'}</span>
                </button>
              )}

              {!isEditingSupport && (
                <button
                  type="button"
                  onClick={() => {
                    setSupportTextDraft(qData.supportingContent || '');
                    setSupportImageUrlDraft(safeSupportImages.join('\n'));
                    setIsEditingSupport(true);
                  }}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                >
                  {hasSupport ? (
                    <span>Editar apoio</span>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Apoio</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {hasSubmitted && (
            <div
              className={`rounded-lg px-3 py-2 border flex items-center justify-between gap-2 flex-wrap ${
                isHit
                  ? 'border-emerald-500/25 bg-emerald-500/[0.08]'
                  : 'border-red-500/25 bg-red-500/[0.08]'
              }`}
            >
              <div
                className={`inline-flex items-center gap-1.5 font-semibold text-xs ${
                  isHit ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'
                }`}
              >
                {isHit ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Você acertou na revisão</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Você errou novamente</span>
                  </>
                )}
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                Gabarito <strong className="text-slate-900 dark:text-white">{correctChoice}</strong> · Marcou{' '}
                <strong className={isHit ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                  {selectedChoice}
                </strong>
              </span>
            </div>
          )}

          {/* #11 Radar de Questão Desatualizada integrado ao palco */}
          {outdatedRisk && (
            <div
              data-testid="outdated-law-banner"
              className="rounded-lg px-3 py-2.5 bg-amber-500/[0.08] border border-amber-500/20 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <p className="font-semibold text-amber-800 dark:text-amber-200">
                    Possível desatualização legislativa ({outdatedRisk.lawLabel}
                    {outdatedRisk.year ? ` · ${outdatedRisk.year}` : ''})
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    {outdatedRisk.summary}
                  </p>
                </div>
              </div>
              {qData.id && (
                <button
                  type="button"
                  data-testid="btn-confirm-law-status"
                  onClick={() => updateCaveiraQuestion(qData.id, { lawStatusConfirmed: true })}
                  className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Marcar como conferida
                </button>
              )}
            </div>
          )}

          {/* Gaveta de Texto de Apoio (Edição ou Leitura expansível) */}
          {isEditingSupport ? (
            <div className="rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 space-y-2.5">
              <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Editar texto / conteúdo de apoio</span>
              </span>
              <textarea
                rows={4}
                autoFocus
                value={supportTextDraft}
                onChange={(e) => setSupportTextDraft(e.target.value)}
                placeholder="Cole o texto de apoio da questão (ou abra no Projeto Caveira com a extensão para capturar automaticamente)..."
                className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-sky-500 rounded-lg p-2.5 text-xs text-slate-800 dark:text-slate-100 outline-none resize-y"
              />
              <textarea
                rows={2}
                value={supportImageUrlDraft}
                onChange={(e) => setSupportImageUrlDraft(e.target.value)}
                placeholder="URL(s) da imagem/gráfico de apoio (https://..., uma por linha, opcional)"
                className="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-sky-500 rounded-lg p-2.5 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none resize-y"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSupport(false)}
                  className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveSupport}
                  className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar apoio</span>
                </button>
              </div>
            </div>
          ) : hasSupport && isSupportOpen ? (
            <div className="rounded-xl px-3.5 py-3 border border-slate-200/80 dark:border-slate-800 bg-sky-500/[0.03] dark:bg-slate-900/50 space-y-3">
              {qData.supportingContent && (
                <div className="text-[13.5px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line max-h-48 overflow-y-auto custom-scrollbar pr-1">
                  <RichQuestionText
                    html={qData.supportingHtml}
                    fallbackText={qData.supportingContent}
                  />
                </div>
              )}
              {safeSupportImages.length > 0 && (
                <div className="flex flex-wrap gap-2.5">
                  {safeSupportImages.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => setZoomedImageUrl(imgUrl)}
                      className="bg-white rounded-lg p-2 border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full"
                      title="Clique para ampliar imagem de apoio"
                    >
                      <img
                        src={imgUrl}
                        alt={`Conteúdo de apoio ${idx + 1}`}
                        loading="lazy"
                        className="max-h-[460px] max-w-full object-contain mx-auto rounded-md"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {errorHuntEnabled && statementClauses.length >= 2 ? (
            <FsrsErrorHuntMode
              clauses={statementClauses}
              selectedClauseIndex={errorHuntPickedIndex}
              onSelectClause={(idx) => setErrorHuntPickedIndex(idx)}
              hasSubmitted={hasSubmitted}
              evaluation={errorHuntEvaluation}
            />
          ) : (
            <div className="text-[15px] sm:text-[15.5px] font-normal text-slate-900 dark:text-slate-100 leading-[1.75] whitespace-pre-line">
              <RichQuestionText
                html={qData.contentHtml}
                fallbackText={qData.content || 'Sem texto de enunciado cadastrado.'}
              />
            </div>
          )}

          {safeContentImages.length > 0 && (
            <div className="flex flex-wrap gap-2.5 pt-1">
              {safeContentImages.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  onClick={() => setZoomedImageUrl(imgUrl)}
                  className="bg-white rounded-lg p-2 border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full"
                  title="Clique para ampliar imagem"
                >
                  <img
                    src={imgUrl}
                    alt={`Imagem da questão ${idx + 1}`}
                    loading="lazy"
                    className="max-h-72 max-w-full object-contain mx-auto rounded-md"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* BLOCO 3: DECK TÁTIL DE JULGAMENTO / ALTERNATIVAS */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            Julgamento do item
          </span>
          {!hasSubmitted && (
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
              {isCebraspeStyle ? 'Atalho: C ou E' : 'Atalho: A–E'}
            </span>
          )}
        </div>

        {isCebraspeStyle ? (
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { letter: 'C', label: 'Certo' },
              { letter: 'E', label: 'Errado' }
            ].map((opt) => {
              const isSelected = selectedChoice === opt.letter;
              const isCorrectOpt = hasSubmitted && opt.letter === correctChoice;

              let cardStyle =
                'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-850/70';
              let keyStyle =
                'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700';
              let radioStyle = 'border-slate-300 dark:border-slate-700';

              if (isCorrectOpt) {
                cardStyle =
                  'border-emerald-500 bg-emerald-500/[0.1] text-emerald-900 dark:text-emerald-100 ring-1 ring-emerald-500/35';
                keyStyle = 'bg-emerald-500 text-white dark:text-slate-950 border-emerald-500';
                radioStyle = 'border-emerald-500 bg-emerald-500 text-white dark:text-slate-950';
              } else if (hasSubmitted) {
                cardStyle =
                  'border-slate-200/60 dark:border-slate-800/60 bg-transparent text-slate-400 dark:text-slate-500 opacity-60';
              } else if (isSelected) {
                cardStyle =
                  'border-sky-500 bg-sky-500/[0.09] text-slate-900 dark:text-white ring-1 ring-sky-500/40';
                keyStyle = 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 border-sky-500';
                radioStyle = 'border-sky-500 bg-sky-500 text-white dark:text-slate-950';
              }

              return (
                <button
                  key={opt.letter}
                  type="button"
                  disabled={hasSubmitted}
                  onClick={() => setSelectedChoice(opt.letter)}
                  className={`p-3 sm:p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2.5 ${
                    hasSubmitted ? 'cursor-default' : 'cursor-pointer'
                  } ${cardStyle}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center font-mono text-xs font-bold shrink-0 transition-colors ${keyStyle}`}
                    >
                      {opt.letter}
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold leading-tight">{opt.label}</span>
                    </div>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${radioStyle}`}
                  >
                    {((!hasSubmitted && isSelected) || isCorrectOpt) && (
                      <Check className="w-3 h-3 stroke-[3]" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ) : hasFullAlternatives ? (
          <div className="space-y-2">
            {qData.alternatives.map((alt) => {
              const isSelected = selectedChoice === alt.letter;
              const isCorrectOpt = hasSubmitted && alt.letter === correctChoice;

              let btnStyle =
                'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700';
              let keyStyle =
                'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700';

              if (isCorrectOpt) {
                btnStyle =
                  'border-emerald-500 bg-emerald-500/[0.1] text-emerald-900 dark:text-emerald-100 ring-1 ring-emerald-500/35';
                keyStyle = 'bg-emerald-500 text-white dark:text-slate-950 border-emerald-500';
              } else if (hasSubmitted) {
                btnStyle =
                  'border-slate-200/60 dark:border-slate-800/60 bg-transparent text-slate-400 dark:text-slate-500 opacity-65';
              } else if (isSelected) {
                btnStyle =
                  'border-sky-500 bg-sky-500/[0.09] text-slate-900 dark:text-white ring-1 ring-sky-500/40';
                keyStyle = 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 border-sky-500';
              }

              return (
                <button
                  key={alt.letter}
                  type="button"
                  disabled={hasSubmitted}
                  onClick={() => setSelectedChoice(alt.letter)}
                  className={`w-full p-3 sm:p-3.5 rounded-xl border text-left text-[13.5px] font-medium transition-colors flex items-start gap-3 ${
                    hasSubmitted ? 'cursor-default' : 'cursor-pointer'
                  } ${btnStyle}`}
                >
                  <span
                    className={`w-6 h-6 rounded-md border shrink-0 flex items-center justify-center font-mono font-bold text-xs mt-0.5 transition-colors ${keyStyle}`}
                  >
                    {alt.letter}
                  </span>
                  <span className="leading-snug flex-1">
                    <RichQuestionText
                      html={alt.html}
                      fallbackText={cleanAlternativeText(alt.text || alt.label || alt.letter, alt.letter)}
                      inheritStrongColor
                    />
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            {['A', 'B', 'C', 'D', 'E'].map((letter) => {
              const isSelected = selectedChoice === letter;
              const isCorrectOpt = hasSubmitted && letter === correctChoice;

              let btnStyle =
                'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700';
              if (isCorrectOpt) {
                btnStyle =
                  'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/40';
              } else if (hasSubmitted) {
                btnStyle =
                  'border-slate-200/60 dark:border-slate-800/60 bg-transparent text-slate-400 dark:text-slate-500 opacity-60';
              } else if (isSelected) {
                btnStyle =
                  'border-sky-500 bg-sky-500/12 text-sky-800 dark:text-sky-200 ring-1 ring-sky-500/40';
              }

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={hasSubmitted}
                  onClick={() => setSelectedChoice(letter)}
                  className={`h-11 rounded-xl border text-center font-mono font-bold text-sm transition-colors flex items-center justify-center ${
                    hasSubmitted ? 'cursor-default' : 'cursor-pointer'
                  } ${btnStyle}`}
                >
                  <span>{letter}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* BLOCO 4: DOSSIÊ PÓS-RESPOSTA COM ABAS (ZERO SCROLL INFINITO) */}
      <AnimatePresence>
        {hasSubmitted && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3.5"
          >
            {/* #21 Detector de Acerto por Sorte (itens Cebraspe gabarito Errado) */}
            {isCebraspeStyle && correctChoice === 'E' && isHit && luckyAuditAnalysis && (
              <div
                data-testid="lucky-hit-detector-box"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60 p-3.5 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Onde estava o erro da assertiva?
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Auditoria anti-chute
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
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 border-sky-600 dark:border-sky-500 font-semibold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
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
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      pickedErrorAxis === 'unsure'
                        ? 'bg-amber-600 text-white border-amber-600 font-semibold'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-amber-700 dark:text-amber-300 hover:border-amber-400/60'
                    }`}
                  >
                    <span>Não lembro o motivo</span>
                  </button>
                </div>

                {luckyAuditResult && (
                  <div
                    data-testid="lucky-hit-audit-result"
                    className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                      isLuckyHitFlagged
                        ? 'border-amber-500/30 bg-amber-500/[0.08] text-amber-800 dark:text-amber-200'
                        : 'border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    <div className="font-semibold flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5">
                        {isLuckyHitFlagged ? (
                          <>
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span>Acerto por sorte detectado</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span>Motivo confirmado</span>
                          </>
                        )}
                      </span>
                      {isLuckyHitFlagged && (
                        <button
                          type="button"
                          onClick={() => setLuckyAuditOverride(true)}
                          className="text-[11px] font-medium underline hover:opacity-80 cursor-pointer"
                        >
                          Eu sabia o motivo real (usar FSRS normal)
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{luckyAuditResult.reason}</p>
                    {isLuckyHitFlagged && luckyAuditResult.evidenceSnippet && (
                      <p className="mt-1 text-[11px] italic text-amber-700 dark:text-amber-200/85">
                        Trecho do gabarito: &ldquo;{luckyAuditResult.evidenceSnippet}&rdquo;
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Dossiê em Abas: Gabarito & Bizu | Cirurgia IA | Precedentes */}
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
              <div
                role="tablist"
                aria-label="Dossiê da questão"
                className="flex items-center gap-1 p-1.5 bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveDossierTab === 'gabarito'}
                  onClick={() => setDossierTab('gabarito')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    effectiveDossierTab === 'gabarito'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/90 dark:border-slate-700 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>Gabarito & Bizu</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveDossierTab === 'cirurgia'}
                  onClick={() => setDossierTab('cirurgia')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    effectiveDossierTab === 'cirurgia'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/90 dark:border-slate-700 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Microscope className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>Cirurgia IA</span>
                </button>

                {hitPrecedents.length > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveDossierTab === 'precedentes'}
                    onClick={() => setDossierTab('precedentes')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      effectiveDossierTab === 'precedentes'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/90 dark:border-slate-700 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                    <span>Precedentes ({hitPrecedents.length})</span>
                  </button>
                )}
              </div>

              <div className="p-3.5 sm:p-4">
                {effectiveDossierTab === 'gabarito' && (
                  <div className="space-y-3.5">
                    {/* Comentário do Professor / Charlie IA / Comunidade */}
                    {!isEditingTeacherComment ? (
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                            {qData.commentSource === 'charlie' ? (
                              <>
                                <Bot className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <span>Explicação Charlie IA</span>
                              </>
                            ) : qData.commentSource === 'aluno' ? (
                              <>
                                <MessageSquare className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <span>Comentário da comunidade</span>
                              </>
                            ) : (
                              <>
                                <GraduationCap className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <span>Comentário do professor</span>
                              </>
                            )}
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            {numericApiId && (
                              <button
                                type="button"
                                disabled={isRefreshingComment}
                                onClick={() => refreshTeacherCommentFromCaveira(false)}
                                className="text-xs font-medium text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Buscar comentário e imagens atualizados no Caveira"
                              >
                                <RefreshCw className={`w-3 h-3 ${isRefreshingComment ? 'animate-spin' : ''}`} />
                                <span>Atualizar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setTeacherCommentDraft(qData.teacherComment || '');
                                setIsEditingTeacherComment(true);
                              }}
                              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                            >
                              {qData.teacherComment ? 'Editar' : '+ Colar comentário'}
                            </button>
                          </div>
                        </div>
                        {(qData.teacherComment || safeTeacherCommentImages.length > 0) ? (
                          <div className="space-y-2.5 max-h-[420px] overflow-y-auto custom-scrollbar pr-1">
                            {qData.teacherComment && (
                              <div className="text-[13.5px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                <RichQuestionText
                                  html={qData.teacherCommentHtml}
                                  fallbackText={qData.teacherComment}
                                />
                              </div>
                            )}
                            {safeTeacherCommentImages.length > 0 && (
                              <div className="flex flex-wrap gap-2.5 pt-1">
                                {safeTeacherCommentImages.map((imgUrl, idx) => (
                                  <button
                                    key={`${imgUrl}-${idx}`}
                                    type="button"
                                    onClick={() => setZoomedImageUrl(imgUrl)}
                                    className="bg-white rounded-lg p-2 border border-slate-200 dark:border-slate-700 hover:border-sky-400 transition-colors cursor-zoom-in max-w-full block text-left"
                                    title="Clique para ampliar imagem do comentário"
                                  >
                                    <img
                                      src={imgUrl}
                                      alt={`Imagem do comentário ${idx + 1}`}
                                      loading="lazy"
                                      className="max-h-[460px] max-w-full object-contain mx-auto rounded-md"
                                    />
                                    <span className="block mt-1 text-[10px] text-slate-400 text-center">
                                      Clique na imagem para ampliar
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Nenhum comentário salvo ainda. Abra o gabarito comentado no Projeto Caveira para capturar pela extensão ou cole manualmente acima.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <textarea
                          rows={4}
                          autoFocus
                          value={teacherCommentDraft}
                          onChange={(e) => setTeacherCommentDraft(e.target.value)}
                          placeholder="Cole ou digite aqui o comentário do professor / fundamentação legal do gabarito..."
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500 resize-y"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingTeacherComment(false)}
                            className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveTeacherComment}
                            className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Salvar</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Seu Bizu Tático */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                      {!isEditingBizu ? (
                        <div className="rounded-lg bg-amber-500/[0.06] border border-amber-500/20 px-3 py-2.5 text-xs flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2 min-w-0">
                            <Lightbulb className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-semibold text-amber-800 dark:text-amber-200 block text-[11px]">
                                Seu bizu tático
                              </span>
                              <p className="text-slate-700 dark:text-slate-200 leading-relaxed mt-0.5">
                                {qData.userNote || (
                                  <span className="text-slate-400 dark:text-slate-500">
                                    Anote a palavra-chave ou artigo de lei para fixar na próxima revisão.
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setBizuDraft(qData.userNote || '');
                              setIsEditingBizu(true);
                            }}
                            className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {qData.userNote ? 'Editar' : '+ Anotar'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            autoFocus
                            value={bizuDraft}
                            onChange={(e) => setBizuDraft(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSaveBizu()}
                            placeholder="Anote a pegadinha ou artigo da lei para a próxima revisão..."
                            className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-amber-500"
                          />
                          <button
                            type="button"
                            onClick={handleSaveBizu}
                            className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Salvar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {effectiveDossierTab === 'cirurgia' && (
                  <div className="-my-3.5">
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
                  </div>
                )}

                {effectiveDossierTab === 'precedentes' && hitPrecedents.length > 0 && (
                  <div className="-my-3">
                    <FsrsPrecedentCard precedents={hitPrecedents} currentHit={isHit} />
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BLOCO 5: DOCK DE AÇÃO / AGENDAMENTO FSRS */}
      <div className="mt-auto pt-1">
        {!hasSubmitted ? (
          <button
            type="button"
            disabled={!selectedChoice}
            onClick={handleSubmitAnswer}
            className="w-full h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 disabled:bg-slate-100 dark:disabled:bg-slate-850 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:border disabled:border-slate-200 dark:disabled:border-slate-800 text-white dark:text-slate-950 font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2.5"
          >
            <span>Confirmar resposta</span>
            <kbd className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/20">
              Enter
            </kbd>
          </button>
        ) : progressiveMeta?.onAdvanceProgressive ? (
          <button
            type="button"
            data-testid="btn-progressive-next"
            onClick={() => handleFinishReview()}
            className="w-full h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-sm transition-colors cursor-pointer flex items-center justify-between"
          >
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-black/15">
              {progressiveMeta.currentIndex}/{progressiveMeta.totalQuestions}
            </span>
            <span>
              {progressiveMeta.currentIndex >= progressiveMeta.totalQuestions
                ? 'Concluir revisão da aula'
                : 'Próxima questão da revisão'}
            </span>
            <kbd className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-black/15">
              Enter
            </kbd>
          </button>
        ) : isHit && isLuckyHitFlagged ? (
          <button
            type="button"
            data-testid="btn-submit-lucky-hit"
            onClick={() => handleFinishReview(0.0, { luckyHit: true })}
            className="w-full h-11 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Reagendar curto (+1d) · Acerto por sorte</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        ) : isHit && fsrsOptions ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Agendar próxima revisão
              </span>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                Teclas 1, 2 ou 3
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleFinishReview(0.65)}
                className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] hover:bg-amber-500/[0.15] text-amber-800 dark:text-amber-200 transition-colors cursor-pointer text-left space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold">Difícil</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    1
                  </kbd>
                </div>
                <div className="font-mono text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                  +{fsrsOptions[2].nextInterval}d <span className="opacity-70">· {fsrsOptions[2].shortDate}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleFinishReview(0.85)}
                className="p-2.5 rounded-xl border border-emerald-600 dark:border-emerald-500 bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 transition-colors cursor-pointer text-left space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold">Bom</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/15">
                    2 · ↵
                  </kbd>
                </div>
                <div className="font-mono text-[11px] font-semibold tabular-nums opacity-95">
                  +{fsrsOptions[3].nextInterval}d <span className="opacity-80">· {fsrsOptions[3].shortDate}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleFinishReview(1.0)}
                className="p-2.5 rounded-xl border border-sky-500/30 bg-sky-500/[0.08] hover:bg-sky-500/[0.15] text-sky-800 dark:text-sky-200 transition-colors cursor-pointer text-left space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold">Fácil</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                    3
                  </kbd>
                </div>
                <div className="font-mono text-[11px] font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                  +{fsrsOptions[4].nextInterval}d <span className="opacity-70">· {fsrsOptions[4].shortDate}</span>
                </div>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleFinishReview(0.0)}
            className="w-full h-11 px-4 rounded-xl bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 text-white font-semibold text-sm transition-colors cursor-pointer flex items-center justify-between"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Reagendar (+{fsrsOptions?.[1]?.nextInterval || 1}d) e próxima</span>
            <kbd className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-black/20">
              Enter
            </kbd>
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
