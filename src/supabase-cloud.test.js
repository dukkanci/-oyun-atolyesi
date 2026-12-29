import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

const source = readFileSync(resolve(process.cwd(), 'src/supabase-cloud.js'), 'utf8');

function createBackend(workshopId = 'ws-current', legacyData, legacyUserId) {
  const state = {
    filters: [],
    rpcCalls: [],
    authUpdates: [],
    upserts: [],
    inserts: [],
    signedUrlCalls: [],
    subscriptions: [],
    rows: [
      { collection_name: 'notes', workshop_id: 'ws-current', doc_id: 'note-1', data: { id: 'note-1' } },
      { collection_name: 'notes', workshop_id: 'ws-other', doc_id: 'note-2', data: { id: 'note-2' } }
    ]
  };
  const session = { user: { id: 'auth-user-1' } };

  function queryBuilder() {
    const filters = [];
    const builder = {
      select() { return this; },
      eq(column, value) { filters.push([column, value]); return this; },
      upsert(row) {
        state.upserts.push(row);
        return Promise.resolve({ data: null, error: null });
      },
      insert(row) {
        state.inserts.push(row);
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve, reject) {
        state.filters = filters;
        const rows = state.rows.filter(row => filters.every(([column, value]) => {
          const key = column === 'collection_name' ? row.collection_name
            : column === 'workshop_id' ? row.workshop_id
              : column === 'doc_id' ? row.doc_id : undefined;
          return key === value;
        }));
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      }
    };
    return builder;
  }

  const client = {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      async getUser() { return { data: { user: session.user }, error: null }; },
      async signInAnonymously() { return { data: { session }, error: null }; },
      async updateUser(attributes) {
        state.authUpdates.push({
          email: attributes.email,
          username: attributes.data.username
        });
        return { data: { user: session.user }, error: null };
      },
      async signInWithPassword({ email, password }) {
        state.rpcCalls.push(['auth.signInWithPassword', { email, password }]);
        return { data: { session }, error: null };
      },
      async signOut() { return { data: {}, error: null }; }
    },
    from() { return queryBuilder(); },
    storage: {
      from() {
        return {
          async createSignedUrl(path, expiresIn) {
            state.signedUrlCalls.push([path, expiresIn]);
            return { data: { signedUrl: 'https://storage.example.test/' + path + '?signed=1' }, error: null };
          },
          async remove() { return { data: [], error: null }; },
          async upload() { return { data: { path: 'uploaded' }, error: null }; }
        };
      }
    },
    async rpc(name, args) {
      state.rpcCalls.push([name, args]);
      if (name === 'ensure_random_username') {
        return { data: 'GizemliKurt42', error: null };
      }
      if (name === 'change_random_username') {
        return { data: 'MaviKartal85', error: null };
      }
      if (name === 'get_my_account') {
        const username = state.claimedUsername || 'GizemliKurt42';
        return {
          data: { username, accountType: state.claimedUsername ? 'permanent' : 'guest', isAdmin: false },
          error: null
        };
      }
      if (name === 'get_account_login_email') {
        return { data: 'u_test@guest.local', error: null };
      }
      if (name === 'claim_permanent_username') {
        state.claimedUsername = args.p_username;
        return { data: { username: args.p_username }, error: null };
      }
      if (name === 'create_workshop') {
        return {
          data: Object.assign({}, args.workshop_data, {
            id: args.target_workshop_id,
            members: { 'auth-user-1': { joinedAt: 123, lastSeen: 123 } },
            memberCount: 1
          }),
          error: null
        };
      }
      if (name === 'remove_workshop_member') {
        return {
          data: {
            id: args.target_workshop_id,
            data: { members: { 'auth-user-1': { name: 'Creator' } }, memberCount: 1 }
          },
          error: null
        };
      }
      if (name === 'list_public_workshops') {
        return {
          data: [{
            workshop_id: 'ws-public',
            game: 'Public Workshop',
            created_at_ms: 123,
            member_count: 2,
            max_members: 20,
            is_creator: false,
            is_member: false
          }],
          error: null
        };
      }
      if (name === 'join_workshop_by_invite_for_lobby') {
        return {
          data: {
            id: args.target_workshop_id,
            data: { inviteToken: 'ABCD', members: { 'auth-user-1': {} } }
          },
          error: null
        };
      }
      if (name === 'admin_join_workshop') {
        return {
          data: {
            id: args.target_workshop_id,
            data: { game: 'Admin Workshop', members: { 'auth-user-1': {} } }
          },
          error: null
        };
      }
      if (name === 'admin_delete_workshop') {
        return { data: { id: args.target_workshop_id, data: { isDeleted: true } }, error: null };
      }
      return {
        data: {
          id: 'ws-invited',
          data: { inviteToken: 'ABCD', members: { 'auth-user-1': {} } }
        },
        error: null
      };
    },
    channel() {
      return {
        on(event, options) { state.subscriptions.push(options); return this; },
        subscribe() { return this; }
      };
    },
    async removeChannel() {}
  };
  const storage = new Map([['atolye-current-workshop', workshopId]]);
  if (legacyUserId) storage.set('atolye-meid', legacyUserId);
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); }
  };
  const window = {
    ATOLYE_SUPABASE_CONFIG: { url: 'https://example.supabase.co', anonKey: 'public-test-key' },
    supabase: { createClient: () => client },
    localStorageBackend: legacyData ? { exportData: () => legacyData } : undefined,
    claude: {}
  };
  const context = {
    window,
    location: { hostname: 'example.com' },
    localStorage,
    crypto: { randomUUID: () => 'generated-id' },
    console,
    Promise,
    JSON,
    Object,
    Date,
    Error
  };

  vm.runInNewContext(source, context);
  return { state, window, storage };
}

