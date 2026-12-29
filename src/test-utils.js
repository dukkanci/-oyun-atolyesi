/**
 * Test Utilities for Oyun Atölyesi
 * Common helpers, mocks, and test data factories
 */

import { vi } from 'vitest';

/**
 * Creates a mock Firestore document snapshot
 */
export function createMockDoc(id, data, exists = true) {
  return {
    id,
    exists,
    data: () => data,
    get: (field) => data[field],
  };
}

/**
 * Creates a mock Firestore query snapshot
 */
export function createMockQuerySnapshot(docs = []) {
  return {
    docs: docs.map(d => createMockDoc(d.id, d.data)),
    empty: docs.length === 0,
    size: docs.length,
    forEach: (callback) => docs.forEach((doc, index) => callback(createMockDoc(doc.id, doc.data), index)),
    docChanges: () => [],
  };
}

/**
 * Creates a mock Firestore collection reference
 */
export function createMockCollection(docs = []) {
  const listeners = new Map();

  return {
    doc: (id) => createMockDocRef(id, docs.find(d => d.id === id)?.data),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    onSnapshot: vi.fn((callback) => {
      const unsubscribe = vi.fn();
      listeners.set(unsubscribe, callback);
      // Call immediately with current data
      callback(createMockQuerySnapshot(docs));
      return unsubscribe;
    }),
    get: vi.fn().mockResolvedValue(createMockQuerySnapshot(docs)),
    add: vi.fn().mockImplementation((data) => {
      const newId = `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      docs.push({ id: newId, data });
      return Promise.resolve(createMockDocRef(newId, data));
    }),
    _triggerSnapshot: (newDocs) => {
      listeners.forEach(cb => cb(createMockQuerySnapshot(newDocs)));
    },
  };
}

/**
 * Creates a mock Firestore document reference
 */
export function createMockDocRef(id, data = {}) {
  return {
    id,
    get: vi.fn().mockResolvedValue(createMockDoc(id, data)),
    set: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    onSnapshot: vi.fn((callback) => {
      callback(createMockDoc(id, data, true));
      return vi.fn();
    }),
    collection: (name) => createMockCollection([]),
  };
}

/**
 * Creates a mock Firebase/Firestore instance
 */
export function createMockDb(collections = {}) {
  const colRefs = {};
  for (const [name, docs] of Object.entries(collections)) {
    colRefs[name] = createMockCollection(docs);
  }

  return {
    collection: (name) => colRefs[name] || createMockCollection([]),
    doc: (path) => {
      const [colName, docId] = path.split('/');
      const col = colRefs[colName] || createMockCollection([]);
      return col.doc(docId);
    },
    _collections: colRefs,
  };
}

/**
 * Mock user object
 */
export function createMockUser(overrides = {}) {
  return {
    id: 'test-user-id',
    email: 'test@example.com',
    displayName: 'Test User',
    photoURL: null,
    ...overrides,
  };
}

/**
 * Mock workshop data
 */
export function createMockWorkshop(overrides = {}) {
  const now = Date.now();
  return {
    id: `ws_${now}_${Math.random().toString(36).substr(2, 6)}`,
    game: 'Test Atölyesi',
    createdBy: 'user_123',
    createdAt: now,
    updatedAt: now,
    updatedBy: 'user_123',
    members: { 'user_123': { joinedAt: now, lastSeen: now } },
    memberCount: 1,
    maxMembers: 999,
    isDeleted: false,
    ...overrides,
  };
}

/**
 * Mock note data
 */
export function createMockNote(overrides = {}) {
  const now = Date.now();
  return {
    id: `note_${now}_${Math.random().toString(36).substr(2, 6)}`,
    title: 'Test Not',
    body: 'Test içeriği',
    kind: 'fikir',
    status: 'acik',
    author: 'user_123',
    createdAt: now,
    updatedAt: now,
    updatedBy: 'user_123',
    replies: [],
    images: [],
    videos: [],
    starred: {},
    votes: {},
    rvotes: {},
    working: {},
    ...overrides,
  };
}

/**
 * Mock chat message
 */
export function createMockChatMessage(overrides = {}) {
  const now = Date.now();
  return {
    id: `msg_${now}_${Math.random().toString(36).substr(2, 6)}`,
    a: 'user_123',
    t: 'Test mesajı',
    at: now,
    imgs: [],
    files: [],
    re: null,
    editedAt: null,
    voice: null,
    sticker: null,
    cst: null,
    poll: null,
    pv: {},
    ...overrides,
  };
}

/**
 * Mock settings
 */
export function createMockSettings(overrides = {}) {
  return {
    game: 'Test Oyunu',
    createdBy: 'user_123',
    createdAt: Date.now(),
    collabEnabled: false,
    isAdmin: false,
    adminUserId: 'user_123',
    ...overrides,
  };
}

/**
 * Wait for next tick
 */
export function nextTick() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Wait for multiple ticks
 */
export function waitFor(ms = 100) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Flush all microtasks and timers
 */
export async function flushPromises() {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Create a mock DOM element
 */
export function createMockElement(tag, attributes = {}, children = []) {
  const element = {
    tagName: tag.toUpperCase(),
    attributes: {},
    children: [],
    classList: {
      add: vi.fn(),
      remove: vi.fn(),
      contains: vi.fn(),
      toggle: vi.fn(),
    },
    style: {},
    dataset: {},
    textContent: '',
    innerHTML: '',
    value: '',
    hidden: false,
    disabled: false,
    required: false,
    placeholder: '',
    type: '',
    name: '',
    id: '',
    ...attributes,
    setAttribute: vi.fn((name, value) => { element.attributes[name] = value; }),
    getAttribute: vi.fn((name) => element.attributes[name]),
    removeAttribute: vi.fn((name) => { delete element.attributes[name]; }),
    appendChild: vi.fn((child) => { element.children.push(child); return child; }),
    removeChild: vi.fn((child) => { element.children = element.children.filter(c => c !== child); return child; }),
    replaceChildren: vi.fn((...newChildren) => { element.children = newChildren; }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    querySelector: vi.fn(() => null),
    querySelectorAll: vi.fn(() => []),
    closest: vi.fn(() => null),
    matches: vi.fn(() => false),
    focus: vi.fn(),
    blur: vi.fn(),
    click: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  };

  // Set common attributes
  if (attributes.id) element.id = attributes.id;
  if (attributes.class) element.className = attributes.class;
  if (attributes.className) element.className = attributes.className;
  if (attributes.style) element.style.cssText = attributes.style;
  if (attributes.hidden !== undefined) element.hidden = attributes.hidden;
  if (attributes.value !== undefined) element.value = attributes.value;
  if (attributes.textContent !== undefined) element.textContent = attributes.textContent;
  if (attributes.innerHTML !== undefined) element.innerHTML = attributes.innerHTML;

  // Add children
  for (const child of children) {
    element.children.push(child);
  }

  return element;
}

/**
 * Render counter for testing render functions
 */
export let renderCount = 0;
export function incrementRenderCount() {
  renderCount++;
}
export function resetRenderCount() {
  renderCount = 0;
}
export function getRenderCount() {
  return renderCount;
}

/**
 * Assertion helpers
 */
export function expectToBeVisible(element) {
  expect(element).toBeTruthy();
  expect(element.hidden).toBe(false);
  expect(element.style.display).not.toBe('none');
}

export function expectToBeHidden(element) {
  expect(element.hidden === true || element.style.display === 'none').toBe(true);
}

export function expectToHaveClass(element, className) {
  const classes = element.className || element.attributes?.class || '';
  expect(classes.split(' ')).toContain(className);
}

export function expectToHaveAttribute(element, name, value) {
  const attr = element.attributes?.[name] || element[name];
  if (value !== undefined) {
    expect(attr).toBe(value);
  } else {
    expect(attr).toBeTruthy();
  }
}

/**
 * Performance testing helper
 */
export function measureTime(fn) {
  const start = performance.now();
  const result = fn();
  const end = performance.now();
  return { result, duration: end - start };
}

export async function measureTimeAsync(fn) {
  const start = performance.now();
  const result = await fn();
  const end = performance.now();
  return { result, duration: end - start };
}