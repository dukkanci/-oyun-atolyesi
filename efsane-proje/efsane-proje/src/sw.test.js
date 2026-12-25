import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('src/sw.js', 'utf8');

describe('Service worker private API caching', () => {
  it('does not cache Supabase data responses', async () => {
    const handlers = {};
    const cacheOpen = vi.fn();
    const fetchRequest = vi.fn(async request => ({ ok: true, request }));
    const self = {
      registration: { scope: 'https://example.github.io/app/' },
      addEventListener(name, handler) { handlers[name] = handler; }
    };
    const context = {
      self,
      caches: { open: cacheOpen, match: vi.fn(async () => null) },
      fetch: fetchRequest,
      URL,
      Promise
    };
    vm.runInNewContext(source, context);

    let response;
    const request = { url: 'https://project.supabase.co/rest/v1/app_documents?select=*', method: 'GET' };
    handlers.fetch({
      request,
      respondWith(value) { response = value; }
    });

    await response;
    expect(fetchRequest).toHaveBeenCalledWith(request);
    expect(cacheOpen).not.toHaveBeenCalled();
  });
});
