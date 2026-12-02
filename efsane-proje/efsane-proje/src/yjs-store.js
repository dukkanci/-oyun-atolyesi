// yjs-store.js — yjs veri katmanı ve Firebase anlık yedekleme (sadece online)

/* global Y, YjsClient */

class YjsStore {
  constructor(yjsClient, firebaseDb, meId) {
    this.yjsClient = yjsClient;
    this.firebaseDb = firebaseDb;
    this.meId = meId;
    this.doc = yjsClient.getDoc();

    // Collection Maps
    this.notes = this.doc.getMap('notes');
    this.chat = this.doc.getMap('chat');
    this.updates = this.doc.getMap('updates');
    this.builds = this.doc.getMap('builds');
    this.settings = this.doc.getMap('settings');
    this.lastseen = this.doc.getMap('lastseen');
    this.chatseen = this.doc.getMap('chatseen');
    this.stickers = this.doc.getMap('stickers');
    this.pings = this.doc.getMap('pings');
    this.jobs = this.doc.getMap('jobs');

    // Map name to Map reference for Firebase backup
    this._mapRefs = {
      notes: this.notes,
      chat: this.chat,
      updates: this.updates,
      builds: this.builds,
      settings: this.settings,
      lastseen: this.lastseen,
      chatseen: this.chatseen,
      stickers: this.stickers,
      pings: this.pings,
      jobs: this.jobs
    };
  }

  // Map accessors
  getNotesMap() { return this.notes; }
  getChatMap() { return this.chat; }
  getUpdatesMap() { return this.updates; }
  getBuildsMap() { return this.builds; }
  getSettingsMap() { return this.settings; }
  getLastseenMap() { return this.lastseen; }
  getChatseenMap() { return this.chatseen; }
  getStickersMap() { return this.stickers; }
  getPingsMap() { return this.pings; }
  getJobsMap() { return this.jobs; }

  // Observer helper
  observeMap(map, callback) {
    const handler = (event) => {
      // event: { keysChanged: Set, target: map }
      for (const key of event.keysChanged) {
        const value = map.get(key);
        callback(key, value, event);
      }
    };
    map.observe(handler);
    return () => map.unobserve(handler); // Return unsubscribe function
  }

  // ========== Y.Map ↔ Plain Object Conversion Helpers ==========

  yMapToObject(yMap) {
    if (!yMap) return null;
    const obj = {};
    for (const [key, value] of yMap.entries()) {
      obj[key] = this._yValueToPlain(value);
    }
    return obj;
  }

  _yValueToPlain(value) {
    if (value === null || value === undefined) return value;

    // Y.Map
    if (value instanceof Y.Map) {
      return this.yMapToObject(value);
    }

    // Y.Text
    if (value instanceof Y.Text) {
      return value.toString();
    }

    // Y.Array
    if (value instanceof Y.Array) {
      return value.map(v => this._yValueToPlain(v));
    }

    // Y.XmlFragment (TipTap)
    if (value && typeof value.toJSON === 'function' && value.constructor.name === 'XmlFragment') {
      return value.toJSON();
    }

    // Primitive values
    return value;
  }

  objectToYMap(obj, yMap) {
    if (!obj || !yMap) return;
    for (const [key, value] of Object.entries(obj)) {
      this._setYMapValue(yMap, key, value);
    }
  }

  _setYMapValue(yMap, key, value) {
    if (value === null || value === undefined) {
      yMap.delete(key);
      return;
    }

    // Plain object → Y.Map
    if (typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      let nestedMap = yMap.get(key);
      if (!(nestedMap instanceof Y.Map)) {
        nestedMap = new Y.Map();
        yMap.set(key, nestedMap);
      }
      this.objectToYMap(value, nestedMap);
      return;
    }

    // Array → Y.Array
    if (Array.isArray(value)) {
      let yArray = yMap.get(key);
      if (!(yArray instanceof Y.Array)) {
        yArray = new Y.Array();
        yMap.set(key, yArray);
      }
      // Clear and rebuild
      yArray.delete(0, yArray.length);
      for (const item of value) {
        if (item && typeof item === 'object') {
          const nestedMap = new Y.Map();
          this.objectToYMap(item, nestedMap);
          yArray.push([nestedMap]);
        } else {
          yArray.push([item]);
        }
      }
      return;
    }

    // String → Y.Text (for rich text content)
    if (typeof value === 'string' && (key === 'body' || key === 't')) {
      let yText = yMap.get(key);
      if (!(yText instanceof Y.Text)) {
        yText = new Y.Text();
        yMap.set(key, yText);
      }
      yText.delete(0, yText.length);
      yText.insert(0, value);
      return;
    }

    // Primitive values
    yMap.set(key, value);
  }

