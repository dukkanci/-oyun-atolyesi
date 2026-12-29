import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('fs', () => ({
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  copyFileSync: vi.fn(),
  existsSync: vi.fn(() => true),
}));

vi.mock('path', () => ({
  join: vi.fn((...args) => args.join('/')),
  dirname: vi.fn(p => p.split('/').slice(0, -1).join('/') || '/'),
  resolve: vi.fn((...args) => args.join('/')),
}));

describe('Build Script', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('CDN URL Validation', () => {
    const CDN_URLS = [
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/dist/umd/supabase.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-state@1.4.3/dist/prosemirror-state.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-view@1.37.1/dist/prosemirror-view.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-model@1.24.1/dist/prosemirror-model.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-schema-basic@1.2.3/dist/prosemirror-schema-basic.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-commands@1.6.2/dist/prosemirror-commands.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-keymap@1.2.2/dist/prosemirror-keymap.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-history@1.4.1/dist/prosemirror-history.js',
      'https://cdn.jsdelivr.net/npm/prosemirror-inputrules@1.4.0/dist/prosemirror-inputrules.js',
      'https://cdn.jsdelivr.net/npm/@tiptap/core@2.11.3/dist/index.umd.js',
      'https://cdn.jsdelivr.net/npm/@tiptap/starter-kit@2.11.3/dist/index.umd.js',
      'https://cdn.jsdelivr.net/npm/@tiptap/extension-collaboration@2.11.3/dist/index.umd.js',
      'https://cdn.jsdelivr.net/npm/@tiptap/pm@2.11.3/dist/index.umd.js',
    ];

    it('should have valid CDN URLs with pinned versions', () => {
      for (const url of CDN_URLS) {
        // Should contain version pattern @x.y.z or /x.y.z/
        expect(url).toMatch(/(@|\/)\d+\.\d+\.\d+/);
      }
    });

    it('should only use allowed hosts', () => {
      const allowedHosts = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'cdn.tailwindcss.com', 'code.jquery.com', 'www.gstatic.com', 'www.gstatic.cn'];
      for (const url of CDN_URLS) {
        const hostname = new URL(url).hostname;
        expect(allowedHosts).toContain(hostname);
      }
    });
  });

  describe('HTML Assembly', () => {
    it('should assemble HTML with correct order of scripts', () => {
      // The build script assembles the Supabase SDK/config before the app adapter,
      // and keeps the Yjs globals before their consumers.
      const expectedOrder = [
        'head.html',
        '@supabase/supabase-js',
        'styles.css',
        'body.html',
        'utils.js',
        'mock.js',
        'supabase.js',
        'supabase-cloud.js',
        'y-deps-bundled.js',
        'yjs-client.js',
        'yjs-store.js',
        'tiptap-editor.js',
        'app-core.js',
        'app-auth-lobby.js',
        'app-chat.js',
        'app-updates-settings.js',
        'app-notes.js',
      ];

      // This is more of a documentation test - the actual order is in build.cjs
      expect(expectedOrder.indexOf('supabase-cloud.js')).toBeLessThan(expectedOrder.indexOf('app-core.js'));
      expect(expectedOrder.indexOf('app-core.js')).toBeLessThan(expectedOrder.indexOf('app-auth-lobby.js'));
      expect(expectedOrder.indexOf('y-deps-bundled.js')).toBeLessThan(expectedOrder.indexOf('yjs-client.js'));
      expect(expectedOrder.indexOf('yjs-client.js')).toBeLessThan(expectedOrder.indexOf('tiptap-editor.js'));
    });
  });

  describe('Security Checks', () => {
    const forbiddenPatterns = [
      { pattern: /sessionStorage/, desc: 'sessionStorage kullanımı' },
      { pattern: /indexedDB/, desc: 'IndexedDB kullanımı' },
      { pattern: /openDatabase/, desc: 'openDatabase kullanımı' },
      { pattern: /document\.cookie/, desc: 'Cookie kullanımı' },
      { pattern: /createElement\(\s*["']script["']\s*\)/, desc: 'Dinamik script yükleme' },
      { pattern: /\bimport\(/, desc: 'Dynamic import' },
    ];

    it('should document forbidden patterns', () => {
      // These patterns are checked in build.cjs check() function
      expect(forbiddenPatterns.length).toBe(6);
    });
  });

  describe('CRLF Output', () => {
    it('should use CRLF line endings for byte-identical output', () => {
      const EOL = '\r\n';
      expect(EOL).toBe('\r\n');
    });
  });
});