// Unit tests for pure utility functions
import { describe, it, expect } from 'vitest';
import { escapeHtml, generateUserId, ago, rotPick, toCamelCase, toMillis } from './utils.js';

describe('escapeHtml', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });

  it('escapes ampersands', () => {
    expect(escapeHtml('A & B')).toBe('A &amp; B');
  });

  it('escapes quotes', () => {
    expect(escapeHtml('"quoted"')).toBe('&quot;quoted&quot;');
    expect(escapeHtml("'single'")).toBe('&#039;single&#039;');
  });

  it('handles null and undefined', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('handles empty string', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('leaves normal text unchanged', () => {
    expect(escapeHtml('normal text')).toBe('normal text');
  });
});

describe('generateUserId', () => {
  it('generates consistent IDs for same username', () => {
    const id1 = generateUserId('testuser');
    const id2 = generateUserId('testuser');
    expect(id1).toBe(id2);
  });

  it('generates different IDs for different usernames', () => {
    const id1 = generateUserId('user1');
    const id2 = generateUserId('user2');
    expect(id1).not.toBe(id2);
  });

  it('returns string starting with "user_"', () => {
    const id = generateUserId('test');
    expect(id).toMatch(/^user_[a-z0-9]+$/);
  });

  it('handles empty string', () => {
    const id = generateUserId('');
    expect(id).toBe('user_0');
  });

  it('handles special characters', () => {
    const id = generateUserId('user@domain.com');
    expect(id).toMatch(/^user_[a-z0-9]+$/);
  });
});

describe('ago', () => {
  const now = Date.now();

  it('returns "az önce" for timestamps less than 1 minute ago', () => {
    expect(ago(now - 30 * 1000)).toBe('az önce');
    expect(ago(now - 1000)).toBe('az önce');
  });

  it('returns minutes for timestamps less than 1 hour ago', () => {
    expect(ago(now - 5 * 60 * 1000)).toBe('5 dk önce');
    expect(ago(now - 30 * 60 * 1000)).toBe('30 dk önce');
  });

  it('returns hours for timestamps less than 24 hours ago', () => {
    expect(ago(now - 2 * 60 * 60 * 1000)).toBe('2 sa önce');
    expect(ago(now - 12 * 60 * 60 * 1000)).toBe('12 sa önce');
  });

  it('returns "dün" for timestamps less than 48 hours ago', () => {
    expect(ago(now - 25 * 60 * 60 * 1000)).toBe('dün');
  });

  it('returns formatted date for older timestamps', () => {
    const oldDate = new Date('2024-01-15T10:00:00').getTime();
    const result = ago(oldDate);
    expect(result).toMatch(/\d{1,2} \w{3}/); // e.g., "15 Oca"
  });

  it('handles Firestore Timestamp-like objects', () => {
    const firestoreTs = {
      toMillis: () => now - 5 * 60 * 1000
    };
    expect(ago(firestoreTs)).toBe('5 dk önce');
  });

  it('handles Firestore protobuf format', () => {
    const protobufTs = {
      seconds: Math.floor((now - 5 * 60 * 1000) / 1000),
      nanoseconds: 0
    };
    expect(ago(protobufTs)).toBe('5 dk önce');
  });

  it('returns "bilinmiyor" for invalid input', () => {
    expect(ago(null)).toBe('bilinmiyor');
    expect(ago(undefined)).toBe('bilinmiyor');
    expect(ago('invalid')).toBe('bilinmiyor');
    expect(ago({})).toBe('bilinmiyor');
  });
});

describe('rotPick', () => {
  const mockAvatars = {
    a: { label: 'A', src: 'a.svg' },
    b: { label: 'B', src: 'b.svg' },
    c: { label: 'C', src: 'c.svg' },
  };

  it('returns an avatar from the provided set', () => {
    const avatar = rotPick('user1', mockAvatars, ['user1', 'user2'], 3600000);
    expect(['a', 'b', 'c']).toContain(Object.keys(mockAvatars).find(k => mockAvatars[k] === avatar));
  });

  it('returns consistent avatar for same inputs', () => {
    const avatar1 = rotPick('user1', mockAvatars, ['user1', 'user2'], 3600000);
    const avatar2 = rotPick('user1', mockAvatars, ['user1', 'user2'], 3600000);
    expect(avatar1).toBe(avatar2);
  });
});

describe('toCamelCase', () => {
  it('converts snake_case keys to camelCase', () => {
    const input = { first_name: 'John', last_name: 'Doe', user_id: 123 };
    const expected = { firstName: 'John', lastName: 'Doe', userId: 123 };
    expect(toCamelCase(input)).toEqual(expected);
  });

  it('handles nested objects', () => {
    const input = { user_data: { first_name: 'John', last_name: 'Doe' } };
    const expected = { userData: { firstName: 'John', lastName: 'Doe' } };
    expect(toCamelCase(input)).toEqual(expected);
  });

  it('handles arrays (keys converted, array elements not recursed)', () => {
    const input = { items: [{ item_name: 'A' }, { item_name: 'B' }] };
    const expected = { items: [{ item_name: 'A' }, { item_name: 'B' }] };
    expect(toCamelCase(input)).toEqual(expected);
  });

  it('returns null/undefined as is', () => {
    expect(toCamelCase(null)).toBeNull();
    expect(toCamelCase(undefined)).toBeUndefined();
  });

  it('returns primitives as is', () => {
    expect(toCamelCase('string')).toBe('string');
    expect(toCamelCase(123)).toBe(123);
  });
});

describe('toMillis', () => {
  const now = Date.now();

  it('returns number as is', () => {
    expect(toMillis(now)).toBe(now);
  });

  it('converts Firestore Timestamp-like object', () => {
    const ts = { toMillis: () => now - 1000 };
    expect(toMillis(ts)).toBe(now - 1000);
  });

  it('converts Firestore protobuf format', () => {
    const ts = { seconds: Math.floor(now / 1000), nanoseconds: 500000000 };
    const expected = Math.floor(now / 1000) * 1000 + 500;
    expect(toMillis(ts)).toBe(expected);
  });

  it('returns null for invalid input', () => {
    expect(toMillis(null)).toBeNull();
    expect(toMillis(undefined)).toBeNull();
    expect(toMillis('string')).toBeNull();
    expect(toMillis({})).toBeNull();
  });
});