// yjs-client.js — yjs bağlantı yönetimi (WebSocket + Awareness, sadece online)

/* global Y, YWebsocket */

class YjsClient {
  constructor(workshopId, meId, username, color) {
    this.workshopId = workshopId;
    this.meId = meId;
    this.username = username;
    this.color = color;

    this.doc = new Y.Doc();
    this.wsProvider = null;
    this.awareness = null;
    this.status = 'disconnected';

    // Event emitter pattern
    this.listeners = new Map();
  }

  // Event emitter helpers
  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(handler);
  }

  off(event, handler) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).delete(handler);
    }
  }

  emit(event, ...args) {
    if (this.listeners.has(event)) {
      for (const handler of this.listeners.get(event)) {
        try {
          handler(...args);
        } catch (e) {
          console.error('YjsClient event handler error:', e);
        }
      }
    }
  }

  setStatus(newStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.emit('status', newStatus);
    }
  }

  async connect() {
    if (this.wsProvider) {
      return; // Already connected
    }

    // Check if WebSocket provider is available
    if (typeof YWebsocket === 'undefined' || !YWebsocket.WebsocketProvider) {
      this.setStatus('error');
      throw new Error('WebSocket provider (y-websocket) yüklenemedi. Gerçek zamanlı işbirlik için y-websocket paketi gerekli.');
    }

    this.setStatus('connecting');

    try {
      // WebSocket provider for real-time sync (same-origin by default, overridable via window.ATOLYE_WS_URL)
      const WebsocketProvider = YWebsocket.WebsocketProvider;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const defaultWsUrl = `${protocol}//${window.location.host}/yjs`;
      const wsUrl = (window.ATOLYE_WS_URL && String(window.ATOLYE_WS_URL).trim()) || defaultWsUrl;
      this.wsProvider = new WebsocketProvider(
        wsUrl,
        `workshop-${this.workshopId}`,
        this.doc,
        { connect: true }
      );

      this.awareness = this.wsProvider.awareness;

      // Set local awareness state (user info for cursor/selection sharing)
      this.awareness.setLocalState({
        user: {
          id: this.meId,
          name: this.username,
          color: this.color
        },
        cursor: null
      });

      // Status events: connecting, connected, disconnected, synced
      this.wsProvider.on('status', (event) => {
        const status = event.status; // 'connecting' | 'connected' | 'disconnected'
        this.setStatus(status);
      });

      // Sync events: true when synced with server, false when not
      this.wsProvider.on('sync', (isSynced) => {
        this.setStatus(isSynced ? 'synced' : 'connected');
        this.emit('sync', isSynced);
      });

      // Awareness change events (other users joining/leaving, cursor updates)
      this.awareness.on('change', () => {
        this.emit('awareness-change', this.awareness.getStates());
      });

      // Wait for initial connection
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('WebSocket bağlantı zaman aşımı. Sunucuya bağlanılamıyor.'));
        }, 10000);

        const onStatus = (status) => {
          if (status === 'connected' || status === 'synced') {
            clearTimeout(timeout);
            this.wsProvider.off('status', onStatus);
            resolve();
          } else if (status === 'disconnected') {
            // Don't reject immediately, might reconnect
          }
        };

        this.wsProvider.on('status', onStatus);
      });

    } catch (error) {
      this.setStatus('error');
      this.emit('error', error);
      throw error;
    }
  }

  disconnect() {
    if (this.wsProvider) {
      try {
        this.wsProvider.disconnect();
        this.wsProvider.destroy();
      } catch (e) {
        console.warn('WebSocket provider destroy error:', e);
      }
      this.wsProvider = null;
    }

    if (this.doc) {
      try {
        this.doc.destroy();
      } catch (e) {
        console.warn('Y.Doc destroy error:', e);
      }
    }

    this.awareness = null;
    this.setStatus('disconnected');
  }

  getDoc() {
    return this.doc;
  }

  getAwareness() {
    return this.awareness;
  }
}

// Global export
window.YjsClient = YjsClient;