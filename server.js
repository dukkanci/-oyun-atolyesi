const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const WebSocket = require('ws');
const Y = require('yjs');
const syncProtocol = require('y-protocols/sync');
const awarenessProtocol = require('y-protocols/awareness');
const encoding = require('lib0/encoding');
const decoding = require('lib0/decoding');

const app = express();
const PORT = process.env.PORT || 3000;

const DIST_DIR = path.join(__dirname, 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

// Create HTTP server
const server = http.createServer(app);

// Separate WebSocket servers routed by upgrade path
const signalingWss = new WebSocket.Server({ noServer: true });
const yjsWss = new WebSocket.Server({ noServer: true });
const voiceWss = new WebSocket.Server({ noServer: true });

// Store connected clients for WebRTC signaling
const signalingClients = new Set();

// Room-scoped voice chat presence: roomName -> Map<ws, { peerId, userId, joined, muted, speaking }>
const voiceRooms = new Map();

// Yjs protocol message types
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const ROOM_IDLE_TTL_MS = 5 * 60 * 1000;
const MAX_YJS_ROOMS = 200;

// In-memory Yjs rooms: roomName -> { doc, awareness, conns, cleanupTimer }
const yjsRooms = new Map();

// Cached index.html (invalidated automatically when mtime or env changes)
let indexCache = { mtimeMs: -1, envKey: '', raw: null, gzip: null };

function sendBuffer(req, res, buffer, contentType, { cacheControl = null, gzipBuffer = null } = {}) {
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Vary', 'Accept-Encoding');

  const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
  if (acceptsGzip && buffer.length >= 1024) {
    if (gzipBuffer) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', gzipBuffer.length);
      return res.end(req.method === 'HEAD' ? undefined : gzipBuffer);
    }
    return zlib.gzip(buffer, (err, compressed) => {
      if (err) {
        res.setHeader('Content-Length', buffer.length);
        return res.end(req.method === 'HEAD' ? undefined : buffer);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', compressed.length);
      return res.end(req.method === 'HEAD' ? undefined : compressed);
    });
  }

  res.setHeader('Content-Length', buffer.length);
  return res.end(req.method === 'HEAD' ? undefined : buffer);
}

function getIndexHtmlBuffer() {
  const stat = fs.statSync(INDEX_HTML_PATH);
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const envKey = `${supabaseUrl}|${supabaseAnonKey}`;

  if (indexCache.mtimeMs !== stat.mtimeMs || indexCache.envKey !== envKey || !indexCache.raw) {
    let html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    if (supabaseUrl && supabaseAnonKey) {
      try {
        const parsed = new URL(supabaseUrl);
        if (parsed.protocol === 'https:') {
          const config = JSON.stringify({ url: supabaseUrl, anonKey: supabaseAnonKey }).replace(/</g, '\\u003c');
          html = html.replace(
            /window\.ATOLYE_SUPABASE_CONFIG\s*=\s*\{[^<]*?\};/,
            `window.ATOLYE_SUPABASE_CONFIG = ${config};`
          );
        }
      } catch (err) {
        console.warn('Invalid SUPABASE_URL ignored:', err.message);
      }
    }
    const raw = Buffer.from(html, 'utf8');
    indexCache = { mtimeMs: stat.mtimeMs, envKey, raw, gzip: zlib.gzipSync(raw) };
  }
  return indexCache;
}

function sendIndexHtml(req, res) {
  try {
    const entry = getIndexHtmlBuffer();
    sendBuffer(req, res, entry.raw, 'text/html; charset=utf-8', {
      cacheControl: 'no-store',
      gzipBuffer: entry.gzip
    });
  } catch (err) {
    console.error('Failed to serve index.html:', err.message);
    res.status(500).type('text').send('Sunucu hatası');
  }
}

const COMPRESSIBLE_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

// Gzip compression for compressible static text assets in dist/
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.path === '/' || req.path === '/index.html') return next();
  const ext = path.extname(req.path).toLowerCase();
  const contentType = COMPRESSIBLE_TYPES[ext];
  if (!contentType) return next();

  const resolved = path.resolve(DIST_DIR, '.' + req.path);
  if (!resolved.startsWith(DIST_DIR + path.sep)) return next();

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) return next();
    fs.readFile(resolved, (readErr, buf) => {
      if (readErr) return next();
      const cacheControl = path.basename(resolved) === 'sw.js' ? 'no-cache' : null;
      sendBuffer(req, res, buf, contentType, { cacheControl });
    });
  });
});

