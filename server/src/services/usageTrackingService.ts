import fs from 'node:fs/promises';
import path from 'node:path';

export interface UsageSnapshot {
  dateKey: string;
  userId: string;
  userRequestsToday: number;
  userDailyQuota: number;
  globalRequestsToday: number;
  globalDailyQuota: number;
  remainingUserQuota: number;
  remainingGlobalQuota: number;
}

interface PersistedQuotaState {
  dateKey: string;
  globalCount: number;
  userCounts: Record<string, number>;
}

export class UsageTrackingService {
  private readonly userDailyQuota: number;
  private readonly globalDailyQuota: number;
  private readonly rateLimitWindowMs: number;
  private readonly rateLimitMaxRequests: number;
  private readonly usageFilePath: string | null;

  private quotaState: PersistedQuotaState;
  private readonly rateWindows = new Map<string, number[]>();

  constructor(options: {
    userDailyQuota: number;
    globalDailyQuota: number;
    rateLimitWindowMs: number;
    rateLimitMaxRequests: number;
    storageDir?: string;
  }) {
    this.userDailyQuota = options.userDailyQuota;
    this.globalDailyQuota = options.globalDailyQuota;
    this.rateLimitWindowMs = options.rateLimitWindowMs;
    this.rateLimitMaxRequests = options.rateLimitMaxRequests;
    this.usageFilePath = options.storageDir
      ? path.join(options.storageDir, 'usage-quota.json')
      : null;

    this.quotaState = {
      dateKey: this.getTodayKey(),
      globalCount: 0,
      userCounts: {},
    };
  }

  private getTodayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private ensureCurrentDay(): void {
    const today = this.getTodayKey();
    if (this.quotaState.dateKey !== today) {
      this.quotaState = {
        dateKey: today,
        globalCount: 0,
        userCounts: {},
      };
      this.rateWindows.clear();
    }
  }

  async initialize(): Promise<void> {
    if (!this.usageFilePath) {
      return;
    }
    try {
      const raw = await fs.readFile(this.usageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedQuotaState;
      if (parsed && parsed.dateKey === this.getTodayKey()) {
        this.quotaState = {
          dateKey: parsed.dateKey,
          globalCount: Number(parsed.globalCount) || 0,
          userCounts:
            parsed.userCounts && typeof parsed.userCounts === 'object'
              ? parsed.userCounts
              : {},
        };
      }
    } catch {
      // Ignore missing or unreadable usage file; start cleanly for today.
    }
  }

  private async persist(): Promise<void> {
    if (!this.usageFilePath) {
      return;
    }
    try {
      await fs.mkdir(path.dirname(this.usageFilePath), { recursive: true });
      await fs.writeFile(
        this.usageFilePath,
        JSON.stringify(this.quotaState, null, 2),
        'utf8'
      );
    } catch {
      // Non-fatal persistence failure
    }
  }

  checkRateLimit(clientKey: string): {
    allowed: boolean;
    retryAfterSeconds?: number;
  } {
    const now = Date.now();
    const cutoff = now - this.rateLimitWindowMs;
    const recent = (this.rateWindows.get(clientKey) ?? []).filter(
      (timestamp) => timestamp > cutoff
    );

    if (recent.length >= this.rateLimitMaxRequests) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + this.rateLimitWindowMs - now) / 1000)
      );
      this.rateWindows.set(clientKey, recent);
      return { allowed: false, retryAfterSeconds };
    }

    recent.push(now);
    this.rateWindows.set(clientKey, recent);
    return { allowed: true };
  }

  checkQuota(userId: string): {
    allowed: boolean;
    reason?: string;
    scope?: 'user' | 'global';
  } {
    this.ensureCurrentDay();
    const userUsed = this.quotaState.userCounts[userId] ?? 0;

    if (this.quotaState.globalCount >= this.globalDailyQuota) {
      return {
        allowed: false,
        scope: 'global',
        reason:
          'Shared daily Gemini Free Tier quota has been reached for today. Please try again tomorrow or use offline local analysis.',
      };
    }

    if (userUsed >= this.userDailyQuota) {
      return {
        allowed: false,
        scope: 'user',
        reason: `You reached your daily limit (${this.userDailyQuota} Gemini AI analyses/day) to keep free-tier quota fair for everyone. Please try again tomorrow or use offline local analysis.`,
      };
    }

    return { allowed: true };
  }

  async recordGeminiCall(userId: string, weight = 1): Promise<void> {
    this.ensureCurrentDay();
    const increment = Math.max(1, Math.floor(weight));
    this.quotaState.globalCount += increment;
    this.quotaState.userCounts[userId] =
      (this.quotaState.userCounts[userId] ?? 0) + increment;
    await this.persist();
  }

  getSnapshot(userId: string): UsageSnapshot {
    this.ensureCurrentDay();
    const userUsed = this.quotaState.userCounts[userId] ?? 0;
    return {
      dateKey: this.quotaState.dateKey,
      userId,
      userRequestsToday: userUsed,
      userDailyQuota: this.userDailyQuota,
      globalRequestsToday: this.quotaState.globalCount,
      globalDailyQuota: this.globalDailyQuota,
      remainingUserQuota: Math.max(0, this.userDailyQuota - userUsed),
      remainingGlobalQuota: Math.max(
        0,
        this.globalDailyQuota - this.quotaState.globalCount
      ),
    };
  }
}
