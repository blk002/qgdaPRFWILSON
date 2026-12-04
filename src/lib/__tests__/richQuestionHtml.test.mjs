import test from 'node:test';
import assert from 'node:assert/strict';
import { hasRichQuestionFormatting, parseRichQuestionHtml } from '../richQuestionHtml.js';

test('parseRichQuestionHtml preserva tags seguras aninhadas (Q50773) e decodifica entidades', () => {
  const html = 'Levou <u><strong><em>os cr&iacute;ticos</em></strong></u> da decis&atilde;o.<br>x<sup>2</sup> + H<sub>2</sub>O <mark>atenção</mark>';
  assert.equal(hasRichQuestionFormatting(html), true);

  const ast = parseRichQuestionHtml(html);
  assert.equal(ast[0].type, 'text');
  assert.equal(ast[0].value, 'Levou ');
  assert.equal(ast[1].type, 'tag');
  assert.equal(ast[1].tag, 'u');
  assert.equal(ast[1].children[0].tag, 'strong');
  assert.equal(ast[1].children[0].children[0].tag, 'em');
  assert.equal(ast[1].children[0].children[0].children[0].value, 'os críticos');
  assert.ok(ast.some((n) => n.type === 'br'));
  assert.ok(ast.some((n) => n.type === 'tag' && n.tag === 'sup'));
  assert.ok(ast.some((n) => n.type === 'tag' && n.tag === 'sub'));
  assert.ok(ast.some((n) => n.type === 'tag' && n.tag === 'mark'));
});

test('parseRichQuestionHtml bloqueia payloads XSS e tags não permitidas mantendo texto seguro', () => {
  const dirty =
    'Antes <script>alert(1)</script><img src=x onerror=alert(1)><span onclick="alert(2)">ok</span> <u>sublinhado';
  const ast = parseRichQuestionHtml(dirty);

  const serialize = (nodes) =>
    nodes
      .map((n) => (n.type === 'text' ? n.value : n.type === 'br' ? '<br>' : `<${n.tag}>${serialize(n.children)}</${n.tag}>`))
      .join('');

  const serialized = serialize(ast);
  assert.equal(serialized, 'Antes ok <u>sublinhado</u>');
  assert.ok(!/script|img|onerror|onclick|alert/i.test(serialized));
});

test('hasRichQuestionFormatting retorna false para texto simples', () => {
  assert.equal(hasRichQuestionFormatting(''), false);
  assert.equal(hasRichQuestionFormatting('Texto puro sem tags'), false);
});

test('parseRichQuestionHtml preserva "<" literal sem truncar nem engolir texto', () => {
  const serialize = (nodes) =>
    nodes
      .map((n) => (n.type === 'text' ? n.value : n.type === 'br' ? '<br>' : `<${n.tag}>${serialize(n.children)}</${n.tag}>`))
      .join('');

  const r1 = serialize(parseRichQuestionHtml('Resposta: “Ninguém” (sujeito <- simples) e <strong>continua</strong>.'));
  assert.equal(r1, 'Resposta: “Ninguém” (sujeito <- simples) e <strong>continua</strong>.');

  const r2 = serialize(parseRichQuestionHtml('Se x < 5 e y > 2, então <u>OK</u>.'));
  assert.equal(r2, 'Se x < 5 e y > 2, então <u>OK</u>.');
});