// Serve index.html explicitly for root path (before static to avoid directory listing)
app.get('/', (req, res) => {
  sendIndexHtml(req, res);
});

// Serve static files (skip default index.html so sendIndexHtml handles it)
app.use(express.static(DIST_DIR, { index: false }));

// ---------- Admin auth endpoints (for local/preview mode when Supabase is not configured) ----------
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ADMIN_RATE_WINDOW_MS = 5 * 60 * 1000;
const ADMIN_MAX_FAILED_ATTEMPTS = 10;

// Strictly one single authorized admin account is allowed.
const DEFAULT_SINGLE_ADMIN_USERNAME = 'admin07onur';
// In-memory credential hash (claimed via one-time setup only when ADMIN_PASSCODE is unset)
let claimedAdminCredential = null; // { usernameNormalized: string, usernameDisplay: string, salt: Buffer, hash: Buffer }
// In-memory Bearer tokens: token -> { expiresAt: number, username: string }
const adminSessions = new Map();
// Simple per-IP failed login rate limiter
const adminFailedAttempts = new Map();

function getEnvAdminUsername() {
  return String(process.env.ADMIN_USERNAME || '').trim();
}

function getEnvAdminPasscode() {
  return String(process.env.ADMIN_PASSCODE || '').trim();
}

function getSingleAdminUsername() {
  return getEnvAdminUsername() || DEFAULT_SINGLE_ADMIN_USERNAME;
}

function normalizeAdminUsername(raw) {
  return String(raw || '').trim().toLowerCase();
}

function safeHashEqual(aStr, bStr) {
  const a = crypto.createHash('sha256').update(String(aStr)).digest();
  const b = crypto.createHash('sha256').update(String(bStr)).digest();
  return crypto.timingSafeEqual(a, b);
}

function hashAdminPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return { salt, hash };
}

function verifyAdminCredentials(username, password) {
  const cleanUser = normalizeAdminUsername(username);
  if (!cleanUser || !password) return false;
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    const expectedUser = normalizeAdminUsername(getSingleAdminUsername());
    if (!safeHashEqual(cleanUser, expectedUser)) return false;
    return safeHashEqual(String(password), envPass);
  }
  if (!claimedAdminCredential) return false;
  if (!safeHashEqual(cleanUser, claimedAdminCredential.usernameNormalized)) return false;
  const candidate = crypto.scryptSync(String(password), claimedAdminCredential.salt, 64);
  return candidate.length === claimedAdminCredential.hash.length &&
    crypto.timingSafeEqual(candidate, claimedAdminCredential.hash);
}

function pruneAdminSessions() {
  const now = Date.now();
  for (const [token, info] of adminSessions.entries()) {
    if (!info || info.expiresAt <= now) adminSessions.delete(token);
  }
}

function getBearerToken(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function isValidAdminSession(req) {
  pruneAdminSessions();
  const token = getBearerToken(req);
  if (!token) return false;
  const info = adminSessions.get(token);
  return Boolean(info && info.expiresAt > Date.now());
}

function isAdminRateLimited(ip) {
  const now = Date.now();
  const entry = adminFailedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    adminFailedAttempts.delete(ip);
    return false;
  }
  return entry.count >= ADMIN_MAX_FAILED_ATTEMPTS;
}

