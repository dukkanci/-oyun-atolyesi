/**
 * Note kinds: [key, displayName]
 * @type {Array<[string, string]>}
 */
const KINDS = [
  ["fikir", "Fikir"], ["mekanik", "Mekanik"], ["hikaye", "Hikâye"],
  ["sanat", "Sanat & Ses"], ["gorev", "Görev"], ["hata", "Hata"], ["videolar", "Videolar"]
];

/** @type {Object.<string, string>} */
const KIND = Object.fromEntries(KINDS);

/** @type {Object.<string, string>} */
const KICON = { fikir: "✦", mekanik: "⚙︎", hikaye: "¶", sanat: "♪", gorev: "✓", hata: "!", videolar: "▶" };

/** @type {Array<[string, string]>} */
const STATUS = [["acik", "Açık"], ["suruyor", "Sürüyor"], ["bitti", "Bitti"]];

/** @type {Object.<string, string>} */
const STATUS_N = Object.fromEntries(STATUS);

/** @type {string} */
const LS_SEEN = "atolye-seen";

/** @type {string} */
const LS_USERNAME = "atolye-username";

/**
 * Global application state
 * @type {GlobalState}
 */
const S = {
  /** @type {Object|null} */ db: null,
  /** @type {Object|null} */ user: null,
  /** @type {string|null} */ meId: null,
  /** @type {string|null} */ accountType: null,
  /** @type {boolean} */ isGlobalAdmin: false,
  /** @type {boolean} */ canWrite: true,
  /** @type {TeamSettings|undefined} */ settings: undefined,
  /** @type {Note[]} */ notes: [],
  /** @type {Object.<string, UserProfile>} */ profiles: {},
  /** @type {Object} */ f: { kind: "all", who: "all", status: "all", media: "all", q: "" },
  /** @type {string} */ newKind: "fikir",
  /** @type {string} */ view: "active",
  /** @type {string|null} */ openId: null,
  /** @type {Function|null} */ notesUnsub: null,
  /** @type {Function|null} */ settingsUnsub: null,
  /** @type {number} */ prevSeen: 0,
  /** @type {boolean} */ offline: false,
  // Lobby/workshop state
  /** @type {string|null} */ currentWorkshop: null,
  /** @type {Workshop[]} */ workshops: [],
  /** @type {Function|null} */ lobbyUnsub: null,
  /** @type {boolean} */ welcomeShown: false,
  // yjs collaboration state
  /** @type {Object|null} */ yjsClient: null,
  /** @type {Object|null} */ yjsStore: null,
  /** @type {Map<string, Object>} */ simpleEditors: new Map(), // noteId -> SimpleEditor instance
  /** @type {boolean} */ collabEnabled: false
};

const $ = id => document.getElementById(id);
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

// HTML escaping utility to prevent XSS
function escapeHtml(text) {
  if (text == null) return '';
  return String(text)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, '&#039;');
}

// Safe logging - only in development
const isDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

/**
 * Structured logger with context support
 * @type {Object}
 */
const logger = {
  /** @param {...any} args */
  log(...args) { if (isDev) console.log(...args); },
  /** @param {...any} args */
  warn(...args) { if (isDev) console.warn(...args); },
  /** @param {...any} args */
  error(...args) { if (isDev) console.error(...args); },
  /**
   * Log with context for debugging
   * @param {string} level - Log level
   * @param {string} message - Log message
   * @param {Object} [context] - Additional context
   */
  withContext(level, message, context = {}) {
    if (!isDev) return;
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context,
      userId: S.meId,
      workshopId: S.currentWorkshop
    };
    console[level](JSON.stringify(entry));
  }
};

// Backward compatibility
function log(...args) { logger.log(...args); }
function warn(...args) { logger.warn(...args); }
function error(...args) { logger.error(...args); }

/**
 * Error boundary wrapper for feature rendering
 * Wraps a render function with try-catch and fallback UI
 * @param {string} featureName - Name of the feature for logging
 * @param {Function} renderFn - Render function to wrap
 * @param {HTMLElement} container - Container element
 * @param {Function} [fallbackFn] - Optional fallback UI renderer
 * @returns {boolean} True if render succeeded
 */