  applyPatchToYMap(yMap, patch) {
    if (!yMap || !patch) return;
    for (const [key, value] of Object.entries(patch)) {
      this._setYMapValue(yMap, key, value);
    }
  }

  // ========== CRUD Methods ==========

  // Notes
  createNote(data) {
    const id = 'note_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const now = Date.now();
    const noteData = {
      id,
      title: new Y.Text(data.title || ''),
      body: data.body ? (() => { const yf = new Y.XmlFragment(); yf.insert(0, [Y.XmlFragment.fromJSON(data.body)]); return yf; })() : new Y.XmlFragment(),
      kind: data.kind || 'fikir',
      status: data.status || 'acik',
      author: data.author || this.meId,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
      updatedBy: data.updatedBy || this.meId,
      replies: new Y.Array((data.replies || []).map(r => {
        const m = new Y.Map();
        this.objectToYMap(r, m);
        return m;
      })),
      images: new Y.Array(data.images || []),
      videos: new Y.Array(data.videos || []),
      doneAt: data.doneAt || null,
      starred: new Y.Map(),
      votes: new Y.Map(),
      rvotes: new Y.Map(),
      working: new Y.Map()
    };

    // Convert to Y.Map and set
    const yNote = new Y.Map();
    this.objectToYMap(noteData, yNote);
    // Special handling for Y.Text and Y.XmlFragment
    if (data.title) yNote.set('title', new Y.Text(data.title));
    if (data.body) {
      const yf = new Y.XmlFragment();
      yf.insert(0, [Y.XmlFragment.fromJSON(data.body)]);
      yNote.set('body', yf);
    }
    // Arrays
    const repliesArr = new Y.Array();
    for (const r of data.replies || []) {
      const m = new Y.Map();
      this.objectToYMap(r, m);
      repliesArr.push([m]);
    }
    yNote.set('replies', repliesArr);

    const imagesArr = new Y.Array();
    for (const img of data.images || []) imagesArr.push([img]);
    yNote.set('images', imagesArr);

    const videosArr = new Y.Array();
    for (const vid of data.videos || []) videosArr.push([vid]);
    yNote.set('videos', videosArr);

    const starredMap = new Y.Map();
    for (const [k, v] of Object.entries(data.starred || {})) {
      const m = new Y.Map();
      this.objectToYMap(v, m);
      starredMap.set(k, m);
    }
    yNote.set('starred', starredMap);

    const votesMap = new Y.Map();
    for (const [k, v] of Object.entries(data.votes || {})) {
      const m = new Y.Map();
      this.objectToYMap(v, m);
      votesMap.set(k, m);
    }
    yNote.set('votes', votesMap);

    const rvotesMap = new Y.Map();
    for (const [k, v] of Object.entries(data.rvotes || {})) {
      const innerMap = new Y.Map();
      for (const [ik, iv] of Object.entries(v)) {
        const m = new Y.Map();
        this.objectToYMap(iv, m);
        innerMap.set(ik, m);
      }
      rvotesMap.set(k, innerMap);
    }
    yNote.set('rvotes', rvotesMap);

    const workingMap = new Y.Map();
    for (const [k, v] of Object.entries(data.working || {})) {
      const m = new Y.Map();
      this.objectToYMap(v, m);
      workingMap.set(k, m);
    }
    yNote.set('working', workingMap);

    this.notes.set(id, yNote);
    return id;
  }

  updateNote(id, patch) {
    const note = this.notes.get(id);
    if (note) {
      this.applyPatchToYMap(note, patch);
    }
  }

  deleteNote(id) {
    this.notes.delete(id);
  }

  observeNotes(callback) {
    return this.observeMap(this.notes, (key, value) => callback(key, value ? this.yMapToObject(value) : null));
  }