function recordAdminFailure(ip) {
  const now = Date.now();
  const entry = adminFailedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    adminFailedAttempts.set(ip, { count: 1, resetAt: now + ADMIN_RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function createAdminSessionToken(username) {
  pruneAdminSessions();
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, { expiresAt: Date.now() + ADMIN_SESSION_TTL_MS, username: String(username || DEFAULT_SINGLE_ADMIN_USERNAME) });
  return token;
}

const adminJson = express.json({ limit: '16kb' });

app.get('/api/admin/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const configured = Boolean(getEnvAdminPasscode() || claimedAdminCredential);
  const authenticated = isValidAdminSession(req);
  res.json({
    mode: 'local',
    configured,
    authenticated,
    requiresUsername: true,
    singleAccount: true,
    source: getEnvAdminPasscode() ? 'env' : (claimedAdminCredential ? 'setup' : 'none')
  });
});

app.post('/api/admin/setup', adminJson, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (getEnvAdminPasscode()) {
    return res.status(409).json({ error: 'Tek yetkili hesap sunucu ortamında zaten tanımlı.' });
  }
  if (claimedAdminCredential) {
    return res.status(409).json({ error: 'Tek yetkili hesap zaten oluşturuldu. İkinci bir yetkili hesap eklenemez.' });
  }
  const usernameDisplay = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const usernameNormalized = normalizeAdminUsername(usernameDisplay);
  if (usernameDisplay.length < 3 || usernameDisplay.length > 64 || !/^[\p{L}\p{N}_.-]+$/u.test(usernameDisplay)) {
    return res.status(400).json({ error: 'Kullanıcı adı 3-64 karakter olmalı; harf, rakam, _, . veya - içerebilir.' });
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Yönetici şifresi 8 ile 128 karakter arasında olmalıdır.' });
  }
  const { salt, hash } = hashAdminPassword(password);
  claimedAdminCredential = { usernameNormalized, usernameDisplay, salt, hash };
  const token = createAdminSessionToken(usernameDisplay);
  return res.status(201).json({ ok: true, token, adminUsername: usernameDisplay, expiresInMs: ADMIN_SESSION_TTL_MS });
});

app.post('/api/admin/login', adminJson, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (isAdminRateLimited(ip)) {
    return res.status(429).json({ error: 'Çok fazla başarısız deneme. Lütfen birkaç dakika sonra tekrar deneyin.' });
  }
  const configured = Boolean(getEnvAdminPasscode() || claimedAdminCredential);
  if (!configured) {
    return res.status(409).json({ error: 'Yetkili hesap henüz oluşturulmadı.', needsSetup: true });
  }
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password || !verifyAdminCredentials(username, password)) {
    recordAdminFailure(ip);
    return res.status(401).json({ error: 'Kullanıcı adı veya yönetici şifresi hatalı.' });
  }
  adminFailedAttempts.delete(ip);
  const displayName = getEnvAdminPasscode() ? getSingleAdminUsername() : claimedAdminCredential.usernameDisplay;
  const token = createAdminSessionToken(displayName);
  return res.json({ ok: true, token, adminUsername: displayName, expiresInMs: ADMIN_SESSION_TTL_MS });
});

app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const token = getBearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});


// Fallback to index.html for SPA routing (other routes)
app.get('*', (req, res) => {
  sendIndexHtml(req, res);
});

// Helper: send binary message safely
function sendYjsMessage(room, ws, message) {
  if (ws.readyState !== WebSocket.OPEN) {
    closeYjsConn(room, ws);
    return;
  }
  try {
    ws.send(message, err => {
      if (err) closeYjsConn(room, ws);
    });
  } catch (err) {
    closeYjsConn(room, ws);
  }
}

function getOrCreateYjsRoom(roomName) {
  let room = yjsRooms.get(roomName);
  if (room) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    return room;
  }

  // Evict oldest idle room if room cap is reached
  if (yjsRooms.size >= MAX_YJS_ROOMS) {
    for (const [name, candidate] of yjsRooms.entries()) {
      if (candidate.conns.size === 0) {
        destroyYjsRoom(name);
        break;
      }
    }
  }

  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);

  room = { name: roomName, doc, awareness, conns: new Map(), cleanupTimer: null };

  doc.on('update', (update, origin) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const msg = encoding.toUint8Array(encoder);
    room.conns.forEach((_, client) => {
      if (client !== origin) sendYjsMessage(room, client, msg);
    });
  });

  awareness.on('update', ({ added, updated, removed }, origin) => {
    const changedClients = added.concat(updated, removed);
    if (origin && room.conns.has(origin)) {
      const controlled = room.conns.get(origin);
      added.forEach(id => controlled.add(id));
      removed.forEach(id => controlled.delete(id));
    }
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_AWARENESS);
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients));
    const msg = encoding.toUint8Array(encoder);
    room.conns.forEach((_, client) => {
      if (client !== origin) sendYjsMessage(room, client, msg);
    });
  });

  yjsRooms.set(roomName, room);
  return room;
}