function renderWithBoundary(featureName, renderFn, container, fallbackFn) {
  try {
    renderFn();
    return true;
  } catch (err) {
    logger.error('Feature render failed', { feature: featureName, error: err.message, stack: err.stack });
    if (fallbackFn) {
      try {
        container.replaceChildren();
        fallbackFn(container);
      } catch (fallbackErr) {
        logger.error('Fallback render also failed', { feature: featureName, error: fallbackErr.message });
      }
    } else {
      container.replaceChildren(h('div', { class: 'error-boundary' },
        h('span', { class: 'error-icon' }, '⚠️'),
        h('p', {}, `${featureName} yüklenemedi.`),
        h('button', { class: 'btn primary', type: 'button', onclick: () => window.location.reload() }, 'Sayfayı Yenile')
      ));
    }
    return false;
  }
}

function appConfirm(message, { title = 'Onay', confirmText = 'Onayla', cancelText = 'İptal', danger = false } = {}) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'modal-overlay';
    dialog.setAttribute('aria-label', title);

    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      dialog.remove();
      resolve(result);
    };

    const modal = h('div', { class: 'modal' },
      h('div', { class: 'modal-header' },
        h('h3', {}, title),
        h('button', { class: 'modal-close', type: 'button', 'aria-label': 'Kapat', onclick: () => finish(false) }, '×')
      ),
      h('div', { class: 'modal-body', style: 'display:grid;gap:16px' },
        h('p', { style: 'margin:0' }, message),
        h('div', { style: 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => finish(false) }, cancelText),
          h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'button', onclick: () => finish(true) }, confirmText)
        )
      )
    );

    dialog.appendChild(modal);
    dialog.addEventListener('click', e => { if (e.target === dialog) finish(false); });
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    document.body.appendChild(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  });
}

function appPrompt(message, { title = 'Bilgi gir', placeholder = '', confirmText = 'Ekle', cancelText = 'İptal', defaultValue = '' } = {}) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'modal-overlay';
    dialog.setAttribute('aria-label', title);

    const input = h('input', { class: 'field', type: 'text', placeholder, value: defaultValue });
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      dialog.remove();
      resolve(result);
    };

    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(input.value); }
    });

    const modal = h('div', { class: 'modal' },
      h('div', { class: 'modal-header' },
        h('h3', {}, title),
        h('button', { class: 'modal-close', type: 'button', 'aria-label': 'Kapat', onclick: () => finish(null) }, '×')
      ),
      h('div', { class: 'modal-body', style: 'display:grid;gap:12px' },
        h('p', { style: 'margin:0' }, message),
        input,
        h('div', { style: 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => finish(null) }, cancelText),
          h('button', { class: 'btn primary', type: 'button', onclick: () => finish(input.value) }, confirmText)
        )
      )
    );

    dialog.appendChild(modal);
    dialog.addEventListener('click', e => { if (e.target === dialog) finish(null); });
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(null); });
    document.body.appendChild(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    input.focus();
  });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TAGS = new Set(["svg", "use", "path", "circle", "ellipse", "rect", "polygon", "polyline", "line", "g"]);
function h(tag, attrs, ...kids) {
  const isSvg = SVG_TAGS.has(tag);
  const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") {
      if (isSvg) el.setAttribute("class", v);
      else el.className = v;
    }
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (isSvg && k === "href") {
      el.setAttribute("href", v);
      el.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", v);
    }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
function kindVars(k) { return `--kc:var(--k-${k});--kb:var(--k-${k}-bg);--ko:var(--k-${k}-on)`; }
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearSafeTimeout(toast.t); toast.t = setSafeTimeout(() => (t.hidden = true), 2200);
}

// Timer/Event cleanup utilities
const timers = new Map();
const intervals = new Map();
const listeners = new Map();

let timerIdCounter = 0;
let intervalIdCounter = 0;

function setSafeTimeout(fn, delay, id) {
  const uid = id || 'timeout_' + (++timerIdCounter);
  if (timers.has(uid)) clearTimeout(timers.get(uid));
  const idNum = setTimeout(fn, delay);
  timers.set(uid, idNum);
  return uid;
}

function clearSafeTimeout(id) {
  if (timers.has(id)) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }
}

function setSafeInterval(fn, delay, id) {
  const uid = id || 'interval_' + (++intervalIdCounter);
  if (intervals.has(uid)) clearInterval(intervals.get(uid));
  const idNum = setInterval(fn, delay);
  intervals.set(uid, idNum);
  return uid;
}

function clearSafeInterval(id) {
  if (intervals.has(id)) {
    clearInterval(intervals.get(id));
    intervals.delete(id);
  }
}