describe('Supabase cloud adapter', () => {
  it('redeems an invite through the membership RPC', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const workshop = await db.joinByInviteCode(' abcd ');

    expect(state.rpcCalls).toEqual([['join_workshop_by_invite', { invite_code: 'abcd' }]]);
    expect(workshop.id).toBe('ws-invited');
    expect(workshop.members['auth-user-1']).toEqual({});
  });

  it('lists only safe public workshop metadata from Supabase', async () => {
    const { state, window } = createBackend(null);
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const snapshot = await db.collection('workshops').get();

    expect(state.rpcCalls).toContainEqual(['list_public_workshops', undefined]);
    expect(snapshot.docs[0].data()).toEqual({
      id: 'ws-public',
      game: 'Public Workshop',
      createdAt: 123,
      memberCount: 2,
      maxMembers: 20,
      isCreator: false,
      isMember: false
    });
    expect(snapshot.docs[0].data().inviteToken).toBeUndefined();
  });

  it('subscribes to the safe realtime lobby directory', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    db.collection('workshops').onSnapshot(() => {});

    expect(state.subscriptions).toContainEqual({
      event: '*',
      schema: 'public',
      table: 'workshop_lobbies'
    });
  });

  it('redeems a lobby code only for the selected workshop', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const workshop = await db.joinByInviteCode('abcd', 'ws-selected');

    expect(state.rpcCalls).toEqual([['join_workshop_by_invite_for_lobby', {
      invite_code: 'abcd',
      target_workshop_id: 'ws-selected'
    }]]);
    expect(workshop.id).toBe('ws-selected');
  });

  it('uses protected RPCs for global-admin workshop access and deletion', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const workshop = await db.joinWorkshopAsAdmin('ws-private');
    const deleted = await db.deleteWorkshopAsAdmin('ws-private');

    expect(state.rpcCalls).toContainEqual(['admin_join_workshop', {
      target_workshop_id: 'ws-private'
    }]);
    expect(workshop).toEqual({
      id: 'ws-private',
      game: 'Admin Workshop',
      members: { 'auth-user-1': {} }
    });
    expect(state.rpcCalls).toContainEqual(['admin_delete_workshop', {
      target_workshop_id: 'ws-private'
    }]);
    expect(deleted.data.isDeleted).toBe(true);
  });

  it('resolves private media to cached signed storage URLs and refreshes on demand', async () => {
    const { state, window } = createBackend();
    state.rows.push({
      collection_name: 'assets',
      workshop_id: 'ws-current',
      doc_id: 'asset-1',
      data: { id: 'asset-1', path: 'ws-current/asset-1' }
    });
    await window.supabaseBackendReady;
    const assets = await window.claude.use('assets');

    const [url, concurrentUrl] = await Promise.all([
      assets.getUrl('asset-1'),
      assets.getUrl('asset-1')
    ]);
    expect(concurrentUrl).toBe(url);
    expect(await assets.getUrl('asset-1')).toBe(url);
    expect(state.signedUrlCalls).toEqual([['ws-current/asset-1', 3600]]);

    await assets.getUrl('asset-1', true);
    expect(state.signedUrlCalls).toHaveLength(2);
  });

  it('creates a workshop through the authenticated RPC', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');
    const data = {
      id: 'ws-new',
      members: { 'stale-local-id': { joinedAt: 1, lastSeen: 1 } }
    };

    const workshop = await db.createWorkshop('ws-new', data);

    expect(state.rpcCalls).toEqual([['create_workshop', {
      target_workshop_id: 'ws-new',
      workshop_data: data
    }]]);
    expect(workshop.members).toEqual({ 'auth-user-1': { joinedAt: 123, lastSeen: 123 } });
  });

  it('removes a workshop member through the membership RPC', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const workshop = await db.removeWorkshopMember('ws-current', 'auth-user-2');

    expect(state.rpcCalls).toEqual([['remove_workshop_member', {
      target_workshop_id: 'ws-current',
      target_member_id: 'auth-user-2'
    }]]);
    expect(workshop.data.memberCount).toBe(1);
  });

  it('scopes collection reads and writes to the active workshop', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const db = await window.claude.use('db');

    const snapshot = await db.collection('notes').get();
    await db.collection('notes').doc('new-note').set({ body: 'private' });

    expect(snapshot.docs.map(doc => doc.id)).toEqual(['note-1']);
    expect(state.filters).toContainEqual(['workshop_id', 'ws-current']);
    expect(state.upserts[0].workshop_id).toBe('ws-current');
  });

  it('migrates opted-in legacy documents into the selected workshop and remaps the user id', async () => {
    const legacyData = {
      collections: {
        notes: { 'note-old': { id: 'note-old', a: 'user_old', votes: { user_old: 'yes' } } },
        workshops: {}
      },
      assets: {}
    };
    const { state, window, storage } = createBackend('ws-current', legacyData, 'user_old');
    await window.supabaseBackendReady;
    storage.set('atolye-meid', 'auth-user-1');
    const db = await window.claude.use('db');

    expect(db.hasLocalData()).toBe(true);
    await db.migrateLocalData('ws-current');

    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0].workshop_id).toBe('ws-current');
    expect(state.inserts[0].data.a).toBe('auth-user-1');
    expect(state.inserts[0].data.votes['auth-user-1']).toBe('yes');
  });

  it('converts the current guest to an email account and restores it by email', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const user = await window.claude.use('user');

    const profile = await user.register('oyuncu@example.test', 'YeniOyuncu', 'guclu-sifre-123');
    expect(profile.username).toBe('YeniOyuncu');
    expect(state.authUpdates).toEqual([{
      email: 'oyuncu@example.test',
      username: 'YeniOyuncu'
    }]);
    expect(state.rpcCalls).toContainEqual(['claim_permanent_username', { p_username: 'YeniOyuncu' }]);

    const restored = await user.login('oyuncu@example.test', 'guclu-sifre-123');
    expect(restored.accountType).toBe('permanent');
    expect(state.rpcCalls).toContainEqual(['auth.signInWithPassword', {
      email: 'oyuncu@example.test',
      password: 'guclu-sifre-123'
    }]);
  });

  it('allocates and changes server-side random usernames', async () => {
    const { state, window } = createBackend();
    await window.supabaseBackendReady;
    const user = await window.claude.use('user');

    expect(await user.ensureGuestProfile()).toBe('GizemliKurt42');
    expect(await user.changeUsername()).toBe('MaviKartal85');
    expect(state.rpcCalls).toContainEqual(['ensure_random_username', undefined]);
    expect(state.rpcCalls).toContainEqual(['change_random_username', undefined]);
  });
});