function destroyYjsRoom(roomName) {
  const room = yjsRooms.get(roomName);
  if (!room) return;
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
  try {
    room.awareness.destroy();
    room.doc.destroy();
  } catch (err) {
    // ignore teardown errors
  }
  yjsRooms.delete(roomName);
}

function closeYjsConn(room, ws) {
  if (!room.conns.has(ws)) return;
  const controlled = room.conns.get(ws);
  room.conns.delete(ws);
  if (controlled && controlled.size > 0) {
    awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(controlled), null);
  }
  if (room.conns.size === 0 && room.name) {
    room.cleanupTimer = setTimeout(() => destroyYjsRoom(room.name), ROOM_IDLE_TTL_MS);
    if (typeof room.cleanupTimer.unref === 'function') room.cleanupTimer.unref();
  }
}

function sanitizeRoomName(pathname) {
  const stripped = pathname.replace(/^\/yjs\/?/, '');
  let decoded = stripped;
  try {
    decoded = decodeURIComponent(stripped);
  } catch (err) {
    decoded = stripped;
  }
  const clean = decoded.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 128);
  return clean || 'default';
}

function setupYjsConnection(ws, roomName) {
  ws.binaryType = 'arraybuffer';
  ws.isAlive = true;

  const room = getOrCreateYjsRoom(roomName);
  room.conns.set(ws, new Set());

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data) => {
    try {
      const uint8 = data instanceof Uint8Array
        ? data
        : new Uint8Array(data instanceof ArrayBuffer ? data : Buffer.from(data));
      const decoder = decoding.createDecoder(uint8);
      const encoder = encoding.createEncoder();
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MSG_SYNC) {
        encoding.writeVarUint(encoder, MSG_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, room.doc, ws);
        if (encoding.length(encoder) > 1) {
          sendYjsMessage(room, ws, encoding.toUint8Array(encoder));
        }
      } else if (messageType === MSG_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), ws);
      }
    } catch (err) {
      console.warn('Yjs message error:', err.message);
    }
  });

  ws.on('close', () => closeYjsConn(room, ws, roomName));
  ws.on('error', () => closeYjsConn(room, ws, roomName));

  // Initial sync step 1
  const syncEncoder = encoding.createEncoder();
  encoding.writeVarUint(syncEncoder, MSG_SYNC);
  syncProtocol.writeSyncStep1(syncEncoder, room.doc);
  sendYjsMessage(room, ws, encoding.toUint8Array(syncEncoder));

  // Send existing awareness states if present
  const awarenessStates = room.awareness.getStates();
  if (awarenessStates.size > 0) {
    const awEncoder = encoding.createEncoder();
    encoding.writeVarUint(awEncoder, MSG_AWARENESS);
    encoding.writeVarUint8Array(
      awEncoder,
      awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys()))
    );
    sendYjsMessage(room, ws, encoding.toUint8Array(awEncoder));
  }
}

// Route HTTP upgrades: /yjs/* -> Yjs sync server, others -> WebRTC signaling
server.on('upgrade', (req, socket, head) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch (err) {
    socket.destroy();
    return;
  }

  if (pathname === '/yjs' || pathname.startsWith('/yjs/')) {
    const roomName = sanitizeRoomName(pathname);
    yjsWss.handleUpgrade(req, socket, head, (ws) => {
      setupYjsConnection(ws, roomName);
    });
    return;
  }

  if (pathname === '/voice' || pathname.startsWith('/voice/')) {
    const roomName = sanitizeRoomName(pathname.replace(/^\/voice\/?/, ''));
    voiceWss.handleUpgrade(req, socket, head, (ws) => {
      setupVoiceConnection(ws, roomName);
    });
    return;
  }

  signalingWss.handleUpgrade(req, socket, head, (ws) => {
    signalingWss.emit('connection', ws, req);
  });
});

function broadcastVoicePresence(roomName) {
  const room = voiceRooms.get(roomName);
  if (!room) return;
  const participants = [];
  room.forEach(info => {
    if (info && info.joined && info.userId && info.peerId) {
      participants.push({
        peerId: info.peerId,
        userId: info.userId,
        muted: !!info.muted,
        speaking: !info.muted && !!info.speaking,
        ts: info.ts || Date.now()
      });
    }
  });
  const payload = JSON.stringify({ type: 'presence', participants });
  room.forEach((_, client) => {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(payload); } catch (err) { /* ignore */ }
    }
  });
}