function addSafeListener(target, event, handler, options, id) {
  target.addEventListener(event, handler, options);
  if (!listeners.has(id)) listeners.set(id, []);
  listeners.get(id).push({ target, event, handler, options });
}

function clearListeners(id) {
  if (listeners.has(id)) {
    for (const l of listeners.get(id)) {
      l.target.removeEventListener(l.event, l.handler, l.options);
    }
    listeners.delete(id);
  }
}

function clearAllTimers() {
  for (const [, id] of timers) clearSafeTimeout(id);
  timers.clear();
  for (const [, id] of intervals) clearSafeInterval(id);
  intervals.clear();
}

function clearAllListeners() {
  for (const [, list] of listeners) {
    for (const l of list) l.target.removeEventListener(l.event, l.handler, l.options);
  }
  listeners.clear();
}

/**
 * Firestore listener registry for deduplication
 * Prevents multiple listeners on the same query
 * @type {Map<string, Function>}
 */
const firestoreListeners = new Map();

/**
 * Creates a Firestore listener with deduplication
 * @param {string} key - Unique key for this listener (e.g., "notes", "chat", "workshops")
 * @param {Function} queryFn - Function that returns the Firestore query
 * @param {Function} onNext - Callback for snapshot data
 * @param {Function} [onError] - Callback for errors
 * @returns {Function} Unsubscribe function
 */
function createFirestoreListener(key, queryFn, onNext, onError) {
  // If listener already exists for this key, return existing unsubscribe
  if (firestoreListeners.has(key)) {
    logger.warn('Firestore listener already exists, returning existing', { key });
    return firestoreListeners.get(key);
  }

  try {
    const query = queryFn();
    const unsubscribe = query.onNext(onNext, onError);
    firestoreListeners.set(key, unsubscribe);
    return unsubscribe;
  } catch (err) {
    logger.error('Failed to create Firestore listener', { key, error: err.message });
    throw err;
  }
}

/**
 * Removes a Firestore listener from the registry
 * @param {string} key - Listener key
 * @returns {boolean} True if listener was removed
 */
function removeFirestoreListener(key) {
  const unsubscribe = firestoreListeners.get(key);
  if (unsubscribe) {
    try {
      unsubscribe();
    } catch (e) {
      logger.warn('Error unsubscribing Firestore listener', { key, error: e.message });
    }
    firestoreListeners.delete(key);
    return true;
  }
  return false;
}

/**
 * Clears all Firestore listeners
 */
function clearAllFirestoreListeners() {
  for (const [key, unsubscribe] of firestoreListeners) {
    try {
      unsubscribe();
    } catch (e) {
      logger.warn('Error unsubscribing Firestore listener', { key, error: e.message });
    }
  }
  firestoreListeners.clear();
}

// Cleanup on page unload
addSafeListener(window, 'pagehide', () => {
  clearAllTimers();
  clearAllListeners();
}, {}, 'global-pagehide-cleanup');
// Persistent toast for SW update notification
function showToast(msg, persistent) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearSafeTimeout(toast.t);
  if (!persistent) toast.t = setSafeTimeout(() => (t.hidden = true), 2200);
}
// Update offline banner in header
function updateOfflineBanner() {
  const existing = document.getElementById('offline-banner');
  if (S.offline) {
    if (!existing) {
      const banner = h('div', { id: 'offline-banner', class: 'offline-banner' },
        h('span', {}, '📴 Çevrimdışı mod — değişiklikler lokal saklanıyor'),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => window.location.reload() }, 'Yeniden dene')
      );
      document.body.prepend(banner);
    }
  } else if (existing) {
    existing.remove();
  }
}
function toCamelCase(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    var result = {};
    for (var k in obj) {
      if (!obj.hasOwnProperty(k)) continue;
      var camelKey = k.replace(/_([a-z])/g, function(_, letter) { return letter.toUpperCase(); });
      var val = obj[k];
      result[camelKey] = (val && typeof val === 'object' && !Array.isArray(val)) ? toCamelCase(val) : val;
    }
    return result;
  }
// Firestore Timestamp ve benzeri objeleri milisaniyeye ceviren yardimci
function toMillis(ts) {
  if (!ts) return null;
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts.toMillis === 'function') return ts.toMillis(); // Firestore Timestamp
  if (ts && typeof ts.seconds === 'number') return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6); // Firestore protobuf format
  return null;
}