  // Chat
  createMessage(data) {
    const id = 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const now = Date.now();
    const msgData = {
      id,
      a: data.a || this.meId,
      t: new Y.Text(data.t || ''),
      at: data.at || now,
      imgs: new Y.Array(data.imgs || []),
      files: new Y.Array((data.files || []).map(f => {
        const m = new Y.Map();
        this.objectToYMap(f, m);
        return m;
      })),
      re: data.re || null,
      editedAt: data.editedAt || null,
      voice: data.voice ? (() => { const m = new Y.Map(); this.objectToYMap(data.voice, m); return m; })() : null,
      sticker: data.sticker || null,
      cst: data.cst ? (() => { const m = new Y.Map(); this.objectToYMap(data.cst, m); return m; })() : null,
      poll: data.poll ? (() => { const m = new Y.Map(); this.objectToYMap(data.poll, m); return m; })() : null,
      pv: new Y.Map()
    };

    const yMsg = new Y.Map();
    this.objectToYMap(msgData, yMsg);
    // Special handling
    if (data.t) yMsg.set('t', new Y.Text(data.t));
    if (data.imgs) {
      const arr = new Y.Array();
      for (const img of data.imgs) arr.push([img]);
      yMsg.set('imgs', arr);
    }
    if (data.files) {
      const arr = new Y.Array();
      for (const f of data.files) {
        const m = new Y.Map();
        this.objectToYMap(f, m);
        arr.push([m]);
      }
      yMsg.set('files', arr);
    }
    if (data.pv) {
      const pvMap = new Y.Map();
      for (const [k, v] of Object.entries(data.pv)) pvMap.set(k, v);
      yMsg.set('pv', pvMap);
    }

    this.chat.set(id, yMsg);
    return id;
  }

  updateMessage(id, patch) {
    const msg = this.chat.get(id);
    if (msg) {
      this.applyPatchToYMap(msg, patch);
    }
  }

  deleteMessage(id) {
    this.chat.delete(id);
  }

  observeChat(callback) {
    return this.observeMap(this.chat, (key, value) => callback(key, value ? this.yMapToObject(value) : null));
  }

  // Updates
  createUpdate(data) {
    const id = 'upd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const yUpdate = new Y.Map();
    this.objectToYMap({ ...data, id }, yUpdate);
    this.updates.set(id, yUpdate);
    return id;
  }

  updateUpdate(id, patch) {
    const upd = this.updates.get(id);
    if (upd) this.applyPatchToYMap(upd, patch);
  }

  deleteUpdate(id) {
    this.updates.delete(id);
  }

  observeUpdates(callback) {
    return this.observeMap(this.updates, (key, value) => callback(key, value ? this.yMapToObject(value) : null));
  }

  // Builds
  createBuild(data) {
    const id = 'bld_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const yBuild = new Y.Map();
    this.objectToYMap({ ...data, id }, yBuild);
    this.builds.set(id, yBuild);
    return id;
  }

  deleteBuild(id) {
    this.builds.delete(id);
  }

  observeBuilds(callback) {
    return this.observeMap(this.builds, (key, value) => callback(key, value ? this.yMapToObject(value) : null));
  }

  // Settings
  updateSettings(patch) {
    this.applyPatchToYMap(this.settings, patch);
  }

  observeSettings(callback) {
    return this.observeMap(this.settings, (key, value) => callback(key, value ? this.yMapToObject(value) : null));
  }

  // ========== Firebase Anlık Yedekleme Hook ==========

  init() {
    // Firebase anlık yedekleme: her afterTransaction'da değişen verileri yaz
    this.doc.on('afterTransaction', (txn) => {
      // txn.changed: Map<Map, Set<string>> - değişen Map'ler ve key'ler
      for (const [map, keys] of txn.changed) {
        // Find which collection this map belongs to
        let mapName = null;
        for (const [name, ref] of Object.entries(this._mapRefs)) {
          if (ref === map) {
            mapName = name;
            break;
          }
        }
        if (!mapName) continue;

        for (const key of keys) {
          const value = map.get(key);
          if (!value) {
            // Deleted - we could handle deletion in Firebase but for now just log
            console.log(`YjsStore: ${mapName}/${key} deleted`);
            continue;
          }

          const data = this.yMapToObject(value);
          if (!data) continue;

          // Add id to data if not present
          if (!data.id) data.id = key;

          // Write to Firebase (ONLINE ONLY - no offline queue)
          this.firebaseDb.collection(mapName).doc(key).set(data, { merge: true })
            .catch(err => {
              console.warn(`Firebase backup failed for ${mapName}/${key}:`, err);
              // Online-only: no offline queue, just log the error
            });
        }
      }
    });

    return Promise.resolve();
  }
}

// Global export
window.YjsStore = YjsStore;