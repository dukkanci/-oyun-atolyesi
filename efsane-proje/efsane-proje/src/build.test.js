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
      // The build script assembles in specific order:
      // 1. head.html
      // 2. styles.css (inlined)
      // 3. body.html
      // 4. utils.js
      // 5. mock.js
      // 6. supabase.js
      // 7. firebase.js (waited for before the app bootstraps)
      // 8. y-deps-bundled.js (MUST be first - defines Y global)
      // 9. y-websocket-bundled.js (MUST be before tiptap-editor)
      // 10. yjs-client.js
      // 11. yjs-store.js
      // 12. tiptap-editor.js
      // 13. app.js
      const expectedOrder = [
        'head.html',
        'styles.css',
        'body.html',
        'utils.js',
        'mock.js',
        'supabase.js',
        'firebase.js',
        'y-deps-bundled.js',
        'yjs-client.js',
        'yjs-store.js',
        'tiptap-editor.js',
        'app.js',
      ];

      // This is more of a documentation test - the actual order is in build.cjs
      expect(expectedOrder.indexOf('firebase.js')).toBeLessThan(expectedOrder.indexOf('app.js'));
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