import { getSafeExternalUrl } from './safeUrl.js';

export const HTML_ENTITY_REGEX = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;

const NAMED_HTML_ENTITIES = {
  // Português / Latin-1 acentuados (minúsculas e maiúsculas)
  aacute: 'á', Aacute: 'Á',
  agrave: 'à', Agrave: 'À',
  acirc: 'â', Acirc: 'Â',
  atilde: 'ã', Atilde: 'Ã',
  auml: 'ä', Auml: 'Ä',
  eacute: 'é', Eacute: 'É',
  egrave: 'è', Egrave: 'È',
  ecirc: 'ê', Ecirc: 'Ê',
  euml: 'ë', Euml: 'Ë',
  iacute: 'í', Iacute: 'Í',
  igrave: 'ì', Igrave: 'Ì',
  icirc: 'î', Icirc: 'Î',
  iuml: 'ï', Iuml: 'Ï',
  oacute: 'ó', Oacute: 'Ó',
  ograve: 'ò', Ograve: 'Ò',
  ocirc: 'ô', Ocirc: 'Ô',
  otilde: 'õ', Otilde: 'Õ',
  ouml: 'ö', Ouml: 'Ö',
  uacute: 'ú', Uacute: 'Ú',
  ugrave: 'ù', Ugrave: 'Ù',
  ucirc: 'û', Ucirc: 'Û',
  uuml: 'ü', Uuml: 'Ü',
  ccedil: 'ç', Ccedil: 'Ç',
  ntilde: 'ñ', Ntilde: 'Ñ',

  // XML básico / pontuação / tipografia
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  ordm: 'º',
  ordf: 'ª',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  middot: '·',
  sect: '§',
  para: '¶',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  cent: '¢',
  pound: '£',

  // Símbolos matemáticos e de Física
  deg: '°',
  sup1: '¹',
  sup2: '²',
  sup3: '³',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  times: '×',
  divide: '÷',
  plusmn: '±',
  minus: '−',
  micro: 'µ',
  Delta: 'Δ',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  sigma: 'σ',
  omega: 'ω',
  Omega: 'Ω',
  le: '≤',
  ge: '≥',
  ne: '≠',
  asymp: '≈',
  infin: '∞',
  radic: '√',
  rarr: '→',
  larr: '←',
  harr: '↔',
};

let fallbackTextarea = null;

function decodeSingleNamedEntityViaDom(entityToken) {
  if (typeof document === 'undefined' || !entityToken || !/^&[a-zA-Z][a-zA-Z0-9]{1,31};$/.test(entityToken)) {
    return entityToken;
  }
  try {
    if (!fallbackTextarea) {
      fallbackTextarea = document.createElement('textarea');
    }
    fallbackTextarea.innerHTML = entityToken;
    const decoded = fallbackTextarea.value;
    fallbackTextarea.value = '';
    return decoded || entityToken;
  } catch {
    return entityToken;
  }
}

export function hasHtmlEntities(text) {
  if (typeof text !== 'string' || !text.includes('&')) return false;
  HTML_ENTITY_REGEX.lastIndex = 0;
  return HTML_ENTITY_REGEX.test(text);
}

export function decodeHtmlEntities(raw) {
  if (typeof raw !== 'string' || !raw) return raw || '';
  if (!raw.includes('&')) return raw;

  let current = raw;
  for (let pass = 0; pass < 2; pass += 1) {
    if (!current.includes('&')) break;
    const next = current.replace(HTML_ENTITY_REGEX, (full) => {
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
      return decodeSingleNamedEntityViaDom(full);
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

const SAFE_RASTER_DATA_IMAGE_RX = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

export function getSafeImageUrl(rawUrl, maxDataUrlLength = 1500000) {
  if (typeof rawUrl !== 'string') return '';
  const candidate = decodeHtmlEntities(rawUrl).trim();
  if (!candidate) return '';
  if (SAFE_RASTER_DATA_IMAGE_RX.test(candidate)) {
    return candidate.length <= maxDataUrlLength ? candidate.replace(/\s+/g, '') : '';
  }
  return getSafeExternalUrl(candidate, '');
}