function ago(ts) {
  const ms = toMillis(ts);
  if (ms === null || isNaN(ms)) return "bilinmiyor";
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "az once";
  if (s < 3600) return Math.floor(s / 60) + " dk once";
  if (s < 86400) return Math.floor(s / 3600) + " sa once";
  if (s < 172800) return "dun";
  const d = new Date(ms);
  return isNaN(d.getTime()) ? "bilinmiyor" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

function who(id) {
  if (id && id === S.meId) return "Sen";
  const profile = S.profiles[id];
  if (profile && profile.name) return profile.name;
  // Anonim kullanici icin short ID (ilk 8 karakter - daha az cakisma)
  return id ? "Arkadasin " + String(id).slice(0, 8) : "Arkadasin";
}

// Convert TipTap JSON to HTML string for rendering in note cards
function tipTapJsonToHtml(json) {
  if (!json) return '';
  try {
    const content = typeof json === 'string' ? JSON.parse(json) : json;
    if (!content || !content.content) return '';

    function nodeToHtml(node) {
      if (!node) return '';
      const type = node.type;
      const attrs = node.attrs || {};
      const content = node.content || [];
      const text = node.text || '';

      switch (type) {
        case 'doc':
          return content.map(nodeToHtml).join('');
        case 'paragraph':
          if (content.length === 0) return '<br>';
          return '<p>' + content.map(nodeToHtml).join('') + '</p>';
        case 'heading':
          const level = attrs.level || 1;
          return '<h' + level + '>' + content.map(nodeToHtml).join('') + '</h' + level + '>';
        case 'text':
          let html = escapeHtml(text);
          if (attrs.bold) html = '<strong>' + html + '</strong>';
          if (attrs.italic) html = '<em>' + html + '</em>';
          if (attrs.strike) html = '<s>' + html + '</s>';
          if (attrs.code) html = '<code>' + html + '</code>';
          return html;
        case 'hardBreak':
          return '<br>';
        case 'bulletList':
          return '<ul>' + content.map(nodeToHtml).join('') + '</ul>';
        case 'orderedList':
          return '<ol>' + content.map(nodeToHtml).join('') + '</ol>';
        case 'listItem':
          return '<li>' + content.map(nodeToHtml).join('') + '</li>';
        case 'blockquote':
          return '<blockquote>' + content.map(nodeToHtml).join('') + '</blockquote>';
        case 'codeBlock':
          return '<pre><code>' + content.map(nodeToHtml).join('') + '</code></pre>';
        case 'image':
          return '<img src="' + escapeHtml(attrs.src) + '" alt="' + escapeHtml(attrs.alt || '') + '" style="max-width:100%;height:auto;">';
        case 'video':
          return '<video src="' + escapeHtml(attrs.src) + '" controls style="max-width:100%;"></video>';
        case 'link':
          return '<a href="' + escapeHtml(attrs.href) + '" target="_blank" rel="noopener">' + content.map(nodeToHtml).join('') + '</a>';
        default:
          return content.map(nodeToHtml).join('');
      }
    }

    return nodeToHtml(content);
  } catch (e) {
    warn('TipTap JSON to HTML conversion failed:', e);
    // Fallback: try to render as plain text
    try {
      const content = typeof json === 'string' ? JSON.parse(json) : json;
      if (content && content.content) {
        return content.content
          .filter(n => n.type === 'paragraph' && n.content)
          .map(n => n.content.filter(t => t.type === 'text').map(t => escapeHtml(t.text)).join(''))
          .join('<br>');
      }
    } catch (e2) {}
    return '';
  }
}
function computeColors() {
  const first = new Map();
  const touch = (id, at) => { if (id && (!first.has(id) || first.get(id) > at)) first.set(id, at); };
  for (const n of S.notes) { touch(n.author, n.createdAt); touch(n.updatedBy, n.updatedAt); for (const r of n.replies || []) touch(r.a, r.at); for (const [uid, val] of Object.entries(n.votes || {})) if (val) touch(uid, val.at); for (const w of workers(n)) touch(w.id, w.at); }
  for (const m of S.chat || []) touch(m.a, m.at);
  if (S.meId && !first.has(S.meId)) first.set(S.meId, Infinity);
  const ord = [...first.keys()].sort((a, b) => first.get(a) - first.get(b));
  const c = S.settings && S.settings.createdBy;
  if (c) { const i = ord.indexOf(c); if (i !== 0) { if (i > 0) ord.splice(i, 1); ord.unshift(c); } }
  S.colorOrder = ord;
}
function ucol(id) { const i = (S.colorOrder || []).indexOf(id); return `var(--u${(i < 0 ? 4 : i % 5) + 1})`; }
function nameEl(id) { return h("b", { style: "color:" + ucol(id) }, who(id)); }
/* hand-drawn animal avatars, each on its own colour — using SVG symbols via <use> */
const AVATARS = {
  baykus: { label: "Baykus", symbol: "avatar-baykus" },
  tilki: { label: "Tilki", symbol: "avatar-tilki" },
  panda: { label: "Panda", symbol: "avatar-panda" },
  kurt: { label: "Kurt", symbol: "avatar-kurt" },
  kedi: { label: "Kedi", symbol: "avatar-kedi" },
  ayi: { label: "Ayi", symbol: "avatar-ayi" },
  tavsan: { label: "Tavsan", symbol: "avatar-tavsan" },
  penguen: { label: "Penguen", symbol: "avatar-penguen" },
  kurbaga: { label: "Kurbaga", symbol: "avatar-kurbaga" },
  aslan: { label: "Aslan", symbol: "avatar-aslan" }
};
const AV_ALIAS = { profesor: "baykus", berlin: "tilki" };
/* "rotate": a new animal every 2.5 h. Same on every screen; consecutive slots always differ, and so do two people */
const ROT_MS = 2.5 * 3600 * 1000;
const rotSlot = () => Math.floor(Date.now() / ROT_MS);
function rotPick(id) {
  const keys = Object.keys(AVATARS), n = keys.length;
  let i = (S.colorOrder || []).indexOf(id);
  if (i < 0) i = [...id].reduce((s, c) => s + c.charCodeAt(0), 0);
  return AVATARS[keys[(rotSlot() * 3 + i * 5 + Math.floor(i / 2)) % n]];
}
let lastSlot = rotSlot();
setSafeInterval(() => { if (rotSlot() !== lastSlot) { lastSlot = rotSlot(); if (S.settings) render(); } }, 60000);
const avatarAssignInFlight = new Set();
const avatarExplicitDefault = new Set();
function pickRandomAvatarKey(existingAvatars) {
  const keys = Object.keys(AVATARS);
  const used = new Set(
    Object.values(existingAvatars || {})
      .map(v => AV_ALIAS[v] || v)
      .filter(v => v && AVATARS[v])
  );
  const available = keys.filter(k => !used.has(k));
  const pool = available.length ? available : keys;
  return pool[Math.floor(Math.random() * pool.length)];
}
function fallbackAvatar(id) {
  const keys = Object.keys(AVATARS);
  const str = String(id || "");
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return AVATARS[keys[hash % keys.length]];
}
function resetDefaultAvatarState() {
  avatarAssignInFlight.clear();
  avatarExplicitDefault.clear();
}
async function ensureDefaultAvatar(targetId) {
  const uid = targetId || S.meId;
  if (!uid || !S.currentWorkshop || !S.db || !S.settings) return;
  const sessionKey = S.currentWorkshop + ":" + uid;
  if (avatarExplicitDefault.has(sessionKey) || avatarAssignInFlight.has(sessionKey)) return;
  const curAvatars = (S.settings && S.settings.avatars && typeof S.settings.avatars === "object") ? S.settings.avatars : {};
  const raw = curAvatars[uid];
  const hasValidPreset = typeof raw === "string" && (raw === "rotate" || raw.startsWith("img:") || !!AVATARS[AV_ALIAS[raw] || raw]);
  if (hasValidPreset) return;

  const picked = pickRandomAvatarKey(curAvatars);
  const nextAvatars = Object.assign({}, curAvatars, { [uid]: picked });
  avatarAssignInFlight.add(sessionKey);
  try {
    S.settings = Object.assign({}, S.settings, { avatars: nextAvatars });
    await S.db.doc("team/settings").update({ avatars: nextAvatars });
    if (typeof render === "function") render();
  } catch (e) {
    // Fallback rendering in avatar() still ensures no empty circle is shown
  } finally {
    avatarAssignInFlight.delete(sessionKey);
  }
}
function avatar(id, cls) {
  const p = S.profiles[id], style = "box-shadow:0 0 0 2px " + ucol(id);
  const raw = S.settings && S.settings.avatars && S.settings.avatars[id];
  const pick = raw === "rotate" ? rotPick(id) : raw && AVATARS[AV_ALIAS[raw] || raw];
  const customId = typeof raw === "string" && raw.startsWith("img:") ? raw.slice(4) : null;
  if (customId) {
    return assetElement("img", customId, { class: "av " + (cls || ""), alt: "", style, title: pick ? pick.label : null });
  }
  if (pick && pick.symbol) {
    return h("svg", { class: "av " + (cls || ""), viewBox: "0 0 64 64", style, "aria-hidden": "true", title: pick.label },
      h("use", { href: "#" + pick.symbol })
    );
  }
  if (p && p.avatarUrl) {
    return h("img", { class: "av " + (cls || ""), src: p.avatarUrl, alt: "", style, title: pick ? pick.label : null });
  }
  const fb = fallbackAvatar(id);
  return h("svg", { class: "av " + (cls || ""), viewBox: "0 0 64 64", style, "aria-hidden": "true", title: fb.label },
    h("use", { href: "#" + fb.symbol })
  );
}
function renderAvList() {
  const box = $("av-list"); if (!box) return;
  const rawCur = (S.settings && S.settings.avatars && S.settings.avatars[S.meId]) || null;
  const cur = AV_ALIAS[rawCur] || rawCur;
  box.replaceChildren();
  for (const entry of Object.entries(AVATARS).concat([[null, { label: "varsayılan fotoğraf", symbol: null }]])) {
    box.append(
      h(
        "button",
        { type: "button", class: "chip avpick", "aria-pressed": String(cur === entry[0]),
          onclick: async () => {
            const sessionKey = (S.currentWorkshop || "") + ":" + (S.meId || "");
            if (entry[0] === null) avatarExplicitDefault.add(sessionKey);
            else avatarExplicitDefault.delete(sessionKey);
            const nextAvatars = Object.assign({}, (S.settings && S.settings.avatars) || {}, { [S.meId]: entry[0] });
            if (await write(() => S.db.doc("team/settings").update({ avatars: nextAvatars }))) {
              S.settings = Object.assign({}, S.settings || {}, { avatars: nextAvatars });
              render();
              toast("Profil fotoğrafı güncellendi");
            }
          }
        },
      entry[1].symbol ? h("svg", { class: "avpick-svg", viewBox: "0 0 64 64", "aria-hidden": "true" }, h("use", { href: "#" + entry[1].symbol })) : null,
      entry[1].label
    )
    )
  }
  if (S.assets && S.meId) {
    const inp = h("input", { type: "file", id: "av-file", accept: IMG_TYPES.join(","), hidden: true });
    addSafeListener(inp, "change", async () => {
      const f = inp.files[0]; inp.value = "";
      if (!f) return;
      const got = await uploadMedia([f], { set textContent(v) { if (v) toast(v); } });
      if (got.images[0]) {
        const nextAvatars = Object.assign({}, (S.settings && S.settings.avatars) || {}, { [S.meId]: "img:" + got.images[0] });
        if (await write(() => S.db.doc("team/settings").update({ avatars: nextAvatars }))) {
          S.settings = Object.assign({}, S.settings || {}, { avatars: nextAvatars });
          render();
          toast("Profil fotoğrafın güncellendi");
        }
      }
    });
    const mine = typeof rawCur === "string" && rawCur.startsWith("img:");
    box.append(h("label", { class: "chip avpick", for: "av-file", "aria-pressed": String(mine), style: "cursor:pointer" },
      mine ? assetElement("img", rawCur.slice(4), { alt: "" }) : null, mine ? "Kendi fotoğrafın · değiştir" : "Kendi fotoğrafını yükle"), inp);
  }
}
function showNoWrite() {
  S.canWrite = false;
  const b = $("nowrite"); if (b) b.hidden = false;
}
function show(id) {
  for (const s of ["s-loading", "s-noaccess", "s-landing", "s-login", "s-wait", "s-app", "s-welcome", "s-lobby"]) $(s).hidden = s !== id;
}
async function write(fn, errEl) {
  try { await fn(); if (errEl) errEl.textContent = ""; return true; }
  catch (e) {
    const code = (e && e.code) || "bilinmiyor";
    const msg = code === "invalid_argument"
      ? "Bu atölyeye yazma iznin yok. Sayfanın sahibi Paylaş menüsünden seni Düzenleyici olarak eklemeli ve herkese açık linki kapatmalı."
      : code === "quota_exceeded" ? "Depolama dolu. Eski notları silip tekrar dene."
      : "Kaydedilemedi (" + code + "). Bağlantını kontrol edip tekrar dene.";
    if (code === "invalid_argument") showNoWrite();
    if (errEl) errEl.textContent = msg; else toast(msg);
    return false;
  }
}
