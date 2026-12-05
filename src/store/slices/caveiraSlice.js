import { toast } from 'sonner';
import { decodeHtmlEntities } from '../../lib/htmlEntities';
import { cleanAltText } from '../storeConfig';
import { normalizeErrorReason, getErrorCauseMeta } from '../../lib/errorAutopsy';
import { addDaysToLocalDateStr } from '../../lib/lessonMastery';
import {
  matchesCaveiraReview,
  enrichCaveiraQuestionPayload,
  pickRicherText,
  pickRicherHtml,
  mergeImageUrlArrays,
  mergeAlternativesWithHtml,
  resolveQuestionAnsweredDateStr,
  persistLocalCaveiraQuestions,
  clearLocalCaveiraQuestions,
} from '../helpers/storeHydration';

export const createCaveiraSlice = (set, get) => ({
      resolveCaveiraSubject: (question, subjects = {}) => {
        const norm = (str) => String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const rawSub = String(question?.subject || question?.canonicalSubject || '').trim();
        const rawTop = String(question?.topic || '').trim();
        const s = norm(rawSub);
        const t = norm(rawTop);
        const c = norm(question?.content || '');
        const full = `${s} ${t} ${c}`;

        let canonical = rawSub && rawSub !== 'Geral' ? rawSub : '';
        if (s.includes('informatica') || t.includes('informatica') || t.includes('seguranca da informacao') || t.includes('computacao em nuvem') || t.includes('redes de computadores')) {
          canonical = 'Informática';
        } else if (s.includes('portugues') || s.includes('lingua portuguesa')) {
          canonical = 'Língua Portuguesa';
        } else if (s.includes('raciocinio logico') || s.includes('rlm') || s.includes('matematica')) {
          canonical = 'Raciocínio Lógico-Matemático';
        } else if (s.includes('fisica')) {
          canonical = 'Física';
        } else if (s.includes('etica')) {
          canonical = 'Ética e Cidadania';
        } else if (s.includes('geopolitica')) {
          canonical = 'Geopolítica';
        } else if (s.includes('ingles') || s.includes('espanhol') || s.includes('lingua estrangeira')) {
          canonical = 'Língua Estrangeira';
        } else if (s.includes('transito') || s.includes('ctb') || s.includes('contran')) {
          canonical = (full.includes('contran') || full.includes('resolucao')) ? 'Resoluções do CONTRAN' : 'Legislação de Trânsito (CTB)';
        } else if (s.includes('constitucional')) {
          canonical = 'Direito Constitucional';
        } else if (s.includes('administrativo')) {
          canonical = 'Direito Administrativo';
        } else if (s.includes('processual penal') || s.includes('processo penal')) {
          canonical = 'Direito Processual Penal';
        } else if (s.includes('penal especial') || s.includes('legislacao especial') || s.includes('leis especiais')) {
          canonical = 'Legislação Penal Especial';
        } else if (s.includes('direitos humanos')) {
          canonical = 'Direitos Humanos';
        } else if (s.includes('direito penal')) {
          canonical = 'Direito Penal';
        } else if (s.includes('legislacao aplicada') || s.includes('policia civil') || s.includes('estatuto')) {
          canonical = rawSub.length > 32 ? 'Legislação Institucional' : rawSub;
        } else if (!canonical) {
          if (full.includes('informatica') || full.includes('seguranca da informacao') || full.includes('cloud computing')) canonical = 'Informática';
          else if (full.includes('transito') || full.includes('ctb') || full.includes('contran')) canonical = 'Legislação de Trânsito (CTB)';
          else if (full.includes('constitucional')) canonical = 'Direito Constitucional';
          else if (full.includes('administrativo')) canonical = 'Direito Administrativo';
          else if (full.includes('processo penal') || full.includes('inquerito')) canonical = 'Direito Processual Penal';
          else if (full.includes('direito penal')) canonical = 'Direito Penal';
          else canonical = rawTop && rawTop !== 'Geral' ? rawTop : 'Questão Caveira';
        }

        const normTarget = norm(canonical);
        const normRawSub = norm(rawSub);
        let matchedSubjectId = null;

        for (const [subId, sub] of Object.entries(subjects || {})) {
          const sNameNorm = norm(sub?.name || '');
          if (!sNameNorm || sNameNorm.length < 3) continue;
          if (
            (normTarget && (normTarget === sNameNorm || (sNameNorm.length >= 5 && (normTarget.includes(sNameNorm) || sNameNorm.includes(normTarget))))) ||
            (normRawSub && (normRawSub === sNameNorm || (sNameNorm.length >= 5 && (normRawSub.includes(sNameNorm) || sNameNorm.includes(normRawSub)))))
          ) {
            matchedSubjectId = subId;
            break;
          }
        }

        const fallbackSubjectId = 'caveira_sub_' + (normTarget.replace(/[^a-z0-9]+/g, '_') || 'geral');
        return {
          subjectId: matchedSubjectId || fallbackSubjectId,
          customSubjectName: canonical || rawSub || 'Questão Caveira'
        };
      },

      addCaveiraQuestion: (question) => {
        if (!question || !question.id) return false;
        const { caveiraQuestions = [], addXP, setCoins, boostPetWithStudy } = get();
        const existingIdx = caveiraQuestions.findIndex(q => q.id === question.id);
        
        let updatedList = [...caveiraQuestions];
        const isNew = existingIdx === -1;

        if (isNew) {
          const enriched = enrichCaveiraQuestionPayload(null, question);
          updatedList.unshift(enriched);
          if (enriched.hit) {
            addXP(25, `Questão Caveira ${question.id} Acertada`);
            setCoins(c => c + 3);
          } else {
            addXP(10, `Questão Caveira ${question.id} Analisada`);
          }
          boostPetWithStudy('review');
        } else {
          updatedList[existingIdx] = enrichCaveiraQuestionPayload(updatedList[existingIdx], question);
        }

        set({ caveiraQuestions: updatedList });
        try { persistLocalCaveiraQuestions(updatedList, get().user?.id || null); } catch (_) {}

        if (!question.hit || question.confidence === 'chute' || question.confidence === 'duvida' || question.fsrsRequested) {
          get().createFsrsCardFromCaveira(updatedList.find(q => q.id === question.id) || question, true);
        }
        const activeMission = get().activePracticeMission;
        if (activeMission && activeMission.status === 'active') {
          get().recordMissionQuestionAnswer?.(question.id, Boolean(question.hit), question);
        }
        return true;
      },

      importCaveiraQuestions: (questionsList, silent = true) => {
        if (!Array.isArray(questionsList) || questionsList.length === 0) return 0;
        const { caveiraQuestions = [], addXP, setCoins } = get();
        
        const map = new Map();

        // Preserva existentes válidos
        caveiraQuestions.forEach(q => {
          if (!q || !q.id) return;
          map.set(q.id, q);
        });
        
        let newCount = 0;
        let updatedExisting = false;
        const activeMission = get().activePracticeMission;
        const missionStartedAt =
          activeMission && activeMission.status === 'active'
            ? Number(activeMission.startedAt) || 0
            : 0;
        const newlyAnsweredForMission = [];

        questionsList.forEach(q => {
          if (!q || !q.id) return;
          const prev = map.get(q.id);
          if (!prev) {
            newCount++;
            const enrichedNew = enrichCaveiraQuestionPayload(null, q);
            map.set(q.id, enrichedNew);
            if (missionStartedAt > 0) {
              const qTs = new Date(enrichedNew.timestamp || enrichedNew.updatedAt || Date.now()).getTime();
              if (Number.isFinite(qTs) && qTs >= missionStartedAt - 15000) {
                newlyAnsweredForMission.push({
                  id: enrichedNew.id,
                  hit: Boolean(enrichedNew.hit),
                  subject: enrichedNew.subject,
                  canonicalSubject: enrichedNew.canonicalSubject,
                });
              }
            }
          } else {
            const prevIsNewer = Boolean(prev.updatedAt && (!q.updatedAt || prev.updatedAt > q.updatedAt));
            const baseMerged = prevIsNewer
              ? {
                  ...prev,
                  ...q,
                  confidence: prev.confidence,
                  errorReason: prev.errorReason,
                  fsrsRequested: prev.fsrsRequested,
                  fsrsDismissed: Boolean((prev.fsrsDismissed && !q.fsrsRequested) || q.fsrsDismissed),
                  priorityReview: prev.priorityReview,
                  userNote: (prev.userNote !== undefined && prev.userNote !== '') ? prev.userNote : (q.userNote || ''),
                  teacherComment: pickRicherText(prev.teacherComment, q.teacherComment),
                  teacherCommentHtml: pickRicherHtml(prev.teacherCommentHtml, q.teacherCommentHtml),
                  teacherCommentImages: mergeImageUrlArrays(prev.teacherCommentImages, q.teacherCommentImages),
                  contentHtml: pickRicherHtml(prev.contentHtml, q.contentHtml),
                  supportingContent: pickRicherText(prev.supportingContent, q.supportingContent),
                  supportingHtml: pickRicherHtml(prev.supportingHtml, q.supportingHtml),
                  supportingImages: mergeImageUrlArrays(prev.supportingImages, q.supportingImages),
                  contentImages: mergeImageUrlArrays(prev.contentImages, q.contentImages),
                  mirrorProven: Boolean(prev.mirrorProven || q.mirrorProven),
                  mirrorQuestionId: prev.mirrorQuestionId || q.mirrorQuestionId || '',
                  mirrorProvenAt: prev.mirrorProvenAt || q.mirrorProvenAt || null,
                  alternatives: mergeAlternativesWithHtml(prev.alternatives, q.alternatives),
                  updatedAt: prev.updatedAt
                }
              : {
                  ...prev,
                  ...q,
                  mirrorProven: Boolean(prev.mirrorProven || q.mirrorProven),
                  mirrorQuestionId: q.mirrorQuestionId || prev.mirrorQuestionId || '',
                  mirrorProvenAt: q.mirrorProvenAt || prev.mirrorProvenAt || null,
                  fsrsDismissed: Boolean((prev.fsrsDismissed && !q.fsrsRequested) || q.fsrsDismissed),
                  teacherComment: pickRicherText(prev.teacherComment, q.teacherComment),
                  teacherCommentHtml: pickRicherHtml(prev.teacherCommentHtml, q.teacherCommentHtml),
                  teacherCommentImages: mergeImageUrlArrays(prev.teacherCommentImages, q.teacherCommentImages),
                  contentHtml: pickRicherHtml(prev.contentHtml, q.contentHtml),
                  supportingContent: pickRicherText(prev.supportingContent, q.supportingContent),
                  supportingHtml: pickRicherHtml(prev.supportingHtml, q.supportingHtml),
                  supportingImages: mergeImageUrlArrays(prev.supportingImages, q.supportingImages),
                  contentImages: mergeImageUrlArrays(prev.contentImages, q.contentImages),
                  userNote: (q.userNote !== undefined && q.userNote !== '') ? q.userNote : (prev.userNote || ''),
                  alternatives: mergeAlternativesWithHtml(prev.alternatives, q.alternatives)
                };
            const mergedItem = enrichCaveiraQuestionPayload(prev, baseMerged);

            if (
              prev.confidence !== mergedItem.confidence ||
              prev.errorReason !== mergedItem.errorReason ||
              Boolean(prev.fsrsRequested) !== Boolean(mergedItem.fsrsRequested) ||
              Boolean(prev.priorityReview) !== Boolean(mergedItem.priorityReview) ||
              Boolean(prev.mirrorProven) !== Boolean(mergedItem.mirrorProven) ||
              (prev.userNote || '') !== (mergedItem.userNote || '') ||
              (prev.teacherComment || '') !== (mergedItem.teacherComment || '') ||
              (prev.teacherCommentHtml || '') !== (mergedItem.teacherCommentHtml || '') ||
              JSON.stringify(prev.teacherCommentImages || []) !== JSON.stringify(mergedItem.teacherCommentImages || []) ||
              (prev.contentHtml || '') !== (mergedItem.contentHtml || '') ||
              (prev.supportingContent || '') !== (mergedItem.supportingContent || '') ||
              (prev.supportingHtml || '') !== (mergedItem.supportingHtml || '') ||
              JSON.stringify(prev.supportingImages || []) !== JSON.stringify(mergedItem.supportingImages || []) ||
              JSON.stringify(prev.contentImages || []) !== JSON.stringify(mergedItem.contentImages || []) ||
              (prev.commentSource || '') !== (mergedItem.commentSource || '') ||
              prev.communityCorrectPct !== mergedItem.communityCorrectPct ||
              (Array.isArray(prev.attempts) ? prev.attempts.length : 0) !== (Array.isArray(mergedItem.attempts) ? mergedItem.attempts.length : 0) ||
              prev.hit !== mergedItem.hit ||
              prev.subject !== mergedItem.subject ||
              prev.topic !== mergedItem.topic ||
              prev.userChoice !== mergedItem.userChoice ||
              prev.correctChoice !== mergedItem.correctChoice ||
              (!prev.alternatives && mergedItem.alternatives) ||
              JSON.stringify(prev.alternatives || null) !== JSON.stringify(mergedItem.alternatives || null)
            ) {
              updatedExisting = true;
            }
            const prevAttemptsLen = Array.isArray(prev.attempts) ? prev.attempts.length : 0;
            const nextAttemptsLen = Array.isArray(mergedItem.attempts) ? mergedItem.attempts.length : 0;
            if (missionStartedAt > 0 && nextAttemptsLen > prevAttemptsLen) {
              const latestTs = new Date(
                mergedItem.timestamp || mergedItem.updatedAt || Date.now()
              ).getTime();
              if (Number.isFinite(latestTs) && latestTs >= missionStartedAt - 15000) {
                newlyAnsweredForMission.push({
                  id: mergedItem.id,
                  hit: Boolean(mergedItem.hit),
                  subject: mergedItem.subject,
                  canonicalSubject: mergedItem.canonicalSubject,
                });
              }
            }
            map.set(q.id, mergedItem);
          }
        });

        const merged = Array.from(map.values()).sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

        if (newCount === 0 && !updatedExisting && map.size === caveiraQuestions.length) {
          get().syncAndRepairCaveiraReviews?.();
          if (!silent) toast.info('As questões já estavam atualizadas no QG.');
          return 0;
        }
        
        if (newCount > 0) {
          addXP(newCount * 15, `${newCount} Questões Caveira Sincronizadas`);
          setCoins(c => c + Math.min(100, newCount * 2));
          toast.success(`🎯 ${newCount} novas questões do Projeto Caveira sincronizadas!`);
        } else if (!silent) {
          toast.success('🔄 Questões do Projeto Caveira sincronizadas com sucesso!');
        }

        set({ caveiraQuestions: merged });
        try { persistLocalCaveiraQuestions(merged, get().user?.id || null); } catch (_) {}

        // Sincroniza, repara e agenda no FSRS todas as questões erradas sem duplicar
        get().syncAndRepairCaveiraReviews?.();

        if (newlyAnsweredForMission.length > 0) {
          newlyAnsweredForMission.forEach((item) => {
            get().recordMissionQuestionAnswer?.(item.id, Boolean(item.hit), item);
          });
        }
        return newCount;
      },

      updateCaveiraQuestion: (id, updates) => {
        const { caveiraQuestions = [] } = get();
        const updatedAt = new Date().toISOString();
        const enrichedUpdates = { ...updates, updatedAt };
        const updated = caveiraQuestions.map(q => q.id === id ? { ...q, ...enrichedUpdates } : q);
        set({ caveiraQuestions: updated });
        try { persistLocalCaveiraQuestions(updated, get().user?.id || null); } catch (_) {}
        try { window.postMessage({ source: 'QG_WEB_APP', type: 'UPDATE_CAVEIRA_QUESTION', payload: { id, updates: enrichedUpdates } }, '*'); } catch (_) {}
        get().syncAndRepairCaveiraReviews?.();
      },

      deleteCaveiraQuestion: (id, { fromRemote = false, silent = false } = {}) => {
        const { caveiraQuestions = [], reviews = [] } = get();
        const updated = caveiraQuestions.filter(q => q.id !== id);
        const filteredReviews = reviews.filter(r => !matchesCaveiraReview(r, id));
        set({ caveiraQuestions: updated, reviews: filteredReviews });
        try { persistLocalCaveiraQuestions(updated, get().user?.id || null); } catch (_) {}
        try {
          window.postMessage(
            { source: 'QG_WEB_APP', type: 'DELETE_CAVEIRA_QUESTION', payload: { id, enqueueOutbox: !fromRemote } },
            window.location.origin
          );
        } catch (_) {}
        if (!fromRemote && !silent) {
          toast.success('Questão removida do histórico.');
        }
      },

      clearCaveiraQuestions: () => {
        const { reviews = [] } = get();
        const filteredReviews = reviews.filter(r => !(r.isCaveiraQuestion || String(r.id || '').startsWith('rev_caveira_') || String(r.topicName || '').startsWith('[Caveira')));
        set({ caveiraQuestions: [], reviews: filteredReviews });
        try { clearLocalCaveiraQuestions(); } catch (_) {}
        try { window.postMessage({ source: 'QG_WEB_APP', type: 'CLEAR_SESSION' }, '*'); } catch (_) {}
        toast.info('Histórico do Raio-X Caveira limpo.');
      },

      advanceFutureReviews: (targetDateStr) => {
        const { reviews = [], progressiveReviews = [], getLocalDateStr, playSound } = get();
        const todayStr = getLocalDateStr();
        let movedCount = 0;
        const updatedReviews = reviews.map(r => {
          if (r && r.nextDateStr === targetDateStr && r.nextDateStr > todayStr) {
            movedCount++;
            return { ...r, nextDateStr: todayStr, manuallyAdvancedDate: todayStr, updatedAt: Date.now() };
          }
          return r;
        });
        const updatedProgressive = progressiveReviews.map(pr => {
          if (pr && pr.nextDateStr === targetDateStr && pr.nextDateStr > todayStr) {
            movedCount++;
            return { ...pr, nextDateStr: todayStr, updatedAt: Date.now() };
          }
          return pr;
        });
        if (movedCount > 0) {
          set({ reviews: updatedReviews, progressiveReviews: updatedProgressive });
          playSound?.('coin');
          const [y, m, d] = targetDateStr.split('-');
          toast.success(`⚡ ${movedCount} ${movedCount === 1 ? 'revisão adiantada' : 'revisões adiantadas'} de ${d}/${m}/${y} para hoje!`);
        } else {
          toast.info('Nenhuma revisão pendente nesta data para adiantar.');
        }
        return movedCount;
      },

      createFsrsCardFromCaveira: (question, silent = false) => {
        if (!question || !question.id) return false;
        const { reviews = [], caveiraQuestions = [], getLocalDateStr, subjects, playSound, resolveCaveiraSubject } = get();
        const { subjectId, customSubjectName } = resolveCaveiraSubject(question, subjects);

        const sanitizedAlternatives = Array.isArray(question.alternatives)
          ? question.alternatives.map(a => ({
              ...a,
              text: decodeHtmlEntities(cleanAltText(a?.text || a?.label || '', a?.letter))
            }))
          : null;

        const qDataPayload = {
          id: question.id,
          content: decodeHtmlEntities(question.content || ''),
          contentHtml: question.contentHtml || '',
          supportingContent: decodeHtmlEntities(question.supportingContent || ''),
          supportingHtml: question.supportingHtml || '',
          supportingImages: Array.isArray(question.supportingImages) ? question.supportingImages : [],
          contentImages: Array.isArray(question.contentImages) ? question.contentImages : [],
          alternatives: sanitizedAlternatives,
          userChoice: question.userChoice,
          correctChoice: question.correctChoice,
          subject: question.subject || customSubjectName,
          topic: question.topic || '',
          canonicalSubject: customSubjectName,
          banca: question.banca,
          ano: question.ano,
          hit: Boolean(question.hit),
          confidence: question.confidence || (question.hit ? 'sabia' : 'duvida'),
          errorReason: normalizeErrorReason(question.errorReason),
          userNote: question.userNote || '',
          teacherComment: decodeHtmlEntities(question.teacherComment || ''),
          teacherCommentHtml: question.teacherCommentHtml || '',
          teacherCommentImages: Array.isArray(question.teacherCommentImages) ? question.teacherCommentImages : [],
          timestamp: question.timestamp || null,
          mirrorProven: Boolean(question.mirrorProven),
          mirrorQuestionId: question.mirrorQuestionId || '',
          mirrorProvenAt: question.mirrorProvenAt || null
        };

        const noteLine = question.userNote ? `\nBizu / Anotação Tática: ${question.userNote}` : '';
        const topicLabel = question.topic && question.topic !== question.subject
          ? `${customSubjectName} ➔ ${question.topic}`
          : (question.topic || customSubjectName);

        // Verifica se já existe um card ativo desta questão no FSRS
        const existingMatches = reviews.filter(r => matchesCaveiraReview(r, question.id));

        if (existingMatches.length > 0) {
          // Atualiza o primeiro card existente com os metadados completos e remove duplicatas
          const primaryId = existingMatches[0].id;
          const duplicateIds = new Set(existingMatches.slice(1).map(r => r.id));
          const repairedReviews = reviews
            .filter(r => !duplicateIds.has(r.id))
            .map(r => r.id === primaryId ? {
              ...r,
              caveiraQuestionId: question.id,
              isCaveiraQuestion: true,
              customSubjectName,
              subjectId,
              createdAt: question.timestamp || r.createdAt || null,
              topicName: `[Caveira ${question.id}] ${topicLabel}`,
              questionData: { ...(r.questionData || {}), ...qDataPayload }
            } : r);

          const updatedQuestions = caveiraQuestions.map(q => q.id === question.id ? { ...q, fsrsCreated: true, fsrsDismissed: false } : q);
          set({ reviews: repairedReviews, caveiraQuestions: updatedQuestions });
          try { persistLocalCaveiraQuestions(updatedQuestions, get().user?.id || null); } catch (_) {}
          if (!silent) {
            toast.info(`🃏 Questão ${question.id} já está na fila de revisão FSRS!`);
          }
          return false;
        }

        const todayStr = getLocalDateStr();

        const reasonLine = question.hit
          ? `Motivo da revisão: ${question.confidence === 'chute' ? 'Acertou no Chute 🎲' : question.confidence === 'duvida' ? 'Acertou com Dúvida 🤔' : 'Revisão Manual 📌'}`
          : `Autópsia do erro: ${getErrorCauseMeta(question.errorReason).label}`;

        const isMirrorProven = Boolean(question.mirrorProven);
        const answeredDateStr = resolveQuestionAnsweredDateStr(question, null, getLocalDateStr, todayStr);
        const minDueDate = addDaysToLocalDateStr(answeredDateStr, 1);
        const initialNextDate = isMirrorProven
          ? addDaysToLocalDateStr(todayStr, 3)
          : (minDueDate > todayStr ? minDueDate : todayStr);

        const newReview = {
          id: 'rev_caveira_' + question.id,
          caveiraQuestionId: question.id,
          isCaveiraQuestion: true,
          customSubjectName,
          createdAt: question.timestamp || new Date().toISOString(),
          questionData: qDataPayload,
          subjectId,
          topicName: `[Caveira ${question.id}] ${topicLabel}`,
          notes: `Enunciado: ${question.content || ''}\nGabarito: ${question.correctChoice} (Você marcou: ${question.userChoice})\n${reasonLine}${noteLine}`,
          nextDateStr: initialNextDate,
          interval: isMirrorProven ? 3 : 0,
          stability: isMirrorProven ? 3 : 0,
          difficulty: 0,
          ...(isMirrorProven ? { mirrorDowngraded: true } : {}),
          lastReviewDate: null,
          lastPerformance: undefined
        };

        const updatedQuestions = caveiraQuestions.map(q => q.id === question.id ? { ...q, fsrsCreated: true, fsrsDismissed: false } : q);
        set({ reviews: [newReview, ...reviews], caveiraQuestions: updatedQuestions });
        try { persistLocalCaveiraQuestions(updatedQuestions, get().user?.id || null); } catch (_) {}
        if (!silent) {
          playSound('coin');
          if (initialNextDate > todayStr) {
            const tomorrowStr = addDaysToLocalDateStr(todayStr, 1);
            const dateLabel = initialNextDate === tomorrowStr
              ? 'amanhã'
              : `em ${initialNextDate.split('-').reverse().slice(0, 2).join('/')}`;
            toast.success(`🃏 Questão ${question.id} agendada para revisão FSRS ${dateLabel}!`);
          } else {
            toast.success(`🃏 Questão ${question.id} adicionada à fila de Revisões FSRS!`);
          }
        }
        return true;
      },

      syncAndRepairCaveiraReviews: () => {
        const { reviews = [], caveiraQuestions = [], subjects = {}, getLocalDateStr, resolveCaveiraSubject } = get();
        const qMap = new Map();
        caveiraQuestions.forEach(q => {
          if (q && q.id) qMap.set(String(q.id).trim().toUpperCase(), q);
        });

        const seenCaveiraIds = new Set();
        let reviewsChanged = false;
        let questionsChanged = false;
        const repairedReviews = [];
        const todayStr = getLocalDateStr();

        for (const rev of reviews) {
          const isCaveira = Boolean(
            rev.isCaveiraQuestion ||
            rev.questionData ||
            String(rev.id || '').startsWith('rev_caveira_') ||
            String(rev.topicName || '').startsWith('[Caveira')
          );

          // FSRS é exclusivo para questões do Caveira: descarta cartões legados de aulas do ciclo
          if (!isCaveira) {
            reviewsChanged = true;
            continue;
          }

          // Extrai o ID da questão (ex.: Q\d+ ou fps-...)
          const idMatch =
            String(rev.caveiraQuestionId || '').match(/Q\d+/i) ||
            String(rev.id || '').match(/Q\d+/i) ||
            String(rev.topicName || '').match(/Q\d+/i);
          const rawQId = idMatch ? idMatch[0].toUpperCase() : String(rev.caveiraQuestionId || rev.id || '').replace(/^rev_caveira_/, '');
          const normKey = String(rawQId).trim().toUpperCase();

          // Remove cartões duplicados da mesma questão Caveira
          if (seenCaveiraIds.has(normKey)) {
            reviewsChanged = true;
            continue;
          }
          seenCaveiraIds.add(normKey);

          const matchedQ = qMap.get(normKey);
          const qId = matchedQ?.id || rawQId;

          // Extrai dados de fallback das notas/título caso a questão seja antiga
          let parsedContent = '';
          let parsedCorrect = 'C';
          let parsedUser = 'E';
          if (rev.notes) {
            const enunMatch = rev.notes.match(/Enunciado:\s*([\s\S]*?)(?:\nGabarito:|$)/i);
            if (enunMatch) parsedContent = enunMatch[1].trim();
            const gabMatch = rev.notes.match(/Gabarito:\s*([A-E])\s*\(Voc[eê] marcou:\s*([A-E])\)/i);
            if (gabMatch) {
              parsedCorrect = gabMatch[1].toUpperCase();
              parsedUser = gabMatch[2].toUpperCase();
            }
          }

          const rawTitleClean = String(rev.topicName || '').replace(/^\[Caveira\s*Q?\d*\]\s*/i, '').trim();
          const titleParts = rawTitleClean.split(/\s*(?:->|➔)\s*/);
          const fallbackSub = titleParts[0] || 'Questão Caveira';
          const fallbackTop = titleParts.slice(1).join(' ➔ ') || fallbackSub;

          const sourceQuestion = matchedQ || rev.questionData || {
            id: qId,
            content: parsedContent || rawTitleClean,
            correctChoice: parsedCorrect,
            userChoice: parsedUser,
            subject: fallbackSub,
            topic: fallbackTop
          };

          const rawAlts = matchedQ?.alternatives || rev.questionData?.alternatives || null;
          const sanitizedAlts = Array.isArray(rawAlts)
            ? rawAlts.map(a => ({
                ...a,
                text: decodeHtmlEntities(cleanAltText(a?.text || a?.label || '', a?.letter))
              }))
            : null;

          const { subjectId, customSubjectName } = resolveCaveiraSubject(sourceQuestion, subjects);
          const resolvedTimestamp = matchedQ?.timestamp || rev.questionData?.timestamp || rev.createdAt || null;
          const mergedQuestionData = {
            id: qId,
            content: decodeHtmlEntities(matchedQ?.content || rev.questionData?.content || parsedContent || rawTitleClean),
            contentHtml: pickRicherHtml(rev.questionData?.contentHtml, matchedQ?.contentHtml),
            supportingContent: decodeHtmlEntities(
              matchedQ ? (matchedQ.supportingContent ?? '') : (rev.questionData?.supportingContent || '')
            ),
            supportingHtml: matchedQ
              ? (matchedQ.supportingHtml || '')
              : (rev.questionData?.supportingHtml || ''),
            supportingImages: matchedQ && Array.isArray(matchedQ.supportingImages)
              ? matchedQ.supportingImages
              : (Array.isArray(rev.questionData?.supportingImages) ? rev.questionData.supportingImages : []),
            contentImages: matchedQ && Array.isArray(matchedQ.contentImages)
              ? matchedQ.contentImages
              : (Array.isArray(rev.questionData?.contentImages) ? rev.questionData.contentImages : []),
            alternatives: sanitizedAlts,
            userChoice: matchedQ?.userChoice || rev.questionData?.userChoice || parsedUser,
            correctChoice: matchedQ?.correctChoice || rev.questionData?.correctChoice || parsedCorrect,
            subject: matchedQ?.subject || rev.questionData?.subject || fallbackSub,
            topic: matchedQ?.topic || rev.questionData?.topic || fallbackTop,
            canonicalSubject: customSubjectName,
            banca: matchedQ?.banca || rev.questionData?.banca || '',
            ano: matchedQ?.ano || rev.questionData?.ano || '',
            hit: matchedQ ? Boolean(matchedQ.hit) : Boolean(rev.questionData?.hit),
            confidence: matchedQ?.confidence || rev.questionData?.confidence || 'sabia',
            errorReason: normalizeErrorReason(matchedQ?.errorReason || rev.questionData?.errorReason || 'base'),
            userNote: matchedQ?.userNote || rev.questionData?.userNote || '',
            teacherComment: decodeHtmlEntities(matchedQ?.teacherComment || rev.questionData?.teacherComment || ''),
            teacherCommentHtml: pickRicherHtml(rev.questionData?.teacherCommentHtml, matchedQ?.teacherCommentHtml),
            teacherCommentImages: matchedQ && Array.isArray(matchedQ.teacherCommentImages)
              ? matchedQ.teacherCommentImages
              : (Array.isArray(rev.questionData?.teacherCommentImages) ? rev.questionData.teacherCommentImages : []),
            timestamp: resolvedTimestamp,
            mirrorProven: Boolean(matchedQ?.mirrorProven || rev.questionData?.mirrorProven || rev.mirrorDowngraded),
            mirrorQuestionId: matchedQ?.mirrorQuestionId || rev.questionData?.mirrorQuestionId || '',
            mirrorProvenAt: matchedQ?.mirrorProvenAt || rev.questionData?.mirrorProvenAt || null
          };

          const topicLabel = mergedQuestionData.topic && mergedQuestionData.topic !== mergedQuestionData.subject
            ? `${customSubjectName} ➔ ${mergedQuestionData.topic}`
            : (mergedQuestionData.topic || customSubjectName);
          const expectedTopicName = `[Caveira ${qId}] ${topicLabel}`;

          const isMirrorProven = Boolean(mergedQuestionData.mirrorProven);
          const needsMirrorDowngrade = Boolean(isMirrorProven && !rev.lastReviewDate && !rev.mirrorDowngraded);

          // Questões resolvidas hoje só entram na fila FSRS a partir de amanhã (a menos que tenham sido adiantadas manualmente hoje)
          const answeredDateStr = resolveQuestionAnsweredDateStr(matchedQ || rev.questionData, resolvedTimestamp, getLocalDateStr, todayStr);
          const minInitialDueDate = addDaysToLocalDateStr(answeredDateStr, 1);
          let repairedNextDateStr = rev.nextDateStr;
          let repairedInterval = rev.interval;
          let repairedStability = rev.stability;
          let repairedMirrorDowngraded = Boolean(rev.mirrorDowngraded);
          if (needsMirrorDowngrade) {
            repairedNextDateStr = addDaysToLocalDateStr(todayStr, 3);
            repairedInterval = Math.max(Number(rev.interval) || 0, 3);
            repairedStability = Math.max(Number(rev.stability) || 0, 3);
            repairedMirrorDowngraded = true;
          } else if (
            !rev.lastReviewDate &&
            !isMirrorProven &&
            rev.manuallyAdvancedDate !== todayStr &&
            minInitialDueDate > todayStr &&
            (!repairedNextDateStr || repairedNextDateStr <= todayStr)
          ) {
            repairedNextDateStr = minInitialDueDate;
          }

          const altsMismatch = JSON.stringify(rev.questionData?.alternatives || null) !== JSON.stringify(sanitizedAlts);

          if (
            !rev.isCaveiraQuestion ||
            rev.caveiraQuestionId !== qId ||
            rev.subjectId !== subjectId ||
            rev.customSubjectName !== customSubjectName ||
            rev.topicName !== expectedTopicName ||
            rev.nextDateStr !== repairedNextDateStr ||
            Boolean(rev.mirrorDowngraded) !== repairedMirrorDowngraded ||
            rev.createdAt !== resolvedTimestamp ||
            !rev.questionData ||
            rev.questionData.content !== mergedQuestionData.content ||
            (rev.questionData.contentHtml || '') !== (mergedQuestionData.contentHtml || '') ||
            (rev.questionData.supportingContent || '') !== (mergedQuestionData.supportingContent || '') ||
            (rev.questionData.supportingHtml || '') !== (mergedQuestionData.supportingHtml || '') ||
            JSON.stringify(rev.questionData.supportingImages || []) !== JSON.stringify(mergedQuestionData.supportingImages || []) ||
            JSON.stringify(rev.questionData.contentImages || []) !== JSON.stringify(mergedQuestionData.contentImages || []) ||
            rev.questionData.confidence !== mergedQuestionData.confidence ||
            rev.questionData.errorReason !== mergedQuestionData.errorReason ||
            Boolean(rev.questionData.mirrorProven) !== Boolean(mergedQuestionData.mirrorProven) ||
            rev.questionData.userNote !== mergedQuestionData.userNote ||
            rev.questionData.teacherComment !== mergedQuestionData.teacherComment ||
            (rev.questionData.teacherCommentHtml || '') !== (mergedQuestionData.teacherCommentHtml || '') ||
            JSON.stringify(rev.questionData.teacherCommentImages || []) !== JSON.stringify(mergedQuestionData.teacherCommentImages || []) ||
            rev.questionData.timestamp !== resolvedTimestamp ||
            altsMismatch
          ) {
            reviewsChanged = true;
          }

          repairedReviews.push({
            ...rev,
            caveiraQuestionId: qId,
            isCaveiraQuestion: true,
            subjectId,
            customSubjectName,
            createdAt: resolvedTimestamp,
            topicName: expectedTopicName,
            nextDateStr: repairedNextDateStr,
            interval: repairedInterval,
            stability: repairedStability,
            ...(repairedMirrorDowngraded ? { mirrorDowngraded: true } : {}),
            questionData: mergedQuestionData
          });
        }

        // Agora garante que toda questão errada (!q.hit) em caveiraQuestions tenha seu card FSRS e alternativas limpas
        const updatedCaveiraQuestions = caveiraQuestions.map(rawQ => {
          if (!rawQ || !rawQ.id) return rawQ;

          const decodedContentQ = decodeHtmlEntities(rawQ.content || '');
          const decodedSupportQ = decodeHtmlEntities(rawQ.supportingContent || '');
          const decodedTeacherQ = decodeHtmlEntities(rawQ.teacherComment || '');
          const textDecodedChanged =
            (rawQ.content || '') !== decodedContentQ ||
            (rawQ.supportingContent || '') !== decodedSupportQ ||
            (rawQ.teacherComment || '') !== decodedTeacherQ;

          const q = textDecodedChanged
            ? {
                ...rawQ,
                ...(rawQ.content !== undefined ? { content: decodedContentQ } : {}),
                ...(rawQ.supportingContent !== undefined ? { supportingContent: decodedSupportQ } : {}),
                ...(rawQ.teacherComment !== undefined ? { teacherComment: decodedTeacherQ } : {}),
              }
            : rawQ;

          let qAltsChanged = false;
          let sanitizedQAlts = q.alternatives;
          if (Array.isArray(q.alternatives)) {
            sanitizedQAlts = q.alternatives.map(a => {
              const clean = decodeHtmlEntities(cleanAltText(a?.text || a?.label || '', a?.letter));
              if (clean !== a?.text) qAltsChanged = true;
              return { ...a, text: clean };
            });
          }
          if (qAltsChanged || textDecodedChanged) {
            questionsChanged = true;
          }

          const needsFsrs = !q.fsrsDismissed && (!q.hit || q.confidence === 'chute' || q.confidence === 'duvida' || q.fsrsRequested);
          const normQKey = String(q.id).trim().toUpperCase();

          if (needsFsrs && !seenCaveiraIds.has(normQKey)) {
            seenCaveiraIds.add(normQKey);
            reviewsChanged = true;
            questionsChanged = true;

            const { subjectId, customSubjectName } = resolveCaveiraSubject(q, subjects);
            const topicLabel = q.topic && q.topic !== q.subject
              ? `${customSubjectName} ➔ ${q.topic}`
              : (q.topic || customSubjectName);
            const noteLine = q.userNote ? `\nBizu / Anotação Tática: ${q.userNote}` : '';
            const reasonLine = q.hit
              ? `Motivo da revisão: ${q.confidence === 'chute' ? 'Acertou no Chute 🎲' : 'Acertou com Dúvida 🤔'}`
              : `Motivo do erro: ${q.errorReason || 'Conteúdo'}`;

            const isMirrorProven = Boolean(q.mirrorProven);
            const answeredDateStr = resolveQuestionAnsweredDateStr(q, q.timestamp || null, getLocalDateStr, todayStr);
            const minDueDate = addDaysToLocalDateStr(answeredDateStr, 1);
            const initialNextDate = isMirrorProven
              ? addDaysToLocalDateStr(todayStr, 3)
              : (minDueDate > todayStr ? minDueDate : todayStr);

            repairedReviews.push({
              id: 'rev_caveira_' + q.id,
              caveiraQuestionId: q.id,
              isCaveiraQuestion: true,
              customSubjectName,
              createdAt: q.timestamp || null,
              subjectId,
              topicName: `[Caveira ${q.id}] ${topicLabel}`,
              questionData: {
                id: q.id,
                content: q.content || '',
                contentHtml: q.contentHtml || '',
                supportingContent: q.supportingContent || '',
                supportingHtml: q.supportingHtml || '',
                supportingImages: Array.isArray(q.supportingImages) ? q.supportingImages : [],
                contentImages: Array.isArray(q.contentImages) ? q.contentImages : [],
                alternatives: sanitizedQAlts || null,
                userChoice: q.userChoice,
                correctChoice: q.correctChoice,
                subject: q.subject || customSubjectName,
                topic: q.topic || '',
                canonicalSubject: customSubjectName,
                banca: q.banca,
                ano: q.ano,
                hit: Boolean(q.hit),
                confidence: q.confidence || (q.hit ? 'sabia' : 'duvida'),
                errorReason: q.errorReason || 'conteudo',
                userNote: q.userNote || '',
                teacherComment: q.teacherComment || '',
                teacherCommentHtml: q.teacherCommentHtml || '',
                teacherCommentImages: Array.isArray(q.teacherCommentImages) ? q.teacherCommentImages : [],
                timestamp: q.timestamp || null,
                mirrorProven: isMirrorProven,
                mirrorQuestionId: q.mirrorQuestionId || '',
                mirrorProvenAt: q.mirrorProvenAt || null
              },
              notes: `Enunciado: ${q.content || ''}\nGabarito: ${q.correctChoice} (Você marcou: ${q.userChoice})\n${reasonLine}${noteLine}`,
              nextDateStr: initialNextDate,
              interval: isMirrorProven ? 3 : 0,
              stability: isMirrorProven ? 3 : 0,
              difficulty: 0,
              ...(isMirrorProven ? { mirrorDowngraded: true } : {}),
              lastReviewDate: null,
              lastPerformance: undefined
            });
            return { ...q, alternatives: sanitizedQAlts, fsrsCreated: true };
          }
          if (needsFsrs && !q.fsrsCreated && seenCaveiraIds.has(normQKey)) {
            questionsChanged = true;
            return { ...q, alternatives: sanitizedQAlts, fsrsCreated: true };
          }
          if (qAltsChanged) {
            return { ...q, alternatives: sanitizedQAlts };
          }
          return q;
        });

        if (reviewsChanged || questionsChanged) {
          set({
            ...(reviewsChanged ? { reviews: repairedReviews } : {}),
            ...(questionsChanged ? { caveiraQuestions: updatedCaveiraQuestions } : {})
          });
          if (questionsChanged) {
            try { persistLocalCaveiraQuestions(updatedCaveiraQuestions, get().user?.id || null); } catch (_) {}
          }
        }
      },
});
