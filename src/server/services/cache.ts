const FORBIDDEN_PRIVATE_PREFIXES = [
  "account:",
  "profile:",
  "case:",
  "staff:",
  "session:",
  "member:",
  "biodata:",
  "photo:",
  "consent:",
  "ledger:",
];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class SharedStaticCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly defaultTtlMs: number;

  constructor(defaultTtlMs = 10 * 60 * 1000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  private assertPublicKey(key: string): void {
    const lower = key.toLowerCase();
    for (const prefix of FORBIDDEN_PRIVATE_PREFIXES) {
      if (lower.startsWith(prefix)) {
        throw new Error(
          `SharedStaticCache refuses private/per-user namespace key '${key}'`,
        );
      }
    }
  }

  get<T>(key: string): T | undefined {
    this.assertPublicKey(key);
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    this.assertPublicKey(key);
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

export const sharedCache = new SharedStaticCache();
