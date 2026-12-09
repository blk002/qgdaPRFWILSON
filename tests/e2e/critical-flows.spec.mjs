import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/qgdaPRFWILSON/`;

function findBrowserExecutable() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for preview server at ${url}`);
}

function getLocalOffsetDateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];
}

async function run() {
  const executablePath = findBrowserExecutable();
  assert.ok(executablePath, 'Chrome/Edge executable not found on host');

  const previewProc = spawn(
    'npx.cmd',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    {
      shell: true,
      stdio: 'ignore',
    }
  );

  let browser = null;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu'],
    });

    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err?.message || String(err)));

    // Fluxo 1: Login local sem crash
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', 'teste@qgdaprf.local');
    await page.fill('input[type="password"]', 'Teste@2026');
    await page.click('button[type="submit"]');
    await page.waitForSelector('h1:has-text("Central de Estudos")', { timeout: 15000 });
    console.log('✔ Fluxo 1: Login local concluído e Central de Estudos aberta');

    // Fluxo 2: Semear cartão vencido hoje e validar Gate "Começar revisão" + Sem Spoiler + Cronômetro + Modo Prova Tela Cheia
    const todayStr = getLocalOffsetDateStr(0);
    const twoDaysAgoStr = getLocalOffsetDateStr(-2);
    await page.evaluate(({ today, twoDaysAgo }) => {
      const seededQuestion = {
        id: 'Q75808',
        subject: 'Língua Portuguesa',
        canonicalSubject: 'Língua Portuguesa',
        topic: 'Sintaxe -> Termos essenciais da oração -> Sujeito simples',
        content: 'Alterando-se o segmento "Ninguém ignora" por Não se ignora, o sujeito permanece indeterminado.',
        correctChoice: 'E',
        userChoice: 'C',
        hit: false,
        banca: 'CEBRASPE',
        ano: '2024',
        timestamp: `${twoDaysAgo}T09:00:00.000Z`,
      };
      const seededReview = {
        id: 'rev_caveira_Q75808',
        caveiraQuestionId: 'Q75808',
        isCaveiraQuestion: true,
        customSubjectName: 'Língua Portuguesa',
        topicName: '[Caveira Q75808] Língua Portuguesa -> Sintaxe -> Sujeito simples',
        createdAt: `${twoDaysAgo}T09:00:00.000Z`,
        nextDateStr: today,
        interval: 1,
        stability: 1.5,
        difficulty: 5,
        lastPerformance: 0.25,
        questionData: seededQuestion,
      };
      const snapRaw = localStorage.getItem('prf_qg_local_state');
      const snap = snapRaw ? JSON.parse(snapRaw) : { userId: 'local-test-user-001', data: {} };
      snap.userId = 'local-test-user-001';
      snap.dirty = true;
      snap.savedAt = new Date().toISOString();
      snap.data = {
        ...(snap.data || {}),
        reviews: [seededReview],
      };
      localStorage.setItem('prf_qg_local_state', JSON.stringify(snap));
      localStorage.setItem('prf_caveira_questions', JSON.stringify([seededQuestion]));
      localStorage.setItem('prf_caveira_owner_id', 'local-test-user-001');
      localStorage.setItem('prf_caveira_schema', 'v3_strict_clean');
    }, { today: todayStr, twoDaysAgo: twoDaysAgoStr });

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="review-start-gate"]', { timeout: 15000 });
    await page.waitForSelector('[data-testid="lesson-completion-locked-banner"]', { timeout: 5000 });

    const bodyBeforeStart = await page.locator('body').innerText();
    assert.equal(bodyBeforeStart.includes('Ninguém ignora'), false, 'Enunciado não deve aparecer antes de clicar em Começar revisão');
    assert.equal(bodyBeforeStart.includes('Sujeito simples'), false, 'Assunto não deve aparecer como spoiler');

    await page.click('[data-testid="btn-start-review-session"]');
    await page.waitForSelector('[data-testid="review-timer-bar"]', { timeout: 10000 });

    const bodyAfterStart = await page.locator('body').innerText();
    assert.equal(bodyAfterStart.includes('Ninguém ignora'), true, 'Enunciado deve aparecer após iniciar revisão');
    assert.equal(bodyAfterStart.includes('Língua Portuguesa'), true, 'Matéria deve aparecer');
    assert.equal(bodyAfterStart.includes('Sujeito simples'), false, 'Assunto não deve aparecer após iniciar revisão');

    // Modo Prova Tela Cheia + saída via Esc
    await page.click('[data-testid="btn-toggle-review-fullscreen"]');
    await page.waitForSelector('[data-testid="review-exam-fullscreen"]', { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="review-exam-fullscreen"]', { state: 'detached', timeout: 5000 });

    // Responder questão e concluir revisão (modo automático Opção A)
    await page.keyboard.press('e');
    await page.click('button:has-text("Confirmar resposta")');
    await page.waitForSelector('[data-testid="btn-fsrs-next-hit"]', { timeout: 5000 });
    assert.equal(await page.locator('button:has-text("Difícil")').count(), 0, 'Botão manual Difícil não deve aparecer no modo automático');
    await page.click('[data-testid="btn-fsrs-next-hit"]');
    await page.waitForSelector('text=Fila de revisão zerada', { timeout: 10000 });
    await page.waitForSelector('[data-testid="lesson-completion-locked-banner"]', { state: 'detached', timeout: 5000 });
    console.log('✔ Fluxo 2: Gate, cronômetro, anti-spoiler, Modo Prova e conclusão da revisão OK');

    // Fluxo 3: Persistência pós-F5 + IndexedDB qg_prf_web_db criado
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('text=Fila de revisão zerada', { timeout: 15000 });
    const hasIdb = await page.evaluate(async () => {
      if (typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        return dbs.some((d) => d.name === 'qg_prf_web_db');
      }
      return true;
    });
    assert.equal(hasIdb, true, 'Banco IndexedDB qg_prf_web_db deve existir');
    console.log('✔ Fluxo 3: Persistência pós-F5 e IndexedDB (qg_prf_web_db) verificados');

    // Fluxo 4: Navegação crítica + Cockpit Revisões (3 sub-abas) + Mini-Dashboard FSRS-5 + Painel de Saúde da Extensão em Config -> Sistema
    await page.goto(`${BASE_URL}#/revisoes`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="revisoes-tab-fila"]', { timeout: 10000 });
    await page.click('[data-testid="revisoes-tab-agenda"]');
    await page.waitForSelector('[data-testid="revisoes-agenda-view"]', { timeout: 10000 });
    await page.click('[data-testid="revisoes-tab-fsrs"]');
    await page.waitForSelector('[data-testid="fsrs-retention-dashboard"]', { timeout: 10000 });
    await page.waitForSelector('[data-testid="fsrs-calibration-panel"]', { timeout: 10000 });
    await page.goto(`${BASE_URL}#/config`, { waitUntil: 'networkidle' });
    await page.click('button:has-text("Sistema")');
    await page.waitForSelector('[data-testid="extension-health-panel"]', { timeout: 10000 });
    await page.goto(`${BASE_URL}#/edital`, { waitUntil: 'networkidle' });

    assert.equal(pageErrors.length, 0, `Erros de página detectados: ${pageErrors.join(' | ')}`);
    console.log('✔ Fluxo 4: Navegação crítica e Painel de Saúde da Extensão com 0 pageerrors');
  } finally {
    if (browser) await browser.close().catch(() => {});
    previewProc.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('❌ E2E failed:', err);
  process.exit(1);
});
