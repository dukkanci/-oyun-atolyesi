const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server for WebRTC signaling
const wss = new WebSocket.Server({ server });

// Store connected clients for signaling
const clients = new Set();

const fs = require('fs');
const DIST_DIR = path.join(__dirname, 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

function sendIndexHtml(res) {
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

  if (supabaseUrl && supabaseAnonKey) {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol === 'https:') {
        const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
        const config = JSON.stringify({ url: supabaseUrl, anonKey: supabaseAnonKey }).replace(/</g, '\\u003c');
        const updated = html.replace(
          /window\.ATOLYE_SUPABASE_CONFIG\s*=\s*\{[^<]*?\};/,
          `window.ATOLYE_SUPABASE_CONFIG = ${config};`
        );
        res.setHeader('Cache-Control', 'no-store');
        res.type('html').send(updated);
        return;
      }
    } catch (err) {
      console.warn('Invalid SUPABASE_URL ignored:', err.message);
    }
  }

  res.sendFile(INDEX_HTML_PATH);
}

// Serve index.html explicitly for root path (before static to avoid directory listing)
app.get('/', (req, res) => {
  sendIndexHtml(res);
});

// Serve static files (skip default index.html so sendIndexHtml handles it)
app.use(express.static(DIST_DIR, { index: false }));

// Fallback to index.html for SPA routing (other routes)
app.get('*', (req, res) => {
  sendIndexHtml(res);
});

// WebSocket signaling for WebRTC
wss.on('connection', (ws, req) => {
  console.log('🔗 New WebSocket connection for signaling');
  clients.add(ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      // Broadcast to all other clients (simple mesh signaling)
      clients.forEach(client => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify(data));
        }
      });
    } catch (err) {
      console.error('WebSocket message error:', err);
    }
  });

  ws.on('close', () => {
    console.log('🔌 WebSocket disconnected');
    clients.delete(ws);
  });

  ws.on('error', (err) => {
    console.error('WebSocket error:', err);
    clients.delete(ws);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎮 Oyun Atölyesi sunucusu http://0.0.0.0:${PORT} adresinde çalışıyor`);
  console.log(`🎤 Sesli komut özelliği etkin`);
  console.log(`🔊 WebRTC sesli sohbet signaling aktif (ws://0.0.0.0:${PORT})`);
});