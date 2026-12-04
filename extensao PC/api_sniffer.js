(() => {
  // extensao-src/tree/dynamicTreeManager.js
  function extractTreeNodesFromApiJson(url = "", data = null) {
    if (!data || typeof data !== "object") return [];
    const lowerUrl = String(url || "").toLowerCase();
    if (lowerUrl && !/(subject|discipline|topic|subtopic|filter|tree|category)/i.test(lowerUrl)) {
      return [];
    }
    const root = data.data && typeof data.data === "object" ? data.data : data;
    const rows = [];
    const seenKeys = /* @__PURE__ */ new Set();
    const pushNode = (subjectId, subjectName, node, parentId, depth, pathPrefix) => {
      if (!node || typeof node !== "object") return;
      const nodeId = Number(node.id ?? node.subtopic_id ?? node.topic_id);
      const name = String(node.name ?? node.title ?? node.label ?? "").trim();
      if (!Number.isFinite(nodeId) || nodeId <= 0 || !name) return;
      const sId = Number(subjectId || node.subject_id || node.discipline_id || nodeId);
      const pId = Number(node.parent_id ?? node.parentId ?? parentId ?? sId);
      const path = [...pathPrefix, nodeId];
      const key = `${sId}:${nodeId}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        rows.push({
          subjectId: sId,
          subjectName: String(subjectName || "").trim(),
          nodeId,
          parentId: pId,
          depth,
          name,
          path
        });
      }
      const nested = node.children || node.subtopics || node.topics || node.items || [];
      if (Array.isArray(nested)) {
        nested.forEach((ch) => pushNode(sId, subjectName, ch, nodeId, depth + 1, path));
      }
    };
    const subjMatch = lowerUrl.match(/subject[_-]?id[s]?=(\d+)/i) || lowerUrl.match(/\/subjects\/(\d+)/i);
    const urlSubjectId = subjMatch ? Number(subjMatch[1]) : null;
    const list = Array.isArray(root) ? root : Array.isArray(root.subjects) ? root.subjects : Array.isArray(root.disciplines) ? root.disciplines : Array.isArray(root.subtopics) ? root.subtopics : Array.isArray(root.topics) ? root.topics : root.id && (root.subtopics || root.topics || root.children) ? [root] : [];
    list.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const hasChildrenTree = Array.isArray(item.subtopics || item.topics || item.children);
      const hasExplicitSubjectOwner = Boolean(urlSubjectId || item.subject_id || item.discipline_id);
      const looksLikeSubject = !hasExplicitSubjectOwner && (hasChildrenTree || /subject|discipline/i.test(lowerUrl));
      if (looksLikeSubject) {
        const sId = Number(item.id || item.subject_id);
        const sName = String(item.name || item.title || "").trim();
        const children = item.subtopics || item.topics || item.children || [];
        if (Number.isFinite(sId) && sId > 0 && Array.isArray(children)) {
          children.forEach((ch) => pushNode(sId, sName, ch, sId, 1, [sId]));
        }
      } else if (urlSubjectId || item.subject_id || item.discipline_id) {
        const sId = Number(item.subject_id || item.discipline_id || urlSubjectId);
        const sName = String(item.subject_name || item.subjectName || "").trim();
        if (Number.isFinite(sId) && sId > 0) {
          pushNode(sId, sName, item, item.parent_id || sId, 1, [sId]);
        }
      }
    });
    return rows;
  }

  // extensao-src/content/caveiraHtmlSanitizer.js
  var NAMED_HTML_ENTITIES = {
    aacute: "á",
    Aacute: "Á",
    agrave: "à",
    Agrave: "À",
    acirc: "â",
    Acirc: "Â",
    atilde: "ã",
    Atilde: "Ã",
    auml: "ä",
    Auml: "Ä",
    eacute: "é",
    Eacute: "É",
    egrave: "è",
    Egrave: "È",
    ecirc: "ê",
    Ecirc: "Ê",
    euml: "ë",
    Euml: "Ë",
    iacute: "í",
    Iacute: "Í",
    igrave: "ì",
    Igrave: "Ì",
    icirc: "î",
    Icirc: "Î",
    iuml: "ï",
    Iuml: "Ï",
    oacute: "ó",
    Oacute: "Ó",
    ograve: "ò",
    Ograve: "Ò",
    ocirc: "ô",
    Ocirc: "Ô",
    otilde: "õ",
    Otilde: "Õ",
    ouml: "ö",
    Ouml: "Ö",
    uacute: "ú",
    Uacute: "Ú",
    ugrave: "ù",
    Ugrave: "Ù",
    ucirc: "û",
    Ucirc: "Û",
    uuml: "ü",
    Uuml: "Ü",
    ccedil: "ç",
    Ccedil: "Ç",
    ntilde: "ñ",
    Ntilde: "Ñ",
    nbsp: " ",
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    "#39": "'",
    ordm: "º",
    ordf: "ª",
    ldquo: "“",
    rdquo: "”",
    lsquo: "‘",
    rsquo: "’",
    laquo: "«",
    raquo: "»",
    ndash: "–",
    mdash: "—",
    hellip: "…",
    bull: "•",
    middot: "·",
    sect: "§",
    para: "¶",
    copy: "©",
    reg: "®",
    trade: "™",
    euro: "€",
    cent: "¢",
    pound: "£",
    deg: "°",
    sup1: "¹",
    sup2: "²",
    sup3: "³",
    frac12: "½",
    frac14: "¼",
    frac34: "¾",
    times: "×",
    divide: "÷",
    plusmn: "±",
    minus: "−",
    micro: "µ",
    rarr: "→",
    larr: "←",
    harr: "↔",
    Delta: "Δ",
    delta: "δ",
    alpha: "α",
    beta: "β",
    gamma: "γ",
    theta: "θ",
    lambda: "λ",
    mu: "μ",
    pi: "π",
    sigma: "σ",
    omega: "ω",
    Omega: "Ω",
    phi: "φ",
    rho: "ρ",
    tau: "τ",
    epsilon: "ε",
    le: "≤",
    ge: "≥",
    ne: "≠",
    asymp: "≈",
    infin: "∞",
    radic: "√"
  };
  var VOID_TAGS = /* @__PURE__ */ new Set(["br", "hr", "img", "input", "meta", "link", "wbr", "area", "base", "col", "embed", "param", "source", "track"]);
  var BLOCK_BREAK_CLOSE_TAGS = /* @__PURE__ */ new Set(["p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"]);
  var ALLOWED_FORMAT_TAGS = /* @__PURE__ */ new Set(["strong", "em", "u", "mark", "s", "sup", "sub"]);
  var CHROMATIC_COLOR_NAMES = /* @__PURE__ */ new Set([
    "red",
    "crimson",
    "maroon",
    "darkred",
    "firebrick",
    "indianred",
    "coral",
    "tomato",
    "orangered",
    "orange",
    "darkorange",
    "gold",
    "yellow",
    "green",
    "darkgreen",
    "forestgreen",
    "limegreen",
    "lime",
    "teal",
    "darkcyan",
    "cyan",
    "aqua",
    "blue",
    "darkblue",
    "mediumblue",
    "royalblue",
    "navy",
    "dodgerblue",
    "deepskyblue",
    "indigo",
    "purple",
    "darkviolet",
    "violet",
    "magenta",
    "fuchsia",
    "deeppink",
    "pink",
    "brown",
    "sienna",
    "chocolate"
  ]);
  var NEUTRAL_BG_NAMES = /* @__PURE__ */ new Set([
    "transparent",
    "none",
    "inherit",
    "initial",
    "unset",
    "revert",
    "white",
    "#fff",
    "#ffffff",
    "black",
    "#000",
    "#000000"
  ]);
  function decodeBasicHtmlEntities(raw = "") {
    if (!raw || typeof raw !== "string") return "";
    if (!raw.includes("&")) return raw;
    let current = raw;
    const entityRx = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;
    for (let pass = 0; pass < 2; pass += 1) {
      if (!current.includes("&")) break;
      const next = current.replace(entityRx, (full) => {
        const inner = full.slice(1, -1);
        if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, inner)) {
          return NAMED_HTML_ENTITIES[inner];
        }
        if (inner.startsWith("#x") || inner.startsWith("#X")) {
          const cp = parseInt(inner.slice(2), 16);
          return Number.isFinite(cp) && cp > 0 && cp <= 1114111 ? String.fromCodePoint(cp) : full;
        }
        if (inner.startsWith("#")) {
          const cp = parseInt(inner.slice(1), 10);
          return Number.isFinite(cp) && cp > 0 && cp <= 1114111 ? String.fromCodePoint(cp) : full;
        }
        return full;
      });
      if (next === current) break;
      current = next;
    }
    return current;
  }
  function escapeHtmlText(text = "") {
    return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function parseRgbColor(rawColor = "") {
    const s = String(rawColor || "").replace(/!important/gi, "").trim().toLowerCase();
    if (!s) return null;
    const hex3 = s.match(/^#([0-9a-f]{3})$/i);
    if (hex3) {
      const h = hex3[1];
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: 1
      };
    }
    const hex6 = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
    if (hex6) {
      const h = hex6[1];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: 1
      };
    }
    const rgb = s.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*[,/]\s*([0-9.]+))?\s*\)$/i);
    if (rgb) {
      return {
        r: Math.min(255, Number(rgb[1])),
        g: Math.min(255, Number(rgb[2])),
        b: Math.min(255, Number(rgb[3])),
        a: rgb[4] !== void 0 ? Number(rgb[4]) : 1
      };
    }
    return null;
  }
  function isVisibleHighlightBackground(rawBg = "") {
    const s = String(rawBg || "").replace(/!important/gi, "").trim().toLowerCase();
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
  function isChromaticHighlightTextColor(rawColor = "") {
    const s = String(rawColor || "").replace(/!important/gi, "").trim().toLowerCase();
    if (!s) return false;
    const rgb = parseRgbColor(s);
    if (rgb) {
      if (rgb.a <= 0.1) return false;
      const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
      return spread >= 60;
    }
    return CHROMATIC_COLOR_NAMES.has(s);
  }
  function extractTagAttribute(attrsRaw = "", attrName) {
    if (!attrsRaw) return "";
    const rx = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
    const m = attrsRaw.match(rx);
    return m ? decodeBasicHtmlEntities(m[1] || m[2] || m[3] || "") : "";
  }
  function detectFormatsForOpenTag(tagName, attrsRaw) {
    const formats = [];
    const pushFmt = (fmt) => {
      if (fmt && !formats.includes(fmt)) formats.push(fmt);
    };
    if (tagName === "b" || tagName === "strong") pushFmt("strong");
    else if (tagName === "i" || tagName === "em" || tagName === "cite") pushFmt("em");
    else if (tagName === "u" || tagName === "ins") pushFmt("u");
    else if (tagName === "mark") pushFmt("mark");
    else if (tagName === "s" || tagName === "strike" || tagName === "del") pushFmt("s");
    else if (tagName === "sup") pushFmt("sup");
    else if (tagName === "sub") pushFmt("sub");
    const styleAttr = extractTagAttribute(attrsRaw, "style");
    if (styleAttr) {
      if (/(?:^|;)\s*font-weight\s*:\s*(?:bold|bolder|[6-9]\d\d)\b/i.test(styleAttr)) {
        pushFmt("strong");
      }
      if (/(?:^|;)\s*font-style\s*:\s*(?:italic|oblique)\b/i.test(styleAttr)) {
        pushFmt("em");
      }
      if (/(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bunderline\b/i.test(styleAttr)) {
        pushFmt("u");
      }
      if (/(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bline-through\b/i.test(styleAttr)) {
        pushFmt("s");
      }
      if (/(?:^|;)\s*border-bottom\s*:\s*[1-9]\d*(?:\.\d+)?(?:px|pt|em|rem)\s+(?:solid|double|dashed|dotted)\b/i.test(styleAttr)) {
        pushFmt("u");
      }
      const bgMatch = styleAttr.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
      if (bgMatch && isVisibleHighlightBackground(bgMatch[1])) {
        pushFmt("mark");
      }
      if (!formats.includes("strong") && !formats.includes("u") && !formats.includes("mark")) {
        const colorMatch = styleAttr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
        if (colorMatch && isChromaticHighlightTextColor(colorMatch[1])) {
          pushFmt("strong");
        }
      }
    }
    if (tagName === "font" && !formats.includes("strong") && !formats.includes("u") && !formats.includes("mark")) {
      const fontColor = extractTagAttribute(attrsRaw, "color");
      if (fontColor && isChromaticHighlightTextColor(fontColor)) {
        pushFmt("strong");
      }
    }
    const classAttr = extractTagAttribute(attrsRaw, "class");
    if (classAttr) {
      if (/\b(?:underline|ql-underline|text-underline)\b/i.test(classAttr)) pushFmt("u");
      if (/\b(?:font-bold|text-bold|fw-bold|ql-bold)\b/i.test(classAttr)) pushFmt("strong");
      if (/\b(?:italic|text-italic|fst-italic|ql-italic)\b/i.test(classAttr)) pushFmt("em");
      if (/\b(?:line-through|text-strike|ql-strike)\b/i.test(classAttr)) pushFmt("s");
    }
    return formats;
  }
  function truncateFormattedHtml(rawHtml = "", maxChars = 6e3) {
    if (!rawHtml || maxChars <= 0) return rawHtml;
    const tagOrTextRx = /(<\/?[a-z]+>|[^<]+|<)/gi;
    const openStack = [];
    let visibleLen = 0;
    let out = "";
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
  function extractFormattedCaveiraHtml(rawHtml = "", { maxChars = 6e3 } = {}) {
    if (!rawHtml || typeof rawHtml !== "string") {
      return { text: "", html: "", hasFormatting: false };
    }
    const cleaned = rawHtml.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<xml[\s\S]*?<\/xml>/gi, " ").replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<img\b[^>]*>/gi, " ");
    const tokens = [];
    const tagStack = [];
    const openCounts = /* @__PURE__ */ Object.create(null);
    const pushBreak = () => {
      tokens.push({ type: "break" });
    };
    const pushTextChunk = (rawChunk) => {
      const normalized = decodeBasicHtmlEntities(rawChunk).replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/[ \t]{2,}/g, " ");
      if (!normalized) return;
      tokens.push({ type: "text", value: normalized });
    };
    const openFormat = (fmt) => {
      const prev = openCounts[fmt] || 0;
      openCounts[fmt] = prev + 1;
      if (prev === 0) {
        tokens.push({ type: "open", tag: fmt });
      }
    };
    const closeFormat = (fmt) => {
      const prev = openCounts[fmt] || 0;
      if (prev <= 0) return;
      openCounts[fmt] = prev - 1;
      if (prev === 1) {
        tokens.push({ type: "close", tag: fmt });
      }
    };
    const tokenRx = /(<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s[^<>]*)?\/?>|[^<]+|<)/g;
    let match;
    while ((match = tokenRx.exec(cleaned)) !== null) {
      const part = match[0];
      if (!part.startsWith("<") || !part.endsWith(">")) {
        pushTextChunk(part);
        continue;
      }
      const closeMatch = part.match(/^<\/([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>$/);
      if (closeMatch) {
        const closeTag = closeMatch[1].toLowerCase();
        if (BLOCK_BREAK_CLOSE_TAGS.has(closeTag)) {
          pushBreak();
        } else if (closeTag === "td" || closeTag === "th") {
          pushTextChunk(" ");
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
      const attrsRaw = openMatch[2] || "";
      const isSelfClosing = /\/\s*>$/.test(part) || VOID_TAGS.has(openTag);
      if (openTag === "br") {
        pushBreak();
        continue;
      }
      if (openTag === "li") {
        pushTextChunk("• ");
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
    let plain = "";
    let htmlBuf = "";
    for (const tok of tokens) {
      if (tok.type === "break") {
        plain += "\n";
        htmlBuf += "\n";
      } else if (tok.type === "text") {
        plain += tok.value;
        htmlBuf += escapeHtmlText(tok.value);
      } else if (tok.type === "open") {
        htmlBuf += `<${tok.tag}>`;
      } else if (tok.type === "close") {
        htmlBuf += `</${tok.tag}>`;
      }
    }
    let text = plain.replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (maxChars > 0 && text.length > maxChars) {
      text = `${text.slice(0, Math.max(20, maxChars - 1)).trim()}…`;
    }
    let cleanHtml = htmlBuf.replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n");
    for (let pass = 0; pass < 4; pass += 1) {
      const next = cleanHtml.replace(/<(strong|em|u|mark|s|sup|sub)>(\s*)<\/\1>/gi, "$2");
      if (next === cleanHtml) break;
      cleanHtml = next;
    }
    cleanHtml = cleanHtml.trim();
    if (maxChars > 0 && text.length >= maxChars) {
      cleanHtml = truncateFormattedHtml(cleanHtml, maxChars);
      for (let pass = 0; pass < 3; pass += 1) {
        const next = cleanHtml.replace(/<(strong|em|u|mark|s|sup|sub)>(\s*)<\/\1>/gi, "$2");
        if (next === cleanHtml) break;
        cleanHtml = next;
      }
    }
    cleanHtml = cleanHtml.replace(/\n/g, "<br>");
    const hasFormatting = /<(?:strong|em|u|mark|s|sup|sub)>/i.test(cleanHtml);
    return {
      text,
      html: hasFormatting ? cleanHtml : "",
      hasFormatting
    };
  }

  // extensao-src/entries/api_sniffer.entry.js
  (function() {
    if (/^(?:loja|checkout|blog|pay|pagamentos?|www)\./i.test(window.location.hostname || "")) return;
    if (window.__qgCaveiraApiSnifferInstalled) return;
    window.__qgCaveiraApiSnifferInstalled = true;
    const replayBuffer = [];
    const MAX_BUFFER = 80;
    let cachedApiAuthHeader = "";
    let channelNonce = null;
    let allowNextNonceInit = true;
    let diagnosticMode = false;
    const SENSITIVE_KEY_RX = /(?:token|auth|cookie|password|passwd|secret|jwt|bearer|authorization|refresh_token|access_token|apikey|api_key|email|cpf|phone|video_url|embed_url|signed|signature)/i;
    const JWT_RX = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?/g;
    function safeUrlPath(rawUrl) {
      try {
        const u = new URL(String(rawUrl || ""), window.location.origin);
        return `${u.origin}${u.pathname}`;
      } catch (_) {
        return String(rawUrl || "").split("?")[0].slice(0, 140);
      }
    }
    function summarizeShape(val, depth = 0, keyHint = "") {
      if (keyHint && SENSITIVE_KEY_RX.test(keyHint)) return "[REDACTED]";
      if (depth > 4) return "[depth-limit]";
      if (val === null) return "null";
      if (val === void 0) return "undefined";
      const t = typeof val;
      if (t === "boolean" || t === "number") return `${t}:${val}`;
      if (t === "string") {
        const cleaned = val.replace(JWT_RX, "[REDACTED_JWT]");
        const preview = cleaned.slice(0, 36).replace(/\s+/g, " ");
        return `string(${val.length}): "${preview}${cleaned.length > 36 ? "..." : ""}"`;
      }
      if (Array.isArray(val)) {
        if (val.length === 0) return "array(0)";
        return [`array(${val.length})`, summarizeShape(val[0], depth + 1, keyHint)];
      }
      if (t === "object") {
        const keys = Object.keys(val).slice(0, 28);
        const out = {};
        for (const k of keys) {
          out[k] = summarizeShape(val[k], depth + 1, k);
        }
        if (Object.keys(val).length > 28) {
          out.__moreKeys = Object.keys(val).length - 28;
        }
        return out;
      }
      return t;
    }
    function readFallbackAuthHeader() {
      if (cachedApiAuthHeader) return cachedApiAuthHeader;
      try {
        const storages = [window.localStorage, window.sessionStorage];
        for (const st of storages) {
          if (!st) continue;
          for (let i = 0; i < st.length; i += 1) {
            const k = st.key(i);
            if (!k || !/(?:token|auth|jwt|access)/i.test(k)) continue;
            const raw = st.getItem(k) || "";
            const m = raw.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/);
            if (m) return `Bearer ${m[0]}`;
            const sanctum = raw.match(/\b(\d+\|[A-Za-z0-9]{15,})\b/);
            if (sanctum) return `Bearer ${sanctum[1]}`;
          }
        }
      } catch (_) {
      }
      return "";
    }
    function postVerifiedMessage(type, payload) {
      if (!channelNonce) return;
      try {
        window.postMessage(
          { source: "QG_CAVEIRA_API_SNIFFER", nonce: channelNonce, type, payload },
          window.location.origin
        );
      } catch (_) {
      }
    }
    function emit(type, payload) {
      try {
        if (type === "API_COURSE_CATALOG" && payload && Array.isArray(payload.modules)) {
          const idx = replayBuffer.findIndex(
            (item) => item.type === "API_COURSE_CATALOG" && item.payload?.courseId === payload.courseId && item.payload.modules?.map((m) => m.name).join("|") === payload.modules.map((m) => m.name).join("|")
          );
          if (idx >= 0) {
            replayBuffer[idx] = { type, payload };
          } else {
            replayBuffer.push({ type, payload });
          }
        } else if (type === "API_COURSES_LIST" && payload && Array.isArray(payload.courses)) {
          const idx = replayBuffer.findIndex((item) => item.type === "API_COURSES_LIST");
          if (idx >= 0) {
            const mergedById = /* @__PURE__ */ new Map();
            (replayBuffer[idx].payload?.courses || []).forEach((c) => {
              if (c?.id) mergedById.set(String(c.id), c);
            });
            payload.courses.forEach((c) => {
              if (c?.id) mergedById.set(String(c.id), c);
            });
            replayBuffer[idx] = { type, payload: { courses: Array.from(mergedById.values()) } };
          } else {
            replayBuffer.push({ type, payload });
          }
        } else {
          replayBuffer.push({ type, payload });
        }
        if (replayBuffer.length > MAX_BUFFER) {
          replayBuffer.splice(0, replayBuffer.length - MAX_BUFFER);
        }
        postVerifiedMessage(type, payload);
      } catch (_) {
      }
    }
    function emitDiagnosticShape(kind, url, extra = {}) {
      if (!diagnosticMode) return;
      postVerifiedMessage("API_DIAGNOSTIC_SHAPE", {
        at: (/* @__PURE__ */ new Date()).toISOString(),
        kind,
        url: safeUrlPath(url),
        ...extra
      });
    }
    window.addEventListener("qg-caveira-teardown", () => {
      allowNextNonceInit = true;
      channelNonce = null;
    });
    window.addEventListener("qg-caveira-sniffer-init", (ev) => {
      const detail = ev?.detail;
      if (!detail || typeof detail.nonce !== "string" || detail.nonce.length < 16) return;
      if (!allowNextNonceInit && channelNonce && detail.nonce !== channelNonce) return;
      const isFreshInit = allowNextNonceInit || !channelNonce;
      channelNonce = detail.nonce;
      allowNextNonceInit = false;
      if (typeof detail.diagnosticMode === "boolean") {
        diagnosticMode = detail.diagnosticMode;
      }
      if (isFreshInit) {
        replayBuffer.forEach((item) => postVerifiedMessage(item.type, item.payload));
        const initialAuth = readFallbackAuthHeader();
        if (initialAuth) {
          postVerifiedMessage("CAVEIRA_AUTH_SYNC", { authHeader: initialAuth });
        }
      }
    });
    window.addEventListener("message", (ev) => {
      if (ev.source !== window || ev.origin !== window.location.origin || ev.data?.source !== "QG_CAVEIRA_CONTENT" || !channelNonce || ev.data?.nonce !== channelNonce) {
        return;
      }
      if (ev.data.type === "REQUEST_SNIFFER_REPLAY") {
        replayBuffer.forEach((item) => postVerifiedMessage(item.type, item.payload));
        const curAuth = readFallbackAuthHeader();
        if (curAuth) postVerifiedMessage("CAVEIRA_AUTH_SYNC", { authHeader: curAuth });
        return;
      }
      if (ev.data.type === "REQUEST_CAVEIRA_AUTH") {
        postVerifiedMessage("CAVEIRA_AUTH_SYNC", {
          authHeader: readFallbackAuthHeader() || "",
          requestId: ev.data.payload?.requestId || null
        });
        return;
      }
      if (ev.data.type === "SET_DIAGNOSTIC_MODE") {
        diagnosticMode = Boolean(ev.data.payload?.enabled);
      }
    });
    const NAMED_HTML_ENTITIES2 = {
      aacute: "á",
      Aacute: "Á",
      agrave: "à",
      Agrave: "À",
      acirc: "â",
      Acirc: "Â",
      atilde: "ã",
      Atilde: "Ã",
      auml: "ä",
      Auml: "Ä",
      eacute: "é",
      Eacute: "É",
      egrave: "è",
      Egrave: "È",
      ecirc: "ê",
      Ecirc: "Ê",
      euml: "ë",
      Euml: "Ë",
      iacute: "í",
      Iacute: "Í",
      igrave: "ì",
      Igrave: "Ì",
      icirc: "î",
      Icirc: "Î",
      iuml: "ï",
      Iuml: "Ï",
      oacute: "ó",
      Oacute: "Ó",
      ograve: "ò",
      Ograve: "Ò",
      ocirc: "ô",
      Ocirc: "Ô",
      otilde: "õ",
      Otilde: "Õ",
      ouml: "ö",
      Ouml: "Ö",
      uacute: "ú",
      Uacute: "Ú",
      ugrave: "ù",
      Ugrave: "Ù",
      ucirc: "û",
      Ucirc: "Û",
      uuml: "ü",
      Uuml: "Ü",
      ccedil: "ç",
      Ccedil: "Ç",
      ntilde: "ñ",
      Ntilde: "Ñ",
      nbsp: " ",
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      "#39": "'",
      ordm: "º",
      ordf: "ª",
      ldquo: "“",
      rdquo: "”",
      lsquo: "‘",
      rsquo: "’",
      laquo: "«",
      raquo: "»",
      ndash: "–",
      mdash: "—",
      hellip: "…",
      bull: "•",
      middot: "·",
      sect: "§",
      para: "¶",
      copy: "©",
      reg: "®",
      trade: "™",
      euro: "€",
      cent: "¢",
      pound: "£",
      deg: "°",
      sup1: "¹",
      sup2: "²",
      sup3: "³",
      frac12: "½",
      frac14: "¼",
      frac34: "¾",
      times: "×",
      divide: "÷",
      plusmn: "±",
      minus: "−",
      micro: "µ",
      Delta: "Δ",
      alpha: "α",
      beta: "β",
      gamma: "γ",
      theta: "θ",
      lambda: "λ",
      mu: "μ",
      pi: "π",
      sigma: "σ",
      omega: "ω",
      Omega: "Ω",
      le: "≤",
      ge: "≥",
      ne: "≠",
      asymp: "≈",
      infin: "∞",
      radic: "√",
      rarr: "→",
      larr: "←",
      harr: "↔"
    };
    let fallbackDecodeTextarea = null;
    function decodeHtmlEntities(raw) {
      if (!raw || typeof raw !== "string") return "";
      if (!raw.includes("&")) return raw;
      let current = raw;
      const entityRx = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;
      for (let pass = 0; pass < 2; pass += 1) {
        if (!current.includes("&")) break;
        const next = current.replace(entityRx, (full) => {
          const inner = full.slice(1, -1);
          if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES2, inner)) {
            return NAMED_HTML_ENTITIES2[inner];
          }
          if (inner.startsWith("#x") || inner.startsWith("#X")) {
            const cp = parseInt(inner.slice(2), 16);
            return Number.isFinite(cp) && cp > 0 && cp <= 1114111 ? String.fromCodePoint(cp) : full;
          }
          if (inner.startsWith("#")) {
            const cp = parseInt(inner.slice(1), 10);
            return Number.isFinite(cp) && cp > 0 && cp <= 1114111 ? String.fromCodePoint(cp) : full;
          }
          if (typeof document !== "undefined" && /^[a-zA-Z][a-zA-Z0-9]{1,31}$/.test(inner)) {
            try {
              if (!fallbackDecodeTextarea) fallbackDecodeTextarea = document.createElement("textarea");
              fallbackDecodeTextarea.innerHTML = full;
              const val = fallbackDecodeTextarea.value;
              fallbackDecodeTextarea.value = "";
              return val || full;
            } catch (_) {
            }
          }
          return full;
        });
        if (next === current) break;
        current = next;
      }
      return current;
    }
    function stripHtml(raw) {
      if (!raw || typeof raw !== "string") return "";
      const withBreaks = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|li|tr)>/gi, "\n").replace(/<[^>]+>/g, " ");
      return decodeHtmlEntities(withBreaks).replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    const SAFE_RASTER_DATA_IMAGE_RX = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
    function normalizeSafeImageUrl(rawUrl) {
      if (typeof rawUrl !== "string") return "";
      const trimmed = decodeHtmlEntities(rawUrl).trim();
      if (!trimmed || /^javascript:/i.test(trimmed)) return "";
      if (SAFE_RASTER_DATA_IMAGE_RX.test(trimmed)) {
        return trimmed.length <= 15e5 ? trimmed.replace(/\s+/g, "") : "";
      }
      if (/^data:/i.test(trimmed)) return "";
      try {
        const origin = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "https://app.projetocaveira.com.br";
        const parsed = new URL(trimmed, origin);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          return parsed.href;
        }
        return "";
      } catch (_) {
        return "";
      }
    }
    function extractRawHtml(val, depth = 0) {
      if (!val || depth > 4) return "";
      if (typeof val === "string") return val;
      if (Array.isArray(val)) {
        return val.map((v) => extractRawHtml(v, depth + 1)).filter(Boolean).join("\n");
      }
      if (typeof val === "object") {
        const parts = [
          val.title,
          val.content || val.text || val.html || val.body || val.description
        ].map((v) => extractRawHtml(v, depth + 1)).filter(Boolean);
        return parts.join("\n");
      }
      return "";
    }
    function extractImageUrlsFromHtml(rawHtml, max = 8) {
      if (!rawHtml || typeof rawHtml !== "string") return [];
      const htmlSource = !/<img\b/i.test(rawHtml) && /&lt;img\b/i.test(rawHtml) ? decodeHtmlEntities(rawHtml) : rawHtml;
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      const imgTagRx = /<img\b[^>]*>/gi;
      let m;
      while ((m = imgTagRx.exec(htmlSource)) !== null) {
        const tag = m[0];
        const srcMatch = tag.match(/\b(?:data-src|src)\s*=\s*"([^"]+)"/i) || tag.match(/\b(?:data-src|src)\s*=\s*'([^']+)'/i) || tag.match(/\b(?:data-src|src)\s*=\s*([^\s>]+)/i);
        if (!srcMatch) continue;
        const safe = normalizeSafeImageUrl(srcMatch[1]);
        if (safe && !seen.has(safe)) {
          seen.add(safe);
          out.push(safe);
          if (out.length >= max) break;
        }
      }
      return out;
    }
    function extractImageUrlsFromValue(val, max = 8, depth = 0) {
      if (!val || depth > 4) return [];
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      const pushUrl = (u) => {
        const safe = normalizeSafeImageUrl(u);
        if (safe && !seen.has(safe) && out.length < max) {
          seen.add(safe);
          out.push(safe);
        }
      };
      if (typeof val === "string") {
        extractImageUrlsFromHtml(val, max).forEach(pushUrl);
        if (/^(?:https?:\/\/|\/)/i.test(val.trim()) && !/\s/.test(val.trim())) {
          pushUrl(val.trim());
        }
        return out;
      }
      if (Array.isArray(val)) {
        for (const entry of val) {
          extractImageUrlsFromValue(entry, max, depth + 1).forEach(pushUrl);
          if (out.length >= max) break;
        }
        return out;
      }
      if (typeof val === "object") {
        ["image", "image_url", "imageUrl", "url", "src", "path"].forEach((k) => {
          if (typeof val[k] === "string") pushUrl(val[k]);
        });
        ["images", "attachments", "media", "content", "text", "html", "body"].forEach((k) => {
          if (val[k]) extractImageUrlsFromValue(val[k], max, depth + 1).forEach(pushUrl);
        });
      }
      return out;
    }
    function normalizeQuestionNode(item) {
      if (!item || typeof item !== "object") return null;
      const numericId = Number(item.id);
      const apiId = Number.isFinite(numericId) && numericId > 0 ? numericId : null;
      const rawExplicitCode = String(item.code || item.question_code || "").trim();
      const explicitCode = rawExplicitCode ? rawExplicitCode.toUpperCase().startsWith("Q") ? rawExplicitCode.toUpperCase() : `Q${rawExplicitCode}` : null;
      const rawContentVal = item.content || item.enunciado || item.statement || item.question || "";
      const rawContentHtml = extractRawHtml(rawContentVal);
      const contentFmt = extractFormattedCaveiraHtml(rawContentHtml, { maxChars: 6e3 });
      const contentText = (contentFmt.text || stripHtml(rawContentHtml)).slice(0, 3500);
      const contentHtml = contentFmt.html || "";
      const rawSupportSources = [
        item.supporting_content,
        item.supportingContent,
        item.supporting_text,
        item.supportingText,
        item.support_content,
        item.supportContent,
        item.support_text,
        item.supportText,
        item.associated_text,
        item.associatedText,
        item.text_associated,
        item.textAssociated,
        item.texto_apoio,
        item.textoApoio,
        item.texto_associado,
        item.textoAssociado,
        item.context,
        item.preamble,
        item.question_text_support
      ].filter(Boolean);
      const rawSupportHtml = rawSupportSources.map((s) => extractRawHtml(s)).filter(Boolean).join("\n\n");
      const supportFmt = extractFormattedCaveiraHtml(rawSupportHtml, { maxChars: 12e3 });
      let supportingText = (supportFmt.text || stripHtml(rawSupportHtml)).slice(0, 5e3);
      let supportingHtml = supportFmt.html || "";
      if (supportingText && supportingText === contentText) {
        supportingText = "";
        supportingHtml = "";
      }
      const dedupeUrls = (arr, max = 8) => {
        const out = [];
        const seen = /* @__PURE__ */ new Set();
        for (const u of arr) {
          if (u && !seen.has(u)) {
            seen.add(u);
            out.push(u);
            if (out.length >= max) break;
          }
        }
        return out;
      };
      const supportingImages = dedupeUrls([
        ...extractImageUrlsFromHtml(rawSupportHtml, 8),
        ...rawSupportSources.flatMap((s) => extractImageUrlsFromValue(s, 8))
      ], 8);
      const supportingImgSet = new Set(supportingImages);
      const contentImages = dedupeUrls([
        ...extractImageUrlsFromHtml(rawContentHtml, 8),
        ...extractImageUrlsFromValue(item.images || item.attachments || item.media, 8)
      ], 8).filter((u) => !supportingImgSet.has(u));
      const subjectStr = String(
        item.subject?.name || item.subject?.title || (typeof item.subject === "string" ? item.subject : "") || item.discipline?.name || (typeof item.discipline === "string" ? item.discipline : "") || ""
      ).trim();
      const subtopicStr = String(
        item.subtopic?.name || item.subtopic?.title || (typeof item.subtopic === "string" ? item.subtopic : "") || item.topic?.name || (typeof item.topic === "string" ? item.topic : "") || ""
      ).trim();
      const subtopicPathStr = String(item.subtopic_path || item.subtopicPath || "").trim();
      if (!apiId && !explicitCode && !contentText && !subtopicPathStr) {
        return null;
      }
      const teacherRaw = item.teacher_comment || item.teacherComment || item.comentario_professor || item.comment_teacher || item.gabarito_comentado || "";
      const charlieRaw = item.charlie_comment || item.charlie || item.ai_explanation || "";
      const rawTeacherHtml = typeof teacherRaw === "string" ? teacherRaw : teacherRaw?.text || teacherRaw?.content || "";
      const rawCharlieHtml = typeof charlieRaw === "string" ? charlieRaw : charlieRaw?.text || charlieRaw?.content || "";
      const teacherFmt = extractFormattedCaveiraHtml(rawTeacherHtml, { maxChars: 12e3 });
      const charlieFmt = !teacherFmt.text ? extractFormattedCaveiraHtml(rawCharlieHtml, { maxChars: 12e3 }) : null;
      const commentText = teacherFmt.text || stripHtml(rawTeacherHtml) || (charlieFmt?.text || stripHtml(rawCharlieHtml));
      const commentHtml = (teacherFmt.text ? teacherFmt.html : charlieFmt?.html) || "";
      const commentImages = dedupeUrls(
        extractImageUrlsFromHtml(teacherFmt.text || rawTeacherHtml ? rawTeacherHtml : rawCharlieHtml, 8),
        8
      );
      const commentSource = teacherRaw ? "professor" : charlieRaw ? "charlie" : "";
      const stats = item.statistics || item.stats || item.estatisticas || {};
      let corrPct = Number(stats.correct_percentage ?? stats.hits_percentage ?? item.correct_percentage ?? item.hits_percentage);
      if (!Number.isFinite(corrPct)) {
        const tot = Number(stats.total ?? stats.answered ?? item.total_answers);
        const hits = Number(stats.hits ?? stats.correct ?? item.correct_answers);
        if (Number.isFinite(tot) && tot > 0 && Number.isFinite(hits) && hits >= 0) {
          corrPct = Math.round(hits / tot * 100);
        }
      }
      const hasPct = Number.isFinite(corrPct) && corrPct >= 0 && corrPct <= 100;
      const noteRaw = item.user_note || item.userNote || item.note || item.anotacao || "";
      const banca = String(
        item.examining_board?.name || (typeof item.examining_board === "string" ? item.examining_board : "") || item.board?.name || item.banca?.name || item.banca || ""
      ).trim();
      const ano = item.year !== void 0 && item.year !== null ? String(item.year).trim() : String(item.ano || "").trim();
      const alternatives = Array.isArray(item.alternatives) ? item.alternatives.map((alt) => {
        const rawAltHtml = alt?.content || alt?.text || "";
        const altFmt = extractFormattedCaveiraHtml(rawAltHtml, { maxChars: 1200 });
        return {
          answer: alt?.answer ?? alt?.letter ?? "",
          letter: String(alt?.letter ?? alt?.answer ?? "").trim(),
          text: (altFmt.text || stripHtml(rawAltHtml)).slice(0, 800),
          ...altFmt.html ? { html: altFmt.html } : {},
          ...alt?.is_correct !== void 0 ? { isCorrect: Boolean(alt.is_correct) } : {}
        };
      }).filter((a) => a.letter || a.text) : [];
      const lastStatus = item.last_answer_status !== void 0 ? item.last_answer_status : item.lastAnswerStatus ?? null;
      if (diagnosticMode && lastStatus !== null && lastStatus !== void 0 && typeof lastStatus !== "boolean" && !/^(?:correct|wrong|incorrect|hit|error|acerto|erro|acertou|errou|0|1|true|false)$/i.test(String(lastStatus))) {
        emitDiagnosticShape("unknown_answer_status", window.location.pathname, {
          apiId,
          rawType: typeof lastStatus,
          preview: String(lastStatus).slice(0, 60)
        });
      }
      const hasQuestionSignal = Boolean(
        explicitCode || contentText || subtopicPathStr || alternatives.length > 0 || commentText || commentImages.length > 0 || banca || hasPct || item.last_answer_status !== void 0 || item.question_code
      );
      if (!hasQuestionSignal) {
        return null;
      }
      return {
        ...apiId ? { apiId } : {},
        ...explicitCode ? { code: explicitCode, id: explicitCode } : {},
        ...contentText ? { content: contentText } : {},
        ...contentHtml ? { contentHtml } : {},
        ...supportingText ? { supportingContent: supportingText } : {},
        ...supportingHtml ? { supportingHtml } : {},
        ...supportingImages.length > 0 ? { supportingImages } : {},
        ...contentImages.length > 0 ? { contentImages } : {},
        ...subjectStr ? { subject: subjectStr } : {},
        ...subtopicStr ? { subtopic: subtopicStr } : {},
        ...subtopicPathStr ? { subtopicPath: subtopicPathStr } : {},
        ...item.difficulty !== void 0 && item.difficulty !== null ? { difficulty: String(item.difficulty).trim() } : {},
        ...item.difficulty_ids !== void 0 ? { difficultyIds: item.difficulty_ids } : {},
        ...item.situation !== void 0 ? { situation: item.situation } : {},
        ...item.outdated !== void 0 ? { outdated: Boolean(item.outdated) } : {},
        ...item.has_comment !== void 0 ? { hasComment: Boolean(item.has_comment) } : {},
        ...item.video_url || item.has_video ? { hasVideo: true } : {},
        ...alternatives.length > 0 ? { alternatives } : {},
        ...item.user_answer !== void 0 && item.user_answer !== null ? { userAnswer: item.user_answer } : {},
        ...item.user_assurance !== void 0 && item.user_assurance !== null ? { userAssurance: String(item.user_assurance).trim() } : {},
        ...lastStatus !== void 0 && lastStatus !== null ? { lastAnswerStatus: lastStatus } : {},
        ...commentText ? { teacherComment: commentText, commentSource } : {},
        ...commentHtml ? { teacherCommentHtml: commentHtml } : {},
        ...commentImages.length > 0 ? { teacherCommentImages: commentImages } : {},
        ...hasPct ? { communityCorrectPct: Math.round(corrPct), communityErrorPct: Math.max(0, 100 - Math.round(corrPct)) } : {},
        ...noteRaw ? { userNote: stripHtml(String(noteRaw)).slice(0, 1e3) } : {},
        ...banca ? { banca } : {},
        ...ano ? { ano } : {}
      };
    }
    function normalizeDurationMin(val) {
      if (!val) return 0;
      if (typeof val === "number") {
        return val > 300 ? Math.max(1, Math.round(val / 60)) : Math.max(1, Math.round(val));
      }
      const str = String(val).trim();
      const m = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
      if (m) {
        if (m[3] !== void 0) return Math.round(Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60);
        return Math.max(1, Math.round(Number(m[1]) + Number(m[2]) / 60));
      }
      return Math.max(0, Math.round(Number(str) || 0));
    }
    function inspectApiPayload(url, data) {
      if (!data || typeof data !== "object") return;
      const root = data.data && typeof data.data === "object" ? data.data : data;
      const treeRows = extractTreeNodesFromApiJson(url, data);
      if (treeRows.length > 0) {
        emit("API_SUBJECT_TREE_DATA", { nodes: treeRows });
      }
      const urlStr = String(url || "");
      const isSimuladoOrTeamUrl = /(?:practice-exam|simulado|enjoyment|ranking|\/teams\/\d+)/i.test(urlStr);
      if (!isSimuladoOrTeamUrl && !/\/courses\/\d+/i.test(urlStr) && /\/courses(?:\?|$|\/(?:me|my|student|list|catalog|categories|favorites|all)\b)/i.test(urlStr)) {
        const coursesById = /* @__PURE__ */ new Map();
        const seenObjs = /* @__PURE__ */ new Set();
        const walkCourses = (node, depth = 0) => {
          if (!node || typeof node !== "object" || depth > 5 || seenObjs.has(node)) return;
          seenObjs.add(node);
          if (Array.isArray(node)) {
            node.forEach((item) => walkCourses(item, depth + 1));
            return;
          }
          const isVideoObj = node.course_video_id !== void 0 || node.video_id !== void 0 || node.duration_seconds !== void 0 || node.embed_url !== void 0;
          const cId = node.id ?? node.course_id;
          const cTitle = String(node.name || node.title || "").trim();
          if (!isVideoObj && cId !== void 0 && cId !== null && cId !== "" && cTitle && !Array.isArray(node.courses) && !Array.isArray(node.items)) {
            coursesById.set(String(cId), { id: String(cId), name: cTitle });
          }
          for (const key of ["courses", "items", "favorites", "categories", "data", "results"]) {
            if (node[key] && typeof node[key] === "object") {
              walkCourses(node[key], depth + 1);
            }
          }
        };
        walkCourses(root, 0);
        if (coursesById.size > 0) {
          emit("API_COURSES_LIST", { courses: Array.from(coursesById.values()) });
        }
      }
      const courseIdMatch = urlStr.match(/\/courses\/(\d+)/i) || window.location.pathname.match(/\/courses\/(\d+)/i);
      const modIdMatch = urlStr.match(/\/modules\/(\d+)/i) || window.location.pathname.match(/\/modules\/(\d+)/i);
      const modIdFromUrl = modIdMatch?.[1] || "";
      const multiModulesCandidate = isSimuladoOrTeamUrl ? null : root.modules || root.course_modules || root.course?.modules || root.disciplines || root.subjects || root.sections || (Array.isArray(root) && root[0] && (root[0].videos || root[0].course_videos || root[0].lessons || root[0].contents || root[0].items || root[0].topics || root[0].submodules || root[0].course_module_videos || /\/courses\/\d+\/modules/i.test(urlStr) && root[0].id && (root[0].name || root[0].title)) ? root : null);
      const singleVideoList = isSimuladoOrTeamUrl ? null : root.videos || root.course_videos || (root.course_video && typeof root.course_video === "object" ? [root.course_video] : null) || root.lessons || root.contents || root.course_module_videos || (Array.isArray(root) && root[0] && (root[0].course_video_id !== void 0 || root[0].video_id !== void 0 || root[0].vimeo_id !== void 0 || root[0].bunny_id !== void 0 || root[0].embed_url !== void 0 || root[0].duration_seconds !== void 0) ? root : null);
      const modulesArr = Array.isArray(multiModulesCandidate) && multiModulesCandidate.length > 0 ? multiModulesCandidate : !isSimuladoOrTeamUrl && !Array.isArray(root) && root.playlist && Array.isArray(root.playlist.submodules) && root.playlist.submodules.length > 0 ? [{
        id: root.playlist.id || modIdFromUrl || "0",
        name: root.playlist.name || root.playlist.title || document.querySelector("h1, h2, .text-h6")?.textContent?.trim() || "Módulo Atual",
        submodules: root.playlist.submodules
      }] : !isSimuladoOrTeamUrl && !Array.isArray(root) && Array.isArray(root.submodules) && root.submodules.length > 0 ? [{
        id: root.id || modIdFromUrl || "0",
        name: root.name || root.title || document.querySelector("h1, h2, .text-h6")?.textContent?.trim() || "Módulo Atual",
        submodules: root.submodules
      }] : Array.isArray(singleVideoList) && singleVideoList.length > 0 ? [{
        id: !Array.isArray(root) && root.id ? root.id : modIdFromUrl || "0",
        name: (!Array.isArray(root) ? root.name || root.title || root.module?.name || root.module?.title : "") || document.querySelector("h1, h2, .text-h6")?.textContent?.trim() || "Módulo Atual",
        videos: singleVideoList
      }] : null;
      if (modulesArr && modulesArr.length > 0) {
        const courseId = String(
          (!Array.isArray(root) ? root.course_id || root.course?.id || (Array.isArray(root.modules) || Array.isArray(root.course_modules) ? root.id : "") : "") || courseIdMatch?.[1] || ""
        );
        const isSingleModulePayload = Boolean(!Array.isArray(multiModulesCandidate) && !root?.playlist || Array.isArray(root));
        const courseName = isSingleModulePayload ? String((!Array.isArray(root) ? root.course?.name || root.course?.title : "") || "").trim() : String((!Array.isArray(root) ? root.course?.name || root.course?.title || root.name || root.title : "") || "").trim();
        const currentUrlVideoId = (() => {
          try {
            return new URLSearchParams(window.location.search || "").get("course_video_id") || "";
          } catch (_) {
            return "";
          }
        })();
        const parsedModules = modulesArr.map((mod) => {
          const modName = String(mod?.name || mod?.title || "").trim();
          if (!modName) return null;
          const modId = mod?.id ? String(mod.id) : modIdFromUrl;
          const moduleUrl = courseId && modId && modId !== "0" ? `${window.location.origin}/courses/${courseId}/modules/${modId}/playground` : courseId ? `${window.location.origin}/courses/${courseId}` : "";
          const rawItems = [
            ...mod.videos || mod.course_videos || mod.lessons || mod.contents || mod.items || mod.course_module_videos || [],
            ...(mod.topics || mod.submodules || []).flatMap((tp) => tp?.videos || tp?.course_videos || tp?.lessons || tp?.contents || [])
          ].filter((v) => v && typeof v === "object");
          const idMatchesCurrentUrl = Boolean(
            currentUrlVideoId && rawItems.some((v) => String(v.id || "") === currentUrlVideoId && String(v.video_id || "") !== currentUrlVideoId)
          );
          const formatSec = (s) => {
            const n = Math.max(0, Math.round(Number(s) || 0));
            const h = Math.floor(n / 3600);
            const m = Math.floor(n % 3600 / 60);
            const sec = n % 60;
            return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
          };
          const extractVideoIndexTextFromApiNode = (v) => {
            if (!v || typeof v !== "object") return "";
            for (const arrKey of ["chapters", "timestamps", "indexes", "video_indexes", "topics", "markers"]) {
              const arr = v[arrKey];
              if (Array.isArray(arr) && arr.length >= 2) {
                const lines = arr.map((it) => {
                  if (!it || typeof it !== "object") return "";
                  const lbl = String(it.title || it.label || it.name || it.description || "").trim();
                  if (!lbl) return "";
                  const rawT = it.time ?? it.timestamp ?? it.start ?? it.seconds ?? it.mmss;
                  if (typeof rawT === "number" && Number.isFinite(rawT)) return `[${formatSec(rawT)}] ${lbl}`;
                  if (typeof rawT === "string" && /\d{1,2}:\d{2}/.test(rawT)) return `[${rawT.trim()}] ${lbl}`;
                  return "";
                }).filter(Boolean);
                if (lines.length >= 2) return lines.join("\n").slice(0, 6e3);
              }
            }
            for (const txtKey of ["description", "index", "video_index", "summary", "content"]) {
              const rawTxt = typeof v[txtKey] === "string" ? v[txtKey].trim() : "";
              if (!rawTxt) continue;
              const tsMatches = rawTxt.match(/(?:^|\n)\s*[[(]?\d{1,2}:\d{2}(?::\d{2})?[\])]?\s*[-–—:|]?\s*[^\n]+/gm);
              if (tsMatches && tsMatches.length >= 2) return rawTxt.slice(0, 6e3);
            }
            return "";
          };
          const isModuleVideosEndpoint = /\/courses\/\d+\/modules\/\d+\/(?:videos|playlist)\b/i.test(urlStr);
          const rawLessons = [];
          const seenVids = /* @__PURE__ */ new Set();
          const pushLesson = (v) => {
            if (!v || typeof v !== "object") return;
            const hasCourseVideoShape = Boolean(
              v.id && !v.video_id && (isModuleVideosEndpoint || v.course_id && (v.module_id || v.submodule_id))
            );
            const verifiedVid = v.course_video_id ? String(v.course_video_id) : (idMatchesCurrentUrl || hasCourseVideoShape) && v.id ? String(v.id) : "";
            const title = String(v.title || v.name || v.label || "").trim();
            if (!title) return;
            const dedup = verifiedVid ? `id:${verifiedVid}` : `t:${title.toLowerCase()}`;
            if (seenVids.has(dedup)) return;
            seenVids.add(dedup);
            const videoModId = String(v.module_id || modId || "0");
            const hasVerifiedUrl = Boolean(courseId && verifiedVid && videoModId && videoModId !== "0");
            const urlPath = hasVerifiedUrl ? `${window.location.origin}/courses/${courseId}/modules/${videoModId}/playground?course_video_id=${verifiedVid}` : moduleUrl;
            const extractedIndexText = extractVideoIndexTextFromApiNode(v);
            rawLessons.push({
              id: verifiedVid || null,
              verifiedVideoUrl: hasVerifiedUrl,
              title,
              durationMin: normalizeDurationMin(v.duration || v.duration_seconds || v.duration_minutes || v.time || v.length),
              completed: Boolean(v.completed || v.is_completed || v.watched || v.concluded || v.finished),
              url: urlPath,
              ...extractedIndexText ? { rawIndexText: extractedIndexText } : {}
            });
          };
          rawItems.forEach(pushLesson);
          if (rawLessons.length === 0 && !/\/courses\/\d+/i.test(urlStr)) return null;
          return { id: modId || null, name: modName, moduleUrl, lessons: rawLessons };
        }).filter(Boolean);
        if (parsedModules.length > 0) {
          emit("API_COURSE_CATALOG", { courseId, courseName, modules: parsedModules });
          return;
        }
      }
      const normalizeExtractedDate = (val, keyHint = "") => {
        if (typeof val === "number" && Number.isFinite(val) && /(?:date|at|time|data|liber|realiz|finish|complet)/i.test(keyHint)) {
          const ms = val > 1e12 ? val : val > 1e9 ? val * 1e3 : 0;
          if (ms > 0) {
            const d = new Date(ms);
            const yr = d.getUTCFullYear();
            if (yr >= 2018 && yr <= 2035) return d.toISOString().slice(0, 10);
          }
          return null;
        }
        if (typeof val !== "string") return null;
        const iso = val.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
        if (iso) {
          const yr = Number(iso[1]);
          if (yr >= 2018 && yr <= 2035) return `${iso[1]}-${iso[2]}-${iso[3]}`;
        }
        const br = val.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
        if (br) {
          const yr = Number(br[3]);
          if (yr >= 2018 && yr <= 2035) return `${br[3]}-${br[2]}-${br[1]}`;
        }
        return null;
      };
      const extractSimuladoDatesDeep = (obj, urlContext = "") => {
        let attemptDate = null;
        let attemptField = null;
        let releaseDate = null;
        let releaseField = null;
        let anyDate = null;
        let anyField = null;
        const visited = /* @__PURE__ */ new Set();
        const isAttemptEndpoint = /\/(?:enjoyment|revision|result|attempt)/i.test(String(urlContext || ""));
        const walk = (node, depth = 0, parentContext = "") => {
          if (!node || typeof node !== "object" || depth > 6 || visited.has(node)) return;
          visited.add(node);
          if (Array.isArray(node)) {
            if (node.length > 0 && typeof node[0] === "object" && node[0] && (node[0].position !== void 0 || node[0].rank !== void 0 || node[0].nickname)) {
              return;
            }
            node.slice(0, 12).forEach((child) => walk(child, depth + 1, parentContext));
            return;
          }
          const keys = Object.keys(node);
          for (const k of keys) {
            const kl = k.toLowerCase();
            if (/(?:ranking|rankings|leaderboard|participants|members|others|candidates)/i.test(kl)) continue;
            const v = node[k];
            if (typeof v === "string" || typeof v === "number") {
              const parsed = normalizeExtractedDate(v, kl);
              if (!parsed) continue;
              const pathLabel = parentContext ? `${parentContext}.${k}` : k;
              const isAttemptKey = /(?:finish|complet|answer|submit|conclud|solv|done|realiz|execut|perform|taken|finaliz|sent|end|respon|feito|resolved)/i.test(kl) || /^(?:created_at|updated_at|date|data)$/i.test(kl) && (isAttemptEndpoint || /(?:user|attempt|answer|result|enjoyment|submission|pivot|student|my_|response|revision)/i.test(parentContext));
              const isReleaseKey = /(?:releas|liber|availab|publish|start|open|begin|schedul|applied|exam_date|data_prova)/i.test(kl) || depth <= 2 && /^(?:created_at|date)$/i.test(kl);
              if (isAttemptKey && !attemptDate) {
                attemptDate = parsed;
                attemptField = pathLabel;
              } else if (isReleaseKey && !releaseDate) {
                releaseDate = parsed;
                releaseField = pathLabel;
              }
              if (!anyDate) {
                anyDate = parsed;
                anyField = pathLabel;
              }
            } else if (v && typeof v === "object") {
              walk(v, depth + 1, parentContext ? `${parentContext}.${kl}` : kl);
            }
          }
        };
        walk(obj, 0, "");
        return { attemptDate, attemptField, releaseDate, releaseField, anyDate, anyField };
      };
      const qStatsMatch = urlStr.match(/\/question-database\/(\d+)\/statistics(?:[?#]|$)/i);
      if (qStatsMatch && root && !Array.isArray(root)) {
        const apiId = Number(qStatsMatch[1]);
        const latestHist = Array.isArray(root.history) && root.history.length > 0 ? root.history[0] : null;
        const statsObj = root.stats && typeof root.stats === "object" ? root.stats : null;
        const commCorr = Number(statsObj?.correct ?? statsObj?.right);
        const commErr = Number(statsObj?.incorrect ?? statsObj?.wrong);
        const commTot = Number.isFinite(commCorr) && Number.isFinite(commErr) ? commCorr + commErr : 0;
        const commPct = commTot > 0 ? Math.round(commCorr / commTot * 100) : void 0;
        emit("API_QUESTION_STATISTICS", {
          apiId: Number.isFinite(apiId) && apiId > 0 ? apiId : Number(latestHist?.question_id) || null,
          subjectId: Number(latestHist?.subject_id) || null,
          subtopicId: Number(latestHist?.topic_id) || null,
          correctAnswer: root.correct_answer || null,
          userAnswer: latestHist?.answer || null,
          answerStatus: latestHist?.answer_status || null,
          answeredAt: latestHist?.answered_at || null,
          ...commPct !== void 0 ? { communityCorrectPct: commPct, communityErrorPct: Math.max(0, 100 - commPct) } : {}
        });
        return;
      }
      if (root && !Array.isArray(root) && root.subjects_and_topics_performance && typeof root.subjects_and_topics_performance === "object") {
        const perfMatch = urlStr.match(/\/performance\/questions\/(\d+)\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})/i);
        emit("API_PERFORMANCE_DATA", {
          subjectsAndTopicsPerformance: root.subjects_and_topics_performance,
          correctHistory: Array.isArray(root.correct_history) ? root.correct_history : [],
          incorrectHistory: Array.isArray(root.incorrect_history) ? root.incorrect_history : [],
          rangeDays: perfMatch ? Number(perfMatch[1]) : null,
          fromDate: perfMatch ? perfMatch[2] : null,
          toDate: perfMatch ? perfMatch[3] : null,
          capturedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        return;
      }
      const enjoyMatch = urlStr.match(/\/practice-exams?\/(\d+)\/enjoyment/i);
      if (enjoyMatch) {
        const teamIdMatch = urlStr.match(/\/teams\/(\d+)/i);
        const rawBlocks = root.blocks || root.blocos || root.groups || root.by_block || root.blocks_performance || [];
        const rawSubjects = root.subjects || root.disciplines || root.disciplinas || root.by_subject || root.disciplines_performance || [];
        const mapScoreRow = (item) => {
          const hitsVal = Number(item?.right ?? item?.hits ?? item?.correct ?? item?.correct_answers ?? item?.acertos ?? 0);
          const errorsVal = Number(item?.wrong ?? item?.errors ?? item?.wrong_answers ?? item?.erros ?? 0);
          const blankVal = Number(item?.blank ?? item?.not_answered ?? item?.em_branco ?? item?.unanswered ?? 0);
          const canceledVal = Number(item?.canceled ?? item?.anuladas ?? 0);
          const totalVal = Number(item?.count ?? item?.total ?? item?.questions_count ?? hitsVal + errorsVal + blankVal + canceledVal);
          const netVal = item?.net_score !== void 0 ? Number(item.net_score) : item?.score !== void 0 ? Number(item.score) : item?.liquida !== void 0 ? Number(item.liquida) : hitsVal - errorsVal;
          const rawPct = item?.enjoyment ?? item?.percentage ?? item?.accuracy ?? item?.user_percentage;
          const rawOthers = item?.others ?? item?.others_percentage ?? item?.members_percentage ?? item?.average_others;
          const pctVal = rawPct !== void 0 ? Math.round(Number(rawPct)) : totalVal > 0 ? Math.round(hitsVal / totalVal * 100) : 0;
          const othersNum = rawOthers !== void 0 && rawOthers !== null && rawOthers !== "" ? Number(rawOthers) : void 0;
          const subjectIdVal = Number(item?.id);
          return {
            ...Number.isFinite(subjectIdVal) && subjectIdVal > 0 ? { subjectId: subjectIdVal } : {},
            name: String(item?.name || item?.title || item?.subject || item?.discipline || "").trim(),
            hits: hitsVal,
            errors: errorsVal,
            blank: blankVal,
            ...canceledVal > 0 ? { canceled: canceledVal } : {},
            total: totalVal,
            liquida: netVal,
            pct: pctVal,
            ...Number.isFinite(othersNum) ? { othersPct: Math.round(othersNum * 100) / 100 } : {}
          };
        };
        const blocks = (Array.isArray(rawBlocks) ? rawBlocks : []).map(mapScoreRow).filter((r) => r.name);
        const subjects = (Array.isArray(rawSubjects) ? rawSubjects : []).map(mapScoreRow).filter((r) => r.name);
        let aggHits = 0;
        let aggErrors = 0;
        let aggBlank = 0;
        let aggCanceled = 0;
        let aggTotal = 0;
        let aggLiquida = 0;
        subjects.forEach((s) => {
          aggHits += s.hits || 0;
          aggErrors += s.errors || 0;
          aggBlank += s.blank || 0;
          aggCanceled += s.canceled || 0;
          aggTotal += s.total || 0;
          aggLiquida += s.liquida !== void 0 ? s.liquida : (s.hits || 0) - (s.errors || 0);
        });
        const dates = extractSimuladoDatesDeep(root, urlStr);
        if (blocks.length > 0 || subjects.length > 0 || dates.attemptDate || dates.releaseDate || dates.anyDate) {
          emit("API_SIMULADO_ENJOYMENT", {
            caveiraId: `sim_${enjoyMatch[1]}`,
            examId: enjoyMatch[1],
            ...teamIdMatch?.[1] ? { teamId: teamIdMatch[1] } : {},
            blocks,
            subjects,
            ...subjects.length > 0 ? {
              hits: aggHits,
              errors: aggErrors,
              blank: aggBlank,
              canceled: aggCanceled,
              total: aggTotal,
              liquida: aggLiquida,
              pct: aggTotal > 0 ? Math.round(aggHits / aggTotal * 100) : 0
            } : {},
            attemptDate: dates.attemptDate,
            releaseDate: dates.releaseDate,
            anyDate: dates.anyDate,
            dateField: dates.attemptField || dates.releaseField || dates.anyField || null
          });
          return;
        }
      }
      const examDatesMatch = urlStr.match(/\/practice-exams?\/(\d+)(?:\/questions\/revision)?(?:[?#]|$)/i);
      if (examDatesMatch && !/\/(?:ranking|rankings|leaderboard)/i.test(urlStr)) {
        const pe = root.practice_exam && typeof root.practice_exam === "object" ? root.practice_exam : root;
        const dates = extractSimuladoDatesDeep(root, urlStr);
        const numQ = Number(pe?.number_questions || pe?.total_questions);
        if (dates.attemptDate || dates.releaseDate || dates.anyDate || pe?.title) {
          emit("API_SIMULADO_DATES", {
            examId: examDatesMatch[1],
            caveiraId: `sim_${examDatesMatch[1]}`,
            ...pe?.title ? { title: String(pe.title).trim() } : {},
            ...Number.isFinite(numQ) && numQ > 0 ? { numberQuestions: numQ } : {},
            ...pe?.total_points !== void 0 ? { totalPoints: Number(pe.total_points) } : {},
            ...pe?.performance_released !== void 0 ? { performanceReleased: Boolean(pe.performance_released) } : {},
            attemptDate: dates.attemptDate,
            releaseDate: dates.releaseDate,
            anyDate: dates.anyDate,
            dateField: dates.attemptField || dates.releaseField || dates.anyField || null
          });
        }
      }
      const teamOverviewMatch = urlStr.match(/\/teams\/(\d+)(?:[?#]|$)/i);
      if (teamOverviewMatch) {
        const teamSimsRaw = root.practice_exams || root.exams || root.simulados || root.team?.practice_exams || (Array.isArray(root) ? root : []);
        if (Array.isArray(teamSimsRaw) && teamSimsRaw.length > 0) {
          const batchItems = teamSimsRaw.map((simObj) => {
            if (!simObj || typeof simObj !== "object") return null;
            const d = extractSimuladoDatesDeep(simObj, urlStr);
            const tName = String(simObj.title || simObj.name || simObj.exam_name || "").trim();
            const eId = simObj.id ? String(simObj.id) : null;
            const numQ = Number(simObj.number_questions || simObj.total_questions);
            if (!tName && !eId) return null;
            if (!d.attemptDate && !d.releaseDate && !d.anyDate && !(Number.isFinite(numQ) && numQ > 0)) return null;
            return {
              examId: eId,
              title: tName,
              ...Number.isFinite(numQ) && numQ > 0 ? { numberQuestions: numQ } : {},
              ...simObj.total_points !== void 0 ? { totalPoints: Number(simObj.total_points) } : {},
              ...simObj.performance_released !== void 0 ? { performanceReleased: Boolean(simObj.performance_released) } : {},
              attemptDate: d.attemptDate,
              releaseDate: d.releaseDate,
              anyDate: d.anyDate,
              dateField: d.attemptField || d.releaseField || d.anyField || null
            };
          }).filter(Boolean);
          if (batchItems.length > 0) {
            emit("API_SIMULADO_DATES_BATCH", { teamId: teamOverviewMatch[1], items: batchItems });
          }
        }
      }
      const isRankingUrl = /\/(?:ranking|rankings|leaderboard|classificacao|classification|participants|students|users|positions|podium|top-?\d*)\b|[?&](?:ranking|leaderboard|page_ranking)=/i.test(String(url || ""));
      const looksLikeRankingRow = (item, isFromArray = false) => {
        if (!item || typeof item !== "object") return true;
        const rawTitle = String(
          item.title || item.exam_name || item.practice_exam?.title || item.practice_exam?.name || item.name || ""
        ).trim();
        if (/^#?\d{1,5}\s*[º°ª]?$/.test(rawTitle) || /^caveira\s+\d{3,}$/i.test(rawTitle)) {
          return true;
        }
        const hasExplicitExamSignals = Boolean(
          Array.isArray(item.subjects) || Array.isArray(item.disciplines) || item.exam_name || item.practice_exam || /simulado|exame|prova|prf|pol[ií]cia|turma/i.test(rawTitle)
        );
        const hasCandidateField = Boolean(
          item.nickname || item.username || item.avatar || item.avatar_url || item.student || item.student_name || item.candidate || item.user_name && !hasExplicitExamSignals
        );
        if (hasCandidateField && !hasExplicitExamSignals) return true;
        if (hasExplicitExamSignals) return false;
        const hasPositionField = Boolean(
          item.position !== void 0 || item.rank !== void 0 || item.ranking !== void 0 || item.placement !== void 0 || item.colocacao !== void 0
        );
        const hasAnyExamField = Boolean(
          item.exam_id || item.practice_exam_id || item.total_questions !== void 0 || item.questions_count !== void 0
        );
        if (isFromArray && hasPositionField && !hasAnyExamField) return true;
        if (!hasAnyExamField && !item.finished_at && !item.completed_at && !item.started_at) return true;
        return false;
      };
      const hasSimMetrics = (obj) => {
        if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
        const resObj = obj.result || obj.summary || obj.stats || obj.metrics || obj.enjoyment || obj.performance || {};
        return Boolean(
          obj.right !== void 0 || obj.wrong !== void 0 || obj.hits !== void 0 || obj.correct_answers !== void 0 || obj.net_score !== void 0 || obj.score !== void 0 || resObj.right !== void 0 || resObj.wrong !== void 0 || resObj.hits !== void 0 || resObj.correct !== void 0 || resObj.correct_answers !== void 0 || resObj.net_score !== void 0 || resObj.score !== void 0 || Array.isArray(obj.subjects) || Array.isArray(obj.disciplines)
        );
      };
      const singlePersonalWrapper = !Array.isArray(root) && [
        root.practice_exam,
        root.exam,
        root.my_result,
        root.user_result,
        root.attempt,
        root.result
      ].find((obj) => hasSimMetrics(obj)) || null;
      let simArr = isRankingUrl ? null : Array.isArray(root.practice_exams) ? root.practice_exams : Array.isArray(root.exams) ? root.exams : Array.isArray(root) && root[0] && hasSimMetrics(root[0]) && !root[0].alternatives ? root : singlePersonalWrapper ? [singlePersonalWrapper] : /practice-exam|team|simulado/i.test(urlStr) && !Array.isArray(root) && hasSimMetrics(root) ? [root] : null;
      if (diagnosticMode && /(?:practice-exam|simulado|enjoyment|ranking|\/teams\/)/i.test(urlStr)) {
        emitDiagnosticShape("simulado_api_response", urlStr, {
          isRankingUrl,
          matchedCount: Array.isArray(simArr) ? simArr.length : 0,
          shape: summarizeShape(root)
        });
      }
      const isArrayPayload = Array.isArray(simArr) && (simArr === root || simArr === root.practice_exams || simArr === root.exams || simArr.length > 1);
      if (simArr && simArr.length > 1) {
        const distinctUsers = new Set(simArr.map((x) => x?.user_id ?? x?.student_id ?? x?.participant_id).filter(Boolean));
        if (distinctUsers.size > 1) {
          simArr = null;
        }
      }
      const pickNum = (vals) => {
        for (const v of vals) {
          if (v === void 0 || v === null || v === "") continue;
          const n = Number(v);
          if (Number.isFinite(n)) return n;
        }
        return null;
      };
      if (simArr && simArr.length > 0) {
        const normalizedSims = simArr.map((sim) => {
          if (!sim || typeof sim !== "object" || looksLikeRankingRow(sim, isArrayPayload)) return null;
          const nestedRes = sim.result && typeof sim.result === "object" ? sim.result : sim.summary && typeof sim.summary === "object" ? sim.summary : sim.stats && typeof sim.stats === "object" ? sim.stats : sim.enjoyment && typeof sim.enjoyment === "object" ? sim.enjoyment : {};
          const nestedExam = sim.practice_exam && typeof sim.practice_exam === "object" ? sim.practice_exam : sim.exam && typeof sim.exam === "object" ? sim.exam : {};
          const estimatedFields = [];
          const estimatedReasons = [];
          const hitsRaw = pickNum([sim.right, sim.hits, sim.correct_answers, sim.correct, nestedRes.right, nestedRes.hits, nestedRes.correct, nestedRes.correct_answers, nestedRes.acertos]);
          const errorsRaw = pickNum([sim.wrong, sim.errors, sim.wrong_answers, nestedRes.wrong, nestedRes.errors, nestedRes.wrong_answers, nestedRes.erros]);
          const blankRaw = pickNum([sim.blank, sim.not_answered, sim.unanswered, nestedRes.blank, nestedRes.not_answered, nestedRes.unanswered]);
          const canceledRaw = pickNum([sim.canceled, nestedRes.canceled]);
          const liquidaRaw = pickNum([sim.net_score, sim.score, sim.liquida, nestedRes.net_score, nestedRes.score, nestedRes.liquida]);
          const totalRaw = pickNum([sim.number_questions, sim.total_questions, sim.questions_count, sim.count, sim.total, nestedExam.number_questions, nestedExam.total_questions, nestedExam.questions_count, nestedRes.number_questions, nestedRes.total_questions, nestedRes.questions_count, nestedRes.count, nestedRes.total]);
          const pctRaw = pickNum([sim.percentage, sim.accuracy, sim.user_percentage, nestedRes.enjoyment, nestedRes.percentage, nestedRes.accuracy]);
          if (hitsRaw === null && errorsRaw === null && liquidaRaw === null) {
            return null;
          }
          let total = totalRaw !== null && totalRaw > 0 ? totalRaw : null;
          if (total === null && hitsRaw !== null && errorsRaw !== null) {
            total = hitsRaw + errorsRaw + (blankRaw ?? 0);
            estimatedFields.push("total");
            estimatedReasons.push("total somado a partir de acertos + erros + brancos");
          } else if (total === null) {
            estimatedFields.push("total");
            estimatedReasons.push("total_questions ausente na resposta da API (não inventado)");
          }
          let hits = hitsRaw;
          let errors = errorsRaw;
          if (hits === null) {
            estimatedFields.push("hits");
            estimatedReasons.push("hits ausente na resposta da API");
          }
          if (errors === null) {
            if (hits !== null && liquidaRaw !== null) {
              errors = Math.max(0, hits - liquidaRaw);
              estimatedFields.push("errors");
              estimatedReasons.push("errors inferido de hits - líquida");
            } else {
              estimatedFields.push("errors");
              estimatedReasons.push("errors ausente na resposta da API");
            }
          }
          let liquida = liquidaRaw;
          if (liquida === null && hits !== null && errors !== null) {
            liquida = hits - errors;
            estimatedFields.push("liquida");
            estimatedReasons.push("liquida calculada por hits - errors");
          }
          let pct = pctRaw !== null ? Math.round(pctRaw) : null;
          if (pct === null && hits !== null && total !== null && total > 0) {
            pct = Math.round(hits / total * 100);
            estimatedFields.push("pct");
            estimatedReasons.push("pct calculado por hits / total");
          }
          const { attemptDate, attemptField, releaseDate, releaseField, anyDate, anyField } = extractSimuladoDatesDeep(sim, urlStr);
          const rawDate = String(sim.finished_at || sim.completed_at || sim.answered_at || sim.created_at || sim.date || nestedRes.finished_at || "").slice(0, 10);
          const resolvedDate = attemptDate || releaseDate || anyDate || (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : void 0);
          const dateSource = attemptDate ? "attempt" : releaseDate ? "release" : anyDate ? "api_date" : void 0;
          const dateField = attemptField || releaseField || anyField || null;
          const rawSubs = sim.subjects || sim.disciplines || nestedRes.subjects || nestedRes.disciplines;
          const subjectScores = Array.isArray(rawSubs) ? rawSubs.map((s) => {
            const sId = Number(s?.id);
            const sH = pickNum([s?.right, s?.hits, s?.correct, s?.acertos]) ?? 0;
            const sE = pickNum([s?.wrong, s?.errors, s?.erros]) ?? 0;
            const sB = pickNum([s?.blank, s?.not_answered]) ?? 0;
            const sCanc = pickNum([s?.canceled]) ?? 0;
            const sTot = pickNum([s?.count, s?.total, s?.questions_count]) ?? sH + sE + sB + sCanc;
            const sLiq = pickNum([s?.net_score, s?.score, s?.liquida]);
            const sOthers = pickNum([s?.others, s?.others_percentage, s?.members_percentage]);
            return {
              ...Number.isFinite(sId) && sId > 0 ? { subjectId: sId } : {},
              name: String(s?.name || s?.subject || s?.discipline || "").trim(),
              hits: sH,
              errors: sE,
              blank: sB,
              ...sCanc > 0 ? { canceled: sCanc } : {},
              total: sTot,
              liquida: sLiq !== null ? sLiq : sH - sE,
              ...sOthers !== null ? { othersPct: Math.round(sOthers * 100) / 100 } : {}
            };
          }).filter((s) => s.name) : [];
          const title = String(
            sim.title || sim.exam_name || nestedExam.title || nestedExam.name || sim.name || "Simulado Caveira"
          ).trim();
          const examIdVal = sim.id || sim.practice_exam_id || nestedExam.id || null;
          return {
            caveiraId: examIdVal ? `sim_${examIdVal}` : void 0,
            title,
            data: resolvedDate,
            ...dateSource ? { dateSource } : {},
            ...dateField ? { dateField } : {},
            ...releaseDate ? { releasedAt: releaseDate } : {},
            dataSource: "api",
            estimated: estimatedFields.length > 0,
            ...estimatedFields.length > 0 ? { estimatedFields, estimatedReason: estimatedReasons.join("; ") } : {},
            ...total !== null ? { total } : {},
            ...hits !== null ? { hits } : {},
            ...errors !== null ? { errors } : {},
            ...blankRaw !== null ? { blank: blankRaw } : {},
            ...canceledRaw !== null && canceledRaw > 0 ? { canceled: canceledRaw } : {},
            ...pct !== null ? { pct } : {},
            ...liquida !== null ? { liquida } : {},
            subjectScores
          };
        }).filter(Boolean);
        if (normalizedSims.length > 0) {
          emit("API_SIMULADOS_DATA", { simulados: normalizedSims });
          return;
        }
      }
      if (/(?:^|\/)(?:courses|teams|notifications|auth|me|subjects|subtopics)(?:\/|\?|$)/i.test(urlStr)) {
        return;
      }
      const candidates = Array.isArray(root) ? root : Array.isArray(root.data) ? root.data : Array.isArray(root.questions) ? root.questions : Array.isArray(root.items) ? root.items : [root];
      const parsedQuestions = candidates.map(normalizeQuestionNode).filter(Boolean);
      if (parsedQuestions.length > 0) {
        emit("API_QUESTION_DATA", { questions: parsedQuestions });
      }
    }
    function inspectAnswerMutation(method, reqUrl, reqBody, resJson) {
      const m = String(method || "GET").toUpperCase();
      if (!["POST", "PUT", "PATCH"].includes(m)) return;
      const urlStr = String(reqUrl || "");
      const root = resJson?.data && typeof resJson.data === "object" ? resJson.data : resJson || {};
      let parsedReq = null;
      try {
        if (typeof reqBody === "string" && (reqBody.trim().startsWith("{") || reqBody.trim().startsWith("["))) {
          parsedReq = JSON.parse(reqBody);
        } else if (reqBody && typeof reqBody === "object" && !(reqBody instanceof FormData)) {
          parsedReq = reqBody;
        }
      } catch (_) {
      }
      const hasField = (v) => v !== void 0 && v !== null;
      const parseBoolVal = (v) => {
        if (typeof v === "boolean") return v;
        if (typeof v === "number") return v === 1;
        const s = String(v ?? "").trim().toLowerCase();
        if (/^(?:true|1|correct|hit|acerto|acertou)$/.test(s)) return true;
        if (/^(?:false|0|wrong|incorrect|error|erro|errou)$/.test(s)) return false;
        return Boolean(v);
      };
      const urlQuestionIdMatch = urlStr.match(/\/question-database\/(\d+)(?:[?#]|$)/i);
      const recognizedAnswer = Boolean(
        /(?:question|answer|resol|respond|attempt|alternative)/i.test(urlStr) && (hasField(root?.answer_status) || hasField(root?.is_correct) || hasField(root?.correct) || hasField(root?.hit) || hasField(root?.acertou))
      );
      if (recognizedAnswer) {
        const qApiId = Number(urlQuestionIdMatch?.[1] || root.question_id || root.id || parsedReq?.question_id || parsedReq?.id);
        const hitVal = hasField(root.answer_status) ? /^(?:correct|hit|acerto|acertou|1|true)$/i.test(String(root.answer_status)) : hasField(root.is_correct) ? parseBoolVal(root.is_correct) : hasField(root.correct) ? parseBoolVal(root.correct) : parseBoolVal(hasField(root.hit) ? root.hit : root.acertou);
        const genStats = root.general_stats && typeof root.general_stats === "object" ? root.general_stats : null;
        const gCorr = Number(genStats?.correct);
        const gErr = Number(genStats?.incorrect);
        const gTot = Number.isFinite(gCorr) && Number.isFinite(gErr) ? gCorr + gErr : 0;
        const commPct = gTot > 0 ? Math.round(gCorr / gTot * 100) : void 0;
        emit("API_ANSWER_SUBMITTED", {
          apiId: Number.isFinite(qApiId) && qApiId > 0 ? qApiId : null,
          hit: hitVal,
          answerStatus: root.answer_status ?? null,
          userAnswer: parsedReq?.answer ?? parsedReq?.alternative ?? root?.user_answer ?? null,
          correctAnswer: root.correct_answer ?? null,
          ...genStats ? { generalStats: genStats } : {},
          ...commPct !== void 0 ? { communityCorrectPct: commPct, communityErrorPct: Math.max(0, 100 - commPct) } : {},
          url: safeUrlPath(urlStr)
        });
        return;
      }
      if (diagnosticMode) {
        emitDiagnosticShape("unrecognized_mutation", urlStr, {
          method: m,
          reqShape: parsedReq ? summarizeShape(parsedReq) : reqBody ? typeof reqBody : "empty",
          resShape: resJson ? summarizeShape(resJson) : "non-json"
        });
      }
    }
    const shouldInspectUrl = (urlStr) => {
      const s = String(urlStr || "").toLowerCase();
      if (!s || /\.(png|jpg|jpeg|svg|webp|woff2?|css|js|mp4|m3u8|ts)(\?|$)/.test(s)) return false;
      return s.includes("caveira") || s.startsWith("/") || s.includes("/api/");
    };
    const origFetch = window.fetch;
    if (typeof origFetch === "function") {
      window.fetch = function(...args) {
        const reqUrl = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
        const reqMethod = String(args[1]?.method || args[0]?.method || "GET").toUpperCase();
        const reqBody = args[1]?.body;
        try {
          const hdrs = args[1]?.headers || args[0]?.headers;
          const authVal = hdrs instanceof Headers ? hdrs.get("Authorization") : hdrs?.Authorization || hdrs?.authorization;
          if (authVal && /Bearer\s+/i.test(String(authVal))) {
            const nextAuth = String(authVal);
            if (nextAuth !== cachedApiAuthHeader) {
              cachedApiAuthHeader = nextAuth;
              postVerifiedMessage("CAVEIRA_AUTH_SYNC", { authHeader: nextAuth });
            }
          }
        } catch (_) {
        }
        const promise = origFetch.apply(this, args);
        if (shouldInspectUrl(reqUrl)) {
          promise.then((res) => {
            try {
              if (!res || !res.ok) return;
              const ct = res.headers?.get("content-type") || "";
              if (!ct.includes("json")) {
                if (["POST", "PUT", "PATCH"].includes(reqMethod)) {
                  inspectAnswerMutation(reqMethod, reqUrl, reqBody, null);
                }
                return;
              }
              res.clone().json().then((json) => {
                inspectApiPayload(reqUrl, json);
                if (["POST", "PUT", "PATCH"].includes(reqMethod)) {
                  inspectAnswerMutation(reqMethod, reqUrl, reqBody, json);
                }
              }).catch(() => {
              });
            } catch (_) {
            }
          }).catch(() => {
          });
        }
        return promise;
      };
    }
    const origOpen = XMLHttpRequest.prototype.open;
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url, ...rest) {
      this.__qgMethod = String(method || "GET").toUpperCase();
      this.__qgUrl = url;
      return origOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.setRequestHeader = function(name, value) {
      try {
        if (String(name || "").toLowerCase() === "authorization" && /Bearer\s+/i.test(String(value || ""))) {
          cachedApiAuthHeader = String(value);
        }
      } catch (_) {
      }
      return origSetHeader.call(this, name, value);
    };
    XMLHttpRequest.prototype.send = function(body, ...rest) {
      const reqMethod = this.__qgMethod || "GET";
      if (shouldInspectUrl(this.__qgUrl)) {
        this.addEventListener("load", () => {
          if (this.status < 200 || this.status >= 300) return;
          try {
            let json = null;
            if ((this.responseType === "json" || !this.responseType) && this.response && typeof this.response === "object") {
              json = this.response;
            } else if (!this.responseType || this.responseType === "text") {
              const ct = this.getResponseHeader("content-type") || "";
              const txt = typeof this.responseText === "string" ? this.responseText.trim() : "";
              if ((ct.includes("json") || txt.startsWith("{") || txt.startsWith("[")) && (txt.startsWith("{") || txt.startsWith("["))) {
                json = JSON.parse(txt);
              }
            }
            if (json) {
              inspectApiPayload(this.__qgUrl, json);
            }
            if (["POST", "PUT", "PATCH"].includes(reqMethod)) {
              inspectAnswerMutation(reqMethod, this.__qgUrl, body, json);
            }
          } catch (_) {
          }
        }, { once: true });
      }
      return origSend.call(this, body, ...rest);
    };
    window.addEventListener("message", async (ev) => {
      if (ev.source !== window || ev.origin !== window.location.origin || ev.data?.source !== "QG_CAVEIRA_CONTENT" || !channelNonce || ev.data?.nonce !== channelNonce || ev.data?.type !== "FETCH_SIMULADO_DATES") {
        return;
      }
      const { requestId, teamId, examId } = ev.data.payload || {};
      if (!requestId) return;
      const urls = [];
      if (teamId && examId) {
        urls.push(`https://api.caveira.com/api/v1/skull/teams/${teamId}/practice-exam/${examId}`);
        urls.push(`https://api.caveira.com/api/v1/skull/teams/${teamId}/practice-exam/${examId}/enjoyment`);
        urls.push(`https://api.caveira.com/api/v1/skull/teams/${teamId}/practice-exam/${examId}/questions/revision?filters=${encodeURIComponent(JSON.stringify({ status: "all", assurance: "all", subject_id: "all", practice_exam_id: Number(examId) }))}&page=1&rowsPerPage=5&rowsNumber=0`);
      }
      if (teamId) {
        urls.push(`https://api.caveira.com/api/v1/skull/teams/${teamId}`);
      }
      const authHeader = readFallbackAuthHeader();
      const headers = { Accept: "application/json", ...authHeader ? { Authorization: authHeader } : {} };
      const fetchFn = typeof origFetch === "function" ? origFetch.bind(window) : window.fetch.bind(window);
      let attemptDate = null;
      let releaseDate = null;
      let anyDate = null;
      let dateField = null;
      const scanResult = (urlTarget, jsonObj) => {
        if (!jsonObj || typeof jsonObj !== "object") return;
        inspectApiPayload(urlTarget, jsonObj);
        let rootData = jsonObj.data && typeof jsonObj.data === "object" ? jsonObj.data : jsonObj;
        if (examId && /\/teams\/\d+\/?$/i.test(urlTarget) && Array.isArray(rootData.practice_exams)) {
          const matchedExam = rootData.practice_exams.find((s) => String(s?.id) === String(examId));
          if (!matchedExam) return;
          rootData = { ...rootData, practice_exams: [matchedExam] };
        }
        const visitedNodes = /* @__PURE__ */ new Set();
        const isAttemptUrl = /\/(?:enjoyment|revision|result|attempt)/i.test(urlTarget);
        const walkDate = (node, depth = 0, parentCtx = "") => {
          if (!node || typeof node !== "object" || depth > 6 || visitedNodes.has(node)) return;
          visitedNodes.add(node);
          if (Array.isArray(node)) {
            if (node.length > 0 && typeof node[0] === "object" && node[0] && (node[0].position !== void 0 || node[0].rank !== void 0 || node[0].nickname)) return;
            node.slice(0, 12).forEach((c) => walkDate(c, depth + 1, parentCtx));
            return;
          }
          for (const k of Object.keys(node)) {
            const kl = k.toLowerCase();
            if (/(?:ranking|rankings|leaderboard|participants|members|others|candidates)/i.test(kl)) continue;
            const v = node[k];
            if (typeof v === "string") {
              const iso = v.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
              const br = v.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
              const dStr = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : br ? `${br[3]}-${br[2]}-${br[1]}` : null;
              if (!dStr) continue;
              const pathLbl = parentCtx ? `${parentCtx}.${k}` : k;
              const isAtt = /(?:finish|complet|answer|submit|conclud|solv|done|realiz|execut|perform|taken|finaliz|sent|end|respon|feito|resolved)/i.test(kl) || /^(?:created_at|updated_at|date|data)$/i.test(kl) && (isAttemptUrl || /(?:user|attempt|answer|result|enjoyment|submission|pivot|student|my_|response|revision)/i.test(parentCtx));
              const isRel = /(?:releas|liber|availab|publish|start|open|begin|schedul|applied|exam_date|data_prova)/i.test(kl) || depth <= 2 && /^(?:created_at|date)$/i.test(kl);
              if (isAtt && !attemptDate) {
                attemptDate = dStr;
                dateField = pathLbl;
              } else if (isRel && !releaseDate) {
                releaseDate = dStr;
                if (!attemptDate) dateField = pathLbl;
              }
              if (!anyDate) {
                anyDate = dStr;
                if (!attemptDate && !releaseDate) dateField = pathLbl;
              }
            } else if (v && typeof v === "object") {
              walkDate(v, depth + 1, parentCtx ? `${parentCtx}.${kl}` : kl);
            }
          }
        };
        walkDate(rootData, 0, "");
      };
      try {
        const results = new Array(urls.length).fill(null);
        await Promise.allSettled(
          urls.map(async (u, i) => {
            const res = await fetchFn(u, { method: "GET", headers, credentials: "include" });
            if (res && res.ok) {
              results[i] = await res.json();
            }
          })
        );
        results.forEach((json, i) => {
          if (json) scanResult(urls[i], json);
        });
      } catch (_) {
      }
      postVerifiedMessage("FETCH_SIMULADO_DATES_RESULT", {
        requestId,
        teamId,
        examId,
        attemptDate,
        releaseDate,
        anyDate,
        dateField
      });
    });
    window.addEventListener("message", async (ev) => {
      if (ev.source !== window || ev.origin !== window.location.origin || ev.data?.source !== "QG_CAVEIRA_CONTENT" || !channelNonce || ev.data?.nonce !== channelNonce || ev.data?.type !== "FETCH_MIRROR_QUESTION") {
        return;
      }
      const {
        requestId,
        excludeApiId,
        subjectIds = [],
        subtopicIds = [],
        numberAlternatives = [2],
        examBoardIds = []
      } = ev.data.payload || {};
      if (!requestId) return;
      const authHeader = readFallbackAuthHeader();
      const headers = {
        Accept: "application/json, text/plain, */*",
        environment: "web",
        ...authHeader ? { Authorization: authHeader } : {}
      };
      const fetchFn = typeof origFetch === "function" ? origFetch.bind(window) : window.fetch.bind(window);
      const buildMirrorUrl = (sIds, subIds, boards) => {
        const filters = {
          ids: [],
          raw_text: "",
          career_id: "all",
          number_alternatives: Array.isArray(numberAlternatives) && numberAlternatives.length > 0 ? numberAlternatives : [2],
          subtopic_id: "",
          status: "not_resolved",
          question_id: "",
          book_ids: [],
          examining_board_ids: Array.isArray(boards) ? boards : [],
          years: [],
          education_level_ids: [],
          subject_ids: Array.isArray(sIds) ? sIds : [],
          subtopic_ids: Array.isArray(subIds) ? subIds : [],
          situation: [],
          difficulty_ids: [],
          institution_ids: [],
          occupation_ids: [],
          has_comment: "",
          has_video: "",
          category_ids: []
        };
        return `https://api.caveira.com/api/v1/skull/question-database?filters=${encodeURIComponent(JSON.stringify(filters))}&descending=false&page=1&rowsPerPage=8&rowsNumber=0`;
      };
      const queryCandidates = async (sIds, subIds, boards) => {
        try {
          const res = await fetchFn(buildMirrorUrl(sIds, subIds, boards), {
            method: "GET",
            headers,
            credentials: "omit"
          });
          if (!res || !res.ok) return [];
          const json = await res.json();
          const rawList = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
          return rawList.map(normalizeQuestionNode).filter((q) => q && (!excludeApiId || Number(q.apiId) !== Number(excludeApiId)));
        } catch (_) {
          return [];
        }
      };
      let candidates = await queryCandidates(subjectIds, subtopicIds, examBoardIds);
      if (candidates.length === 0 && Array.isArray(subtopicIds) && subtopicIds.length > 0) {
        candidates = await queryCandidates(subjectIds, [], examBoardIds);
      }
      if (candidates.length === 0 && Array.isArray(examBoardIds) && examBoardIds.length > 0) {
        candidates = await queryCandidates(subjectIds, [], []);
      }
      postVerifiedMessage("FETCH_MIRROR_QUESTION_RESULT", {
        requestId,
        candidates
      });
    });
  })();
})();
