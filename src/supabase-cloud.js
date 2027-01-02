// Supabase-backed implementation of the app's small claude.* compatibility API.
(function() {
  'use strict';

  const isDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const config = window.ATOLYE_SUPABASE_CONFIG || {};

  if (isDev || !config.url || !config.anonKey) {
    window.supabaseBackendReady = Promise.resolve();
    window.oyunAtolyesiBackend = 'local';
    return;
  }

  function createError(error) {
    const wrapped = new Error(error.message || 'Supabase request failed.');
    wrapped.code = error.code || 'supabase_error';
    return wrapped;
  }

  function assertResult(result) {
    if (result.error) throw createError(result.error);
    return result.data;
  }

  function clone(data) {
    return data == null ? data : JSON.parse(JSON.stringify(data));
  }

  function currentWorkshopId() {
    return localStorage.getItem('atolye-current-workshop');
  }

  function makeDocSnapshot(id, row) {
    const data = row ? clone(row.data) : null;
    return {
      id: id,
      exists: !!row,
      data: function() { return data; }
    };
  }

  async function init() {
    if (!config.url || !config.anonKey) {
      throw new Error('Supabase yapılandırması eksik. GitHub Actions Variables içinde SUPABASE_URL ve SUPABASE_ANON_KEY tanımlanmalı.');
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('Supabase istemcisi yüklenemedi. CDN bağlantısını kontrol edin.');
    }

    const client = window.supabase.createClient(config.url, config.anonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: false,
        persistSession: true
      },
      realtime: { params: { eventsPerSecond: 10 } }
    });

    let sessionResult = await client.auth.getSession();
    let session = assertResult(sessionResult).session;
    if (!session) {
      sessionResult = await client.auth.signInAnonymously();
      session = assertResult(sessionResult).session;
    }
    if (!session || !session.user) {
      throw new Error('Supabase anonim oturumu başlatılamadı. Authentication ayarlarında Anonymous Sign-Ins etkin olmalı.');
    }
    const legacyUserId = localStorage.getItem('atolye-meid');

    async function queryRows(collectionName, docId) {
      if (collectionName === 'workshops' && !docId) {
        const result = await client.rpc('list_public_workshops');
        return (assertResult(result) || []).map(workshop => ({
          doc_id: workshop.workshop_id,
          data: {
            id: workshop.workshop_id,
            game: workshop.game,
            createdAt: workshop.created_at_ms,
            memberCount: workshop.member_count,
            maxMembers: workshop.max_members,
            isCreator: workshop.is_creator,
            isMember: workshop.is_member
          }
        }));
      }

      let query = client.from('app_documents')
        .select('doc_id,data')
        .eq('collection_name', collectionName);

      if (collectionName === 'workshops') {
        if (docId) query = query.eq('doc_id', docId);
      } else {
        const workshopId = currentWorkshopId();
        if (!workshopId) return [];
        query = query.eq('workshop_id', workshopId);
        if (docId) query = query.eq('doc_id', docId);
      }

      const result = await query;
      return assertResult(result) || [];
    }

    function rowFor(collectionName, id, data) {
      const workshopId = collectionName === 'workshops' ? id : currentWorkshopId();
      if (!workshopId) {
        throw new Error('Önce bir atölye açmalısınız.');
      }
      return {
        collection_name: collectionName,
        workshop_id: workshopId,
        doc_id: id,
        data: Object.assign({}, clone(data), { id: id }),
        updated_at: new Date().toISOString()
      };
    }

    async function writeRow(row) {
      const result = await client.from('app_documents')
        .upsert(row, { onConflict: 'collection_name,workshop_id,doc_id' });
      assertResult(result);
    }

    async function createWorkshop(id, data) {
      const result = await client.rpc('create_workshop', {
        target_workshop_id: id,
        workshop_data: clone(data)
      });
      return assertResult(result);
    }

    async function refreshCollection(collection, onNext, onError, active) {
      try {
        const rows = await queryRows(collection.name);
        if (!active.value) return;
        let docs = rows.map(row => ({ id: row.doc_id, data: function() { return clone(row.data); }, exists: true }));
        for (const [field, filter] of Object.entries(collection.filters)) {
          if (filter.op !== '==') throw new Error('Desteklenmeyen sorgu işleci: ' + filter.op);
          docs = docs.filter(doc => doc.data()[field] === filter.value);
        }
        if (collection.sort) {
          const { field, dir } = collection.sort;
          docs.sort((a, b) => {
            const av = a.data()[field], bv = b.data()[field];
            if (av === bv) return 0;
            return (av < bv ? -1 : 1) * (dir === 'asc' ? 1 : -1);
          });
        }
        if (collection.maxItems != null) docs = docs.slice(0, collection.maxItems);
        onNext({ docs: docs, empty: docs.length === 0 });
      } catch (error) {
        if (active.value && onError) onError(error);
      }
    }

    class CollectionRef {
      constructor(name) {
        this.name = name;
        this.filters = {};
        this.sort = null;
        this.maxItems = null;
      }

      doc(id) {
        return new DocRef(this.name, id);
      }

      where(field, op, value) {
        this.filters[field] = { op: op, value: value };
        return this;
      }

      orderBy(field, dir) {
        this.sort = { field: field, dir: dir || 'asc' };
        return this;
      }

      limit(count) {
        this.maxItems = count;
        return this;
      }

      async get() {
        const rows = await queryRows(this.name);
        let docs = rows.map(row => ({ id: row.doc_id, data: function() { return clone(row.data); }, exists: true }));
        for (const [field, filter] of Object.entries(this.filters)) {
          if (filter.op !== '==') throw new Error('Desteklenmeyen sorgu işleci: ' + filter.op);
          docs = docs.filter(doc => doc.data()[field] === filter.value);
        }
        if (this.sort) {
          const { field, dir } = this.sort;
          docs.sort((a, b) => {
            const av = a.data()[field], bv = b.data()[field];
            if (av === bv) return 0;
            return (av < bv ? -1 : 1) * (dir === 'asc' ? 1 : -1);
          });
        }
        if (this.maxItems != null) docs = docs.slice(0, this.maxItems);
        return { docs: docs, empty: docs.length === 0 };
      }

      async add(data) {
        const id = crypto.randomUUID();
        const now = Date.now();
        const row = rowFor(this.name, id, Object.assign({ createdAt: now, updatedAt: now }, data));
        const result = await client.from('app_documents').insert(row).select('doc_id').single();
        assertResult(result);
        return { id: id };
      }

      onSnapshot(onNext, onError) {
        const active = { value: true };
        const isWorkshopDirectory = this.name === 'workshops';
        const channel = client.channel('documents:' + this.name + ':' + crypto.randomUUID())
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: isWorkshopDirectory ? 'workshop_lobbies' : 'app_documents',
            ...(isWorkshopDirectory ? {} : { filter: 'collection_name=eq.' + this.name })
          }, () => refreshCollection(this, onNext, onError, active))
          .subscribe(status => {
            if (status === 'SUBSCRIBED') refreshCollection(this, onNext, onError, active);
            else if (['CHANNEL_ERROR', 'TIMED_OUT'].includes(status) && onError) onError(new Error('Supabase Realtime bağlantısı kurulamadı.'));
          });
        refreshCollection(this, onNext, onError, active);
        return function() {
          active.value = false;
          client.removeChannel(channel);
        };
      }
    }

    class DocRef {
      constructor(collectionName, id) {
        this.collectionName = collectionName;
        this.id = id;
      }

      async get() {
        const rows = await queryRows(this.collectionName, this.id);
        return makeDocSnapshot(this.id, rows[0]);
      }

      async set(data) {
        await writeRow(rowFor(this.collectionName, this.id, data));
      }

      async update(patch) {
        const existing = await this.get();
        if (!existing.exists) throw new Error('Güncellenecek kayıt bulunamadı: ' + this.id);
        const row = rowFor(this.collectionName, this.id, Object.assign({}, existing.data(), clone(patch)));
        const result = await client.from('app_documents')
          .update({ data: row.data, updated_at: row.updated_at })
          .eq('collection_name', row.collection_name)
          .eq('workshop_id', row.workshop_id)
          .eq('doc_id', row.doc_id)
          .select('doc_id')
          .maybeSingle();
        if (!assertResult(result)) throw new Error('Kayıt güncellenemedi; atölye üyeliğinizi kontrol edin.');
      }

      async delete() {
        const row = rowFor(this.collectionName, this.id, {});
        const result = await client.from('app_documents')
          .delete()
          .eq('collection_name', row.collection_name)
          .eq('workshop_id', row.workshop_id)
          .eq('doc_id', row.doc_id)
          .select('doc_id')
          .maybeSingle();
        if (!assertResult(result)) throw new Error('Kayıt silinemedi; atölye üyeliğinizi kontrol edin.');
      }

      onSnapshot(onNext, onError) {
        const active = { value: true };
        const refresh = async () => {
          try {
            const rows = await queryRows(this.collectionName, this.id);
            if (active.value) onNext(makeDocSnapshot(this.id, rows[0]));
          } catch (error) {
            if (active.value && onError) onError(error);
          }
        };
        const channel = client.channel('document:' + this.collectionName + ':' + this.id + ':' + crypto.randomUUID())
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'app_documents',
            filter: 'collection_name=eq.' + this.collectionName
          }, refresh)
          .subscribe(status => {
            if (status === 'SUBSCRIBED') refresh();
            else if (['CHANNEL_ERROR', 'TIMED_OUT'].includes(status) && onError) onError(new Error('Supabase Realtime bağlantısı kurulamadı.'));
          });
        refresh();
        return function() {
          active.value = false;
          client.removeChannel(channel);
        };
      }
    }

    async function joinByInviteCode(code, targetWorkshopId) {
      const rpcName = targetWorkshopId ? 'join_workshop_by_invite_for_lobby' : 'join_workshop_by_invite';
      const args = { invite_code: String(code).trim() };
      if (targetWorkshopId) args.target_workshop_id = targetWorkshopId;
      const result = await client.rpc(rpcName, args);
      const data = assertResult(result);
      if (!data) return null;
      return Object.assign({}, clone(data.data), { id: data.id });
    }

    async function joinWorkshopAsAdmin(workshopId) {
      const result = await client.rpc('admin_join_workshop', {
        target_workshop_id: workshopId
      });
      const data = assertResult(result);
      if (!data) return null;
      return Object.assign({}, clone(data.data), { id: data.id });
    }

    async function deleteWorkshopAsAdmin(workshopId) {
      const result = await client.rpc('admin_delete_workshop', {
        target_workshop_id: workshopId
      });
      return assertResult(result);
    }

    async function getWorkshopMembersAsAdmin(workshopId) {
      const result = await client.rpc('admin_get_workshop_members', {
        target_workshop_id: workshopId
      });
      return assertResult(result) || [];
    }

    async function banUserAsAdmin(userId, workshopId, reason) {
      const result = await client.rpc('admin_ban_user', {
        target_user_id: String(userId),
        target_workshop_id: workshopId || null,
        ban_reason: reason || null
      });
      return assertResult(result);
    }

    async function unbanUserAsAdmin(userId, workshopId) {
      const result = await client.rpc('admin_unban_user', {
        target_user_id: String(userId),
        target_workshop_id: workshopId || null
      });
      return assertResult(result);
    }

    async function listBannedUsersAsAdmin() {
      const result = await client.rpc('admin_list_banned_users');
      return assertResult(result) || [];
    }

    async function getMyBanStatus(workshopId) {
      const result = await client.rpc('get_my_ban_status', {
        target_workshop_id: workshopId || null
      });
      return assertResult(result) || { banned: false };
    }

    async function leaveWorkshop(workshopId) {
      const result = await client.rpc('leave_workshop', { target_workshop_id: workshopId });
      return assertResult(result);
    }

    async function removeWorkshopMember(workshopId, memberId) {
      const result = await client.rpc('remove_workshop_member', {
        target_workshop_id: workshopId,
        target_member_id: memberId
      });
      return assertResult(result);
    }

    function exportLocalData() {
      return window.localStorageBackend ? window.localStorageBackend.exportData() : { collections: {}, assets: {} };
    }

    function hasLocalData() {
      const localData = exportLocalData();
      return Object.entries(localData.collections || {}).some(([name, docs]) =>
        name !== 'workshops' && Object.keys(docs || {}).length > 0
      ) || Object.keys(localData.assets || {}).length > 0;
    }

    function remapLegacyIds(value, parentKey, legacyId, currentId, userMap) {
      if (typeof value === 'string') {
        return ['a', 'by', 'createdBy', 'updatedBy', 'userId', 'ownerId'].includes(parentKey) && value === legacyId
          ? currentId
          : value;
      }
      if (Array.isArray(value)) return value.map(item => remapLegacyIds(item, parentKey, legacyId, currentId, userMap));
      if (!value || typeof value !== 'object') return value;

      const remapKeys = userMap || ['members', 'votes', 'pv', 'working', 'rvotes', 'avatars'].includes(parentKey);
      return Object.entries(value).reduce((result, [key, item]) => {
        const nextKey = remapKeys && key === legacyId ? currentId : key;
        result[nextKey] = remapLegacyIds(item, key, legacyId, currentId, remapKeys);
        return result;
      }, {});
    }

    async function insertRow(row) {
      const result = await client.from('app_documents').insert(row);
      if (result.error && result.error.code === '23505') return false;
      assertResult(result);
      return true;
    }

    async function migrateLocalData(workshopId) {
      const marker = 'oyun-atolyesi-supabase-data-migration-v1';
      if (localStorage.getItem(marker)) return;
      if (currentWorkshopId() !== workshopId) throw new Error('Atölye değişti; veri aktarımı durduruldu.');

      const localData = exportLocalData();
      const currentId = session.user.id;
      for (const [collectionName, documents] of Object.entries(localData.collections || {})) {
        if (collectionName === 'workshops' || collectionName === 'assets') continue;
        for (const [legacyDocId, original] of Object.entries(documents || {})) {
          let docId = legacyDocId;
          if (legacyDocId === legacyUserId && ['users', 'lastseen', 'chatseen'].includes(collectionName)) {
            docId = currentId;
          }
          const data = remapLegacyIds(clone(original), '', legacyUserId, currentId, false);
          if (collectionName === 'users' && docId === currentId) data.id = currentId;
          await insertRow(rowFor(collectionName, docId, data));
        }
      }

      for (const [id, asset] of Object.entries(localData.assets || {})) {
        if (!asset || !asset.data) continue;
        const existing = await queryRows('assets', id);
        if (existing.length) continue;
        const path = workshopId + '/' + id;
        const file = await (await fetch(asset.data)).blob();
        const uploaded = await client.storage.from('workshop-assets').upload(path, file, {
          cacheControl: '0',
          contentType: asset.type || file.type || 'application/octet-stream',
          upsert: false
        });
        assertResult(uploaded);
        try {
          await insertRow(rowFor('assets', id, {
            id: id,
            path: path,
            type: asset.type || file.type || 'application/octet-stream',
            size: asset.size || file.size,
            name: asset.name || id
          }));
        } catch (error) {
          const removed = await client.storage.from('workshop-assets').remove([path]);
          if (removed.error) console.error('Aktarılan dosya temizlenemedi:', removed.error);
          throw error;
        }
      }

      localStorage.setItem(marker, 'complete');
    }

    async function migrateLocalWorkshops() {
      const marker = 'oyun-atolyesi-supabase-workshops-v1';
      if (localStorage.getItem(marker) === 'complete' || !window.localStorageBackend) return;

      const legacyId = legacyUserId;
      if (!legacyId) return;
      const localData = window.localStorageBackend.exportData();
      const workshops = Object.assign({}, localData.collections.workshops || {});
      try {
        const legacyList = JSON.parse(localStorage.getItem('atolye-global-workshops') || '[]');
        for (const workshop of legacyList) {
          if (workshop && workshop.id && !workshops[workshop.id]) workshops[workshop.id] = workshop;
        }
      } catch (error) {
        console.warn('Yerel atölye listesi okunamadı; migration durduruldu.', error);
        throw error;
      }

      for (const [id, original] of Object.entries(workshops)) {
        const workshop = clone(original);
        const priorMembers = workshop.members || {};
        const legacyMembership = priorMembers[legacyId];
        if (!legacyMembership && workshop.createdBy !== legacyId) continue;
        const member = legacyMembership || { joinedAt: Date.now(), lastSeen: Date.now() };
        workshop.members = { [session.user.id]: member };
        if (workshop.createdBy === legacyId) workshop.createdBy = session.user.id;
        workshop.memberCount = 1;
        workshop.id = id;
        const settingsKey = 'supabase_doc_workshop_' + id + '_settings';
        const storedSettings = localStorage.getItem(settingsKey);
        if (storedSettings && !workshop.settings) workshop.settings = JSON.parse(storedSettings);
        await writeRow(rowFor('workshops', id, workshop));
      }

      localStorage.setItem(marker, 'complete');
    }

    await migrateLocalWorkshops();

    const database = {
      collection: function(name) { return new CollectionRef(name); },
      doc: function(path) {
        const parts = path.split('/');
        return new DocRef(parts[0], parts[1]);
      },
      createWorkshop: createWorkshop,
      joinByInviteCode: joinByInviteCode,
      joinWorkshopAsAdmin: joinWorkshopAsAdmin,
      deleteWorkshopAsAdmin: deleteWorkshopAsAdmin,
      getWorkshopMembersAsAdmin: getWorkshopMembersAsAdmin,
      banUserAsAdmin: banUserAsAdmin,
      unbanUserAsAdmin: unbanUserAsAdmin,
      listBannedUsersAsAdmin: listBannedUsersAsAdmin,
      getMyBanStatus: getMyBanStatus,
      leaveWorkshop: leaveWorkshop,
      removeWorkshopMember: removeWorkshopMember,
      hasLocalData: hasLocalData,
      migrateLocalData: migrateLocalData
    };

    const user = {
      async me() {
        const result = await client.auth.getSession();
        let activeSession = assertResult(result).session;
        if (!activeSession) {
          const signedIn = await client.auth.signInAnonymously();
          activeSession = assertResult(signedIn).session;
        }
        session = activeSession;
        return activeSession && activeSession.user ? { id: activeSession.user.id } : null;
      },
      async profile() {
        const result = await client.rpc('get_my_account');
        return assertResult(result);
      },
      async ensureGuestProfile() {
        const result = await client.rpc('ensure_random_username');
        return assertResult(result);
      },
      async changeUsername() {
        const result = await client.rpc('change_random_username');
        return assertResult(result);
      },
      async register(email, username, password) {
        const normalized = String(username).trim();
        const result = await client.auth.updateUser({
          email: String(email).trim(),
          password: String(password),
          data: { username: normalized }
        });
        const updated = assertResult(result);
        if (!updated.user) throw new Error('Supabase hesabı güncellenemedi.');
        const sessionResult = await client.auth.getSession();
        session = assertResult(sessionResult).session;
        if (!session) throw new Error('Hesap oturumu korunamadı.');
        const claim = await client.rpc('claim_permanent_username', { p_username: normalized });
        assertResult(claim);
        return await this.profile();
      },
      async login(email, password) {
        const result = await client.auth.signInWithPassword({
          email: String(email).trim(),
          password: String(password)
        });
        const signedIn = assertResult(result);
        if (!signedIn.session) throw new Error('Oturum açılamadı.');
        session = signedIn.session;
        const profile = await this.profile();
        if (!profile) throw new Error('Hesap profili bulunamadı.');
        return profile;
      },
      async startGuestSession() {
        await client.auth.signOut();
        const signedIn = await client.auth.signInAnonymously();
        session = assertResult(signedIn).session;
        if (!session) throw new Error('Misafir oturumu başlatılamadı.');
        return await this.ensureGuestProfile();
      },
      async can() { return true; },
      async profiles(ids) {
        const profiles = {};
        for (const id of ids) {
          try {
            const snapshot = await database.collection('users').doc(id).get();
            profiles[id] = snapshot.exists
              ? snapshot.data()
              : {
                id: id,
                name: id === session.user.id
                  ? localStorage.getItem('atolye-username') || 'Sen'
                  : 'Arkadaşın ' + String(id).slice(0, 8)
              };
          } catch (error) {
            console.warn('Kullanıcı profili yüklenemedi:', id, error);
            profiles[id] = { id: id, name: 'Arkadaşın ' + String(id).slice(0, 8) };
          }
        }
        return profiles;
      },
      async signOut() {
        const result = await client.auth.signOut();
        assertResult(result);
      }
    };

    const signedUrlCache = new Map();
    const assets = {
      async upload(file, options) {
        const workshopId = currentWorkshopId();
        if (!workshopId) throw new Error('Dosya yüklemek için önce bir atölye açın.');
        const id = crypto.randomUUID();
        const path = workshopId + '/' + id;
        const type = options && options.type || file.type || 'application/octet-stream';
        const uploaded = await client.storage.from('workshop-assets').upload(path, file, {
          cacheControl: '0',
          contentType: type,
          upsert: false
        });
        assertResult(uploaded);
        try {
          await database.collection('assets').doc(id).set({
            id: id,
            path: path,
            type: type,
            size: file.size,
            name: file.name || id
          });
        } catch (error) {
          const removed = await client.storage.from('workshop-assets').remove([path]);
          if (removed.error) console.error('Yüklenen dosya temizlenemedi:', removed.error);
          throw error;
        }
        return { id: id };
      },
      async delete(id) {
        const snapshot = await database.collection('assets').doc(id).get();
        if (!snapshot.exists) return;
        const asset = snapshot.data();
        const removed = await client.storage.from('workshop-assets').remove([asset.path]);
        assertResult(removed);
        await database.collection('assets').doc(id).delete();
        signedUrlCache.delete(String(id));
      },
      async getUrl(id, forceRefresh) {
        const key = String(id);
        const cached = signedUrlCache.get(key);
        if (!forceRefresh && cached && (cached.promise || cached.expiresAt > Date.now() + 30000)) {
          return cached.promise || cached.url;
        }

        const entry = { url: null, expiresAt: 0, promise: null };
        entry.promise = (async function() {
          const snapshot = await database.collection('assets').doc(id).get();
          if (!snapshot.exists || !snapshot.data().path) throw new Error('Dosya bulunamadı veya atölye erişiminiz yok.');
          const result = await client.storage.from('workshop-assets').createSignedUrl(snapshot.data().path, 3600);
          return assertResult(result).signedUrl;
        })();
        signedUrlCache.set(key, entry);
        try {
          const url = await entry.promise;
          if (signedUrlCache.get(key) === entry) {
            entry.url = url;
            entry.promise = null;
            entry.expiresAt = Date.now() + 50 * 60 * 1000;
          }
          return url;
        } catch (error) {
          if (signedUrlCache.get(key) === entry) signedUrlCache.delete(key);
          throw error;
        }
      }
    };

    window.claude = window.claude || {};
    window.claude.use = async function(name) {
      if (name === 'db') return database;
      if (name === 'user') return user;
      if (name === 'assets') return assets;
      return null;
    };
    window.imgUrl = function(id) { return assets.getUrl(id); };
    window.supabaseClient = client;
  }

  window.oyunAtolyesiBackend = 'connecting';
  window.supabaseBackendReady = init().then(function() {
    window.oyunAtolyesiBackend = 'supabase';
  }).catch(function(error) {
    window.oyunAtolyesiBackend = 'error';
    throw error;
  });
})();
