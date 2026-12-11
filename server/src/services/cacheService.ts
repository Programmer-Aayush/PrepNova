import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export class AnalysisCacheService {
  private readonly memoryCache = new Map<string, unknown>();
  private readonly cacheDir: string | null;

  constructor(cacheDir?: string) {
    this.cacheDir = cacheDir ? path.join(cacheDir, 'responses') : null;
  }

  static buildCacheKey(parts: Record<string, unknown>): string {
    const serialized = JSON.stringify(parts);
    return crypto.createHash('sha256').update(serialized).digest('hex');
  }

  async get<T>(cacheKey: string): Promise<T | null> {
    if (this.memoryCache.has(cacheKey)) {
      return this.memoryCache.get(cacheKey) as T;
    }

    if (!this.cacheDir) {
      return null;
    }

    try {
      const filePath = path.join(this.cacheDir, `${cacheKey}.json`);
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as T;
      this.memoryCache.set(cacheKey, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  async set<T>(cacheKey: string, value: T): Promise<void> {
    this.memoryCache.set(cacheKey, value);
    if (!this.cacheDir) {
      return;
    }
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
      const filePath = path.join(this.cacheDir, `${cacheKey}.json`);
      await fs.writeFile(filePath, JSON.stringify(value), 'utf8');
    } catch {
      // Cache write failures should not fail analysis requests.
    }
  }
}
