const memoryFallback = new Map<string, string>();

function webStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
  return null;
}

/** Browser key-value wrapper with an in-memory fallback for SSR or restricted tabs. */
export const browserStorage = {
  getItem(key: string): string | null {
    const store = webStorage();
    if (!store) return memoryFallback.get(key) ?? null;
    try {
      return store.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  },

  setItem(key: string, value: string): void {
    memoryFallback.set(key, value);
    const store = webStorage();
    if (!store) return;
    try {
      store.setItem(key, value);
    } catch {
      // Memory fallback remains populated if quota/storage throws.
    }
  },

  removeItem(key: string): void {
    memoryFallback.delete(key);
    const store = webStorage();
    if (!store) return;
    try {
      store.removeItem(key);
    } catch {
      // Ignore removal errors.
    }
  },

  readJson<T>(key: string, fallback: T): T {
    const raw = this.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  writeJson(key: string, value: unknown): void {
    this.setItem(key, JSON.stringify(value));
  },
};
