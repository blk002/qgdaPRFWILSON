const NAMED_HTML_ENTITIES = {
  aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã', auml: 'ä', Auml: 'Ä',
  eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
  iacute: 'í', Iacute: 'Í', igrave: 'ì', Igrave: 'Ì', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
  oacute: 'ó', Oacute: 'Ó', ograve: 'ò', Ograve: 'Ò', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', ouml: 'ö', Ouml: 'Ö',
  uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
  ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ',
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
  ordm: 'º', ordf: 'ª', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', sect: '§', para: '¶',
  copy: '©', reg: '®', trade: '™', euro: '€', cent: '¢', pound: '£',
  deg: '°', sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾',
  times: '×', divide: '÷', plusmn: '±', minus: '−', micro: 'µ',
  rarr: '→', larr: '←', harr: '↔',
  Delta: 'Δ', delta: 'δ', alpha: 'α', beta: 'β', gamma: 'γ', theta: 'θ',
  lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', omega: 'ω', Omega: 'Ω',
  phi: 'φ', rho: 'ρ', tau: 'τ', epsilon: 'ε',
  le: '≤', ge: '≥', ne: '≠', asymp: '≈', infin: '∞', radic: '√',
};

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr', 'area', 'base', 'col', 'embed', 'param', 'source', 'track']);
const BLOCK_BREAK_CLOSE_TAGS = new Set(['p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);
const ALLOWED_FORMAT_TAGS = new Set(['strong', 'em', 'u', 'mark', 's', 'sup', 'sub']);

const CHROMATIC_COLOR_NAMES = new Set([
  'red', 'crimson', 'maroon', 'darkred', 'firebrick', 'indianred', 'coral', 'tomato', 'orangered',
  'orange', 'darkorange', 'gold', 'yellow', 'green', 'darkgreen', 'forestgreen', 'limegreen', 'lime',
  'teal', 'darkcyan', 'cyan', 'aqua', 'blue', 'darkblue', 'mediumblue', 'royalblue', 'navy', 'dodgerblue',
  'deepskyblue', 'indigo', 'purple', 'darkviolet', 'violet', 'magenta', 'fuchsia', 'deeppink', 'pink',
  'brown', 'sienna', 'chocolate',
]);

const NEUTRAL_BG_NAMES = new Set([
  'transparent', 'none', 'inherit', 'initial', 'unset', 'revert',
  'white', '#fff', '#ffffff', 'black', '#000', '#000000',
]);

export function decodeBasicHtmlEntities(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  if (!raw.includes('&')) return raw;
  let current = raw;
  const entityRx = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;
  for (let pass = 0; pass < 2; pass += 1) {
    if (!current.includes('&')) break;
    const next = current.replace(entityRx, (full) => {
      const inner = full.slice(1, -1);
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, inner)) {
        return NAMED_HTML_ENTITIES[inner];
      }
      if (inner.startsWith('#x') || inner.startsWith('#X')) {
        const cp = parseInt(inner.slice(2), 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (inner.startsWith('#')) {
        const cp = parseInt(inner.slice(1), 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      return full;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function escapeHtmlText(text = '') {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseRgbColor(rawColor = '') {
  const s = String(rawColor || '').replace(/!important/gi, '').trim().toLowerCase();
  if (!s) return null;

  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const h = hex3[1];
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
      a: 1,
    };
  }

  const hex6 = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (hex6) {
    const h = hex6[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: 1,
    };
  }

  const rgb = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*[,/]\s*([0-9.]+))?\s*\)$/i);
  if (rgb) {
    return {
      r: Math.min(255, Number(rgb[1])),
      g: Math.min(255, Number(rgb[2])),
      b: Math.min(255, Number(rgb[3])),
      a: rgb[4] !== undefined ? Number(rgb[4]) : 1,
    };
  }

  return null;
}

function isVisibleHighlightBackground(rawBg = '') {
  const s = String(rawBg || '').replace(/!important/gi, '').trim().toLowerCase();
  if (!s || NEUTRAL_BG_NAMES.has(s)) return false;
  const rgb = parseRgbColor(s);
  if (rgb) {
    if (rgb.a <= 0.05) return false;
    const isNearWhite = rgb.r >= 242 && rgb.g >= 242 && rgb.b >= 242;
    const isNearBlack = rgb.r <= 25 && rgb.g <= 25 && rgb.b <= 25;
    return !isNearWhite && !isNearBlack;
  }
  return CHROMATIC_COLOR_NAMES.has(s);
}

function isChromaticHighlightTextColor(rawColor = '') {
  const s = String(rawColor || '').replace(/!important/gi, '').trim().toLowerCase();
  if (!s) return false;
  const rgb = parseRgbColor(s);
  if (rgb) {
    if (rgb.a <= 0.1) return false;
    const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
    return spread >= 60;
  }
  return CHROMATIC_COLOR_NAMES.has(s);
}

function extractTagAttribute(attrsRaw = '', attrName) {
  if (!attrsRaw) return '';
  const rx = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrsRaw.match(rx);
  return m ? decodeBasicHtmlEntities(m[1] || m[2] || m[3] || '') : '';
}

function detectFormatsForOpenTag(tagName, attrsRaw) {
  const formats = [];
  const pushFmt = (fmt) => {
    if (fmt && !formats.includes(fmt)) formats.push(fmt);
  };

  if (tagName === 'b' || tagName === 'strong') pushFmt('strong');
  else if (tagName === 'i' || tagName === 'em' || tagName === 'cite') pushFmt('em');
  else if (tagName === 'u' || tagName === 'ins') pushFmt('u');
  else if (tagName === 'mark') pushFmt('mark');
  else if (tagName === 's' || tagName === 'strike' || tagName === 'del') pushFmt('s');
  else if (tagName === 'sup') pushFmt('sup');
  else if (tagName === 'sub') pushFmt('sub');

  const styleAttr = extractTagAttribute(attrsRaw, 'style');
  if (styleAttr) {
    if (/(?:^|;)\s*font-weight\s*:\s*(?:bold|bolder|[6-9]\d\d)\b/i.test(styleAttr)) {
      pushFmt('strong');
    }
    if (/(?:^|;)\s*font-style\s*:\s*(?:italic|oblique)\b/i.test(styleAttr)) {
      pushFmt('em');
    }
    if (/(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bunderline\b/i.test(styleAttr)) {
      pushFmt('u');
    }
    if (/(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bline-through\b/i.test(styleAttr)) {
      pushFmt('s');
    }
    if (/(?:^|;)\s*border-bottom\s*:\s*[1-9]\d*(?:\.\d+)?(?:px|pt|em|rem)\s+(?:solid|double|dashed|dotted)\b/i.test(styleAttr)) {
      pushFmt('u');
    }
    const bgMatch = styleAttr.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
    if (bgMatch && isVisibleHighlightBackground(bgMatch[1])) {
      pushFmt('mark');
    }
    if (!formats.includes('strong') && !formats.includes('u') && !formats.includes('mark')) {
      const colorMatch = styleAttr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
      if (colorMatch && isChromaticHighlightTextColor(colorMatch[1])) {
        pushFmt('strong');
      }
    }
  }

  if (tagName === 'font' && !formats.includes('strong') && !formats.includes('u') && !formats.includes('mark')) {
    const fontColor = extractTagAttribute(attrsRaw, 'color');
    if (fontColor && isChromaticHighlightTextColor(fontColor)) {
      pushFmt('strong');
    }
  }

  const classAttr = extractTagAttribute(attrsRaw, 'class');
  if (classAttr) {
    if (/\b(?:underline|ql-underline|text-underline)\b/i.test(classAttr)) pushFmt('u');
    if (/\b(?:font-bold|text-bold|fw-bold|ql-bold)\b/i.test(classAttr)) pushFmt('strong');
    if (/\b(?:italic|text-italic|fst-italic|ql-italic)\b/i.test(classAttr)) pushFmt('em');
    if (/\b(?:line-through|text-strike|ql-strike)\b/i.test(classAttr)) pushFmt('s');
  }

  return formats;
}

function truncateFormattedHtml(rawHtml = '', maxChars = 6000) {
  if (!rawHtml || maxChars <= 0) return rawHtml;
  const tagOrTextRx = /(<\/?[a-z]+>|[^<]+|<)/gi;
  const openStack = [];
  let visibleLen = 0;
  let out = '';
  let truncated = false;
  let m;

  while ((m = tagOrTextRx.exec(rawHtml)) !== null) {
    const tok = m[0];
    if (/^<\/?[a-z]+>$/i.test(tok)) {
      const closeMatch = tok.match(/^<\/([a-z]+)>$/i);
      if (closeMatch) {
        const name = closeMatch[1].toLowerCase();
        const idx = openStack.lastIndexOf(name);
        if (idx >= 0) {
          for (let i = openStack.length - 1; i >= idx; i -= 1) {
            out += `</${openStack[i]}>`;
          }
          openStack.length = idx;
        }
      } else {
        const openMatch = tok.match(/^<([a-z]+)>$/i);
        if (openMatch) {
          const name = openMatch[1].toLowerCase();
          if (ALLOWED_FORMAT_TAGS.has(name)) {
            openStack.push(name);
            out += `<${name}>`;
          }
        }
      }
      continue;
    }

    const decoded = decodeBasicHtmlEntities(tok);
    if (visibleLen + decoded.length <= maxChars - 1) {
      out += tok;
      visibleLen += decoded.length;
    } else {
      const remaining = Math.max(0, maxChars - 1 - visibleLen);
      const sliced = decoded.slice(0, remaining).trimEnd();
      if (sliced) out += escapeHtmlText(sliced);
      truncated = true;
      break;
    }
  }

  for (let i = openStack.length - 1; i >= 0; i -= 1) {
    out += `</${openStack[i]}>`;
  }
  if (truncated) {
    out = `${out.trimEnd()}…`;
  }
  return out;
}

/**
 * Extrai texto limpo + HTML inline seguro (apenas strong/em/u/mark/s/sup/sub/br)
 * a partir de HTML bruto do Projeto Caveira (incluindo lixo do MS Word e spans aninhados).
 */
export function extractFormattedCaveiraHtml(rawHtml = '', { maxChars = 6000 } = {}) {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return { text: '', html: '', hasFormatting: false };
  }

  const cleaned = rawHtml
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<xml[\s\S]*?<\/xml>/gi, ' ')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<img\b[^>]*>/gi, ' ');

  const tokens = [];
  const tagStack = [];
  const openCounts = Object.create(null);

  const pushBreak = () => {
    tokens.push({ type: 'break' });
  };

  const pushTextChunk = (rawChunk) => {
    const normalized = decodeBasicHtmlEntities(rawChunk)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]{2,}/g, ' ');
    if (!normalized) return;
    tokens.push({ type: 'text', value: normalized });
  };

  const openFormat = (fmt) => {
    const prev = openCounts[fmt] || 0;
    openCounts[fmt] = prev + 1;
    if (prev === 0) {
      tokens.push({ type: 'open', tag: fmt });
    }
  };

  const closeFormat = (fmt) => {
    const prev = openCounts[fmt] || 0;
    if (prev <= 0) return;
    openCounts[fmt] = prev - 1;
    if (prev === 1) {
      tokens.push({ type: 'close', tag: fmt });
    }
  };

  const tokenRx = /(<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s[^<>]*)?\/?>|[^<]+|<)/g;
  let match;
  while ((match = tokenRx.exec(cleaned)) !== null) {
    const part = match[0];
    if (!part.startsWith('<') || !part.endsWith('>')) {
      pushTextChunk(part);
      continue;
    }

    const closeMatch = part.match(/^<\/([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>$/);
    if (closeMatch) {
      const closeTag = closeMatch[1].toLowerCase();
      if (BLOCK_BREAK_CLOSE_TAGS.has(closeTag)) {
        pushBreak();
      } else if (closeTag === 'td' || closeTag === 'th') {
        pushTextChunk(' ');
      }
      for (let i = tagStack.length - 1; i >= 0; i -= 1) {
        if (tagStack[i].tagName === closeTag) {
          for (let j = tagStack.length - 1; j >= i; j -= 1) {
            const popped = tagStack.pop();
            for (let k = popped.formats.length - 1; k >= 0; k -= 1) {
              closeFormat(popped.formats[k]);
            }
          }
          break;
        }
      }
      continue;
    }

    const openMatch = part.match(/^<([a-zA-Z][a-zA-Z0-9:-]*)(\s[\s\S]*?)?\/?>$/);
    if (!openMatch) {
      pushTextChunk(part);
      continue;
    }
    const openTag = openMatch[1].toLowerCase();
    const attrsRaw = openMatch[2] || '';
    const isSelfClosing = /\/\s*>$/.test(part) || VOID_TAGS.has(openTag);

    if (openTag === 'br') {
      pushBreak();
      continue;
    }
    if (openTag === 'li') {
      pushTextChunk('• ');
    }
    if (isSelfClosing) continue;

    const formats = detectFormatsForOpenTag(openTag, attrsRaw);
    formats.forEach(openFormat);
    tagStack.push({ tagName: openTag, formats });
  }

  while (tagStack.length > 0) {
    const popped = tagStack.pop();
    for (let k = popped.formats.length - 1; k >= 0; k -= 1) {
      closeFormat(popped.formats[k]);
    }
  }

  // Monta texto puro exatamente compatível com a sanitização anterior
  let plain = '';
  let htmlBuf = '';
  for (const tok of tokens) {
    if (tok.type === 'break') {
      plain += '\n';
      htmlBuf += '\n';
    } else if (tok.type === 'text') {
      plain += tok.value;
      htmlBuf += escapeHtmlText(tok.value);
    } else if (tok.type === 'open') {
      htmlBuf += `<${tok.tag}>`;
    } else if (tok.type === 'close') {
      htmlBuf += `</${tok.tag}>`;
    }
  }

  let text = plain
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (maxChars > 0 && text.length > maxChars) {
    text = `${text.slice(0, Math.max(20, maxChars - 1)).trim()}…`;
  }

  // Limpa tags vazias iterativamente e normaliza quebras de linha em htmlBuf
  let cleanHtml = htmlBuf
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  for (let pass = 0; pass < 4; pass += 1) {
    const next = cleanHtml.replace(/<(strong|em|u|mark|s|sup|sub)>(\s*)<\/\1>/gi, '$2');
    if (next === cleanHtml) break;
    cleanHtml = next;
  }

  cleanHtml = cleanHtml.trim();

  if (maxChars > 0 && text.length >= maxChars) {
    cleanHtml = truncateFormattedHtml(cleanHtml, maxChars);
    for (let pass = 0; pass < 3; pass += 1) {
      const next = cleanHtml.replace(/<(strong|em|u|mark|s|sup|sub)>(\s*)<\/\1>/gi, '$2');
      if (next === cleanHtml) break;
      cleanHtml = next;
    }
  }

  cleanHtml = cleanHtml.replace(/\n/g, '<br>');
  const hasFormatting = /<(?:strong|em|u|mark|s|sup|sub)>/i.test(cleanHtml);

  return {
    text,
    html: hasFormatting ? cleanHtml : '',
    hasFormatting,
  };
}

/**
 * Remove prefixo "A) ", "(A) ", "A. " do primeiro trecho textual visível do HTML
 * sem quebrar o balanceamento de tags inline.
 */
export function stripLeadingLetterFromFormattedHtml(html = '', letter = '') {
  if (!html || typeof html !== 'string') return '';
  const safeLetter = letter && /^[A-E]$/i.test(String(letter).trim()) ? String(letter).trim() : '[A-E]';
  const prefixRx = new RegExp(`^\\s*\\(?\\s*${safeLetter}\\s*[\\).\\-–—:]\\s+`, 'i');

  let stripped = false;
  const parts = html.split(/(<[^>]+>)/g);
  const nextParts = parts.map((part) => {
    if (!part || part.startsWith('<') || stripped) return part;
    const decoded = decodeBasicHtmlEntities(part);
    if (!decoded.trim()) return part;
    stripped = true;
    const updated = decoded.replace(prefixRx, '');
    return updated === decoded ? part : escapeHtmlText(updated);
  });

  if (!stripped) return html;
  let result = nextParts.join('');
  for (let pass = 0; pass < 3; pass += 1) {
    const next = result.replace(/<(strong|em|u|mark|s|sup|sub)>(\s*)<\/\1>/gi, '$2');
    if (next === result) break;
    result = next;
  }
  result = result.trim();
  return /<(?:strong|em|u|mark|s|sup|sub)>/i.test(result) ? result : '';
}
