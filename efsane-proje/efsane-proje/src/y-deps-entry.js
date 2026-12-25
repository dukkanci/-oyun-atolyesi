// Entry point for yjs dependencies UMD bundle
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WebsocketProvider } from 'y-websocket';
import * as awarenessProtocol from 'y-protocols/awareness.js';
import * as syncProtocol from 'y-protocols/sync.js';
import * as authProtocol from 'y-protocols/auth.js';
import * as lib0 from 'lib0';

globalThis.Y = Y;
globalThis.YWebsocket = { WebsocketProvider };

// Re-export everything as a single UMD global
export {
  Y,
  IndexeddbPersistence,
  WebsocketProvider,
  awarenessProtocol,
  syncProtocol,
  authProtocol,
  lib0
};