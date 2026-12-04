import { decodeHtmlEntities } from './htmlEntities.js';

const ALLOWED_TAGS = new Set(['strong', 'b', 'em', 'i', 'u', 'mark', 's', 'del', 'sup', 'sub']);
const TAG_CANONICAL = {
  b: 'strong',
  strong: 'strong',
  i: 'em',
  em: 'em',
  u: 'u',
  mark: 'mark',
  s: 's',
  del: 's',
  sup: 'sup',
  sub: 'sub',
};

export function hasRichQuestionFormatting(html = '') {
  if (typeof html !== 'string' || !html) return false;
  return /<(?:strong|b|em|i|u|mark|s|del|sup|sub|br)\b/i.test(html);
}

/**
 * Faz o parse de HTML inline já sanitizado para uma árvore segura de nós React,
 * ignorando qualquer tag desconhecida, atributo ou bloco script/style (zero XSS).
 */
export function parseRichQuestionHtml(html = '') {
  if (typeof html !== 'string' || !html.trim()) return [];

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const root = { type: 'root', children: [] };
  const stack = [{ tag: 'root', node: root }];
  const tokenRx = /(<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s[^<>]*)?\/?>|[^<]+|<)/g;
  let match;

  while ((match = tokenRx.exec(cleaned)) !== null) {
    const token = match[0];
    if (!token.startsWith('<') || !token.endsWith('>')) {
      const decoded = decodeHtmlEntities(token);
      if (decoded) {
        stack[stack.length - 1].node.children.push({ type: 'text', value: decoded });
      }
      continue;
    }

    const closeMatch = token.match(/^<\/([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>$/);
    if (closeMatch) {
      const rawTag = closeMatch[1].toLowerCase();
      const canonical = TAG_CANONICAL[rawTag];
      if (!canonical) continue;
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag === canonical) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const openMatch = token.match(/^<([a-zA-Z][a-zA-Z0-9:-]*)(\s[\s\S]*?)?\/?>$/);
    if (!openMatch) {
      const decoded = decodeHtmlEntities(token);
      if (decoded) {
        stack[stack.length - 1].node.children.push({ type: 'text', value: decoded });
      }
      continue;
    }
    const rawTag = openMatch[1].toLowerCase();

    if (rawTag === 'br') {
      stack[stack.length - 1].node.children.push({ type: 'br' });
      continue;
    }

    if (!ALLOWED_TAGS.has(rawTag)) continue;
    const canonical = TAG_CANONICAL[rawTag];
    const isSelfClosing = /\/\s*>$/.test(token);
    if (isSelfClosing) continue;

    const tagNode = { type: 'tag', tag: canonical, children: [] };
    stack[stack.length - 1].node.children.push(tagNode);
    stack.push({ tag: canonical, node: tagNode });
  }

  return root.children;
}