function setupVoiceConnection(ws, initialRoom) {
  ws.isAlive = true;
  let roomName = initialRoom || 'default';
  if (!voiceRooms.has(roomName)) voiceRooms.set(roomName, new Map());
  const state = { peerId: null, userId: null, joined: false, muted: false, speaking: false, ts: Date.now() };
  voiceRooms.get(roomName).set(ws, state);

  const sendPresenceToOne = () => {
    const room = voiceRooms.get(roomName);
    if (!room || ws.readyState !== WebSocket.OPEN) return;
    const participants = [];
    room.forEach(info => {
      if (info && info.joined && info.userId && info.peerId) {
        participants.push({
          peerId: info.peerId,
          userId: info.userId,
          muted: !!info.muted,
          speaking: !info.muted && !!info.speaking,
          ts: info.ts || Date.now()
        });
      }
    });
    try { ws.send(JSON.stringify({ type: 'presence', participants })); } catch (err) { /* ignore */ }
  };

  sendPresenceToOne();
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    try {
      const msg = JSON.parse(raw);
      if (!msg || typeof msg !== 'object') return;
      const room = voiceRooms.get(roomName);
      if (!room) return;

      if (msg.type === 'observe') {
        if (typeof msg.peerId === 'string') state.peerId = msg.peerId.slice(0, 128);
        if (typeof msg.userId === 'string') state.userId = msg.userId.slice(0, 128);
        sendPresenceToOne();
      } else if (msg.type === 'join') {
        if (typeof msg.peerId === 'string') state.peerId = msg.peerId.slice(0, 128);
        if (typeof msg.userId === 'string') state.userId = msg.userId.slice(0, 128);
        state.joined = true;
        state.muted = !!msg.muted;
        state.speaking = !state.muted && !!msg.speaking;
        state.ts = Date.now();
        broadcastVoicePresence(roomName);
      } else if (msg.type === 'state' && state.joined) {
        state.muted = !!msg.muted;
        state.speaking = !state.muted && !!msg.speaking;
        state.ts = Date.now();
        broadcastVoicePresence(roomName);
      } else if (msg.type === 'leave') {
        if (state.joined) {
          state.joined = false;
          state.muted = false;
          state.speaking = false;
          broadcastVoicePresence(roomName);
        }
      } else if (msg.type === 'signal' && typeof msg.to === 'string') {
        const out = JSON.stringify({
          type: 'signal',
          from: state.peerId || msg.from,
          to: msg.to,
          kind: msg.kind,
          sdp: msg.sdp,
          cand: msg.cand
        });
        room.forEach((info, client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN && info.peerId === msg.to) {
            try { client.send(out); } catch (err) { /* ignore */ }
          }
        });
      }
    } catch (err) {
      console.warn('Voice WebSocket message error:', err.message);
    }
  });

  const cleanup = () => {
    const room = voiceRooms.get(roomName);
    if (!room || !room.has(ws)) return;
    const wasJoined = state.joined;
    room.delete(ws);
    if (room.size === 0) voiceRooms.delete(roomName);
    else if (wasJoined) broadcastVoicePresence(roomName);
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}

// WebSocket signaling for WebRTC
signalingWss.on('connection', (ws) => {
  ws.isAlive = true;
  signalingClients.add(ws);

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      const payload = JSON.stringify(data);

      signalingClients.forEach(client => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      });
    } catch (err) {
      console.error('WebSocket message error:', err.message);
    }
  });

  ws.on('close', () => {
    signalingClients.delete(ws);
  });

  ws.on('error', () => {
    signalingClients.delete(ws);
  });
});

// Heartbeat to drop stale sockets
const heartbeat = setInterval(() => {
  [signalingWss, yjsWss, voiceWss].forEach(wss => {
    wss.clients.forEach(ws => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      try { ws.ping(); } catch (err) { /* ignore */ }
    });
  });
}, 30000);
if (typeof heartbeat.unref === 'function') heartbeat.unref();

server.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎮 Oyun Atölyesi sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  console.log(`📦 Gzip sıkıştırma etkin`);
  console.log(`🤝 Yjs gerçek zamanlı senkronizasyon aktif (/yjs)`);
  console.log(`🔊 WebRTC sesli sohbet signaling aktif`);
});