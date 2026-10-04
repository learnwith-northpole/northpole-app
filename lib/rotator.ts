import "server-only";

export interface KeyEntry {
  id: number;
  key: string;
  masked: string;
  exhaustedUntil: number; // 0 if healthy; timestamp in ms if cooling down
  failureCount: number;
  successCount: number;
  lastError?: string;
  exhaustedReason?: "daily_limit" | "rate_limit" | "quota_exceeded" | "high_demand";
}

export interface KeyStatusReport {
  total: number;
  healthy: number;
  exhausted: number;
  keys: {
    id: number;
    masked: string;
    healthy: boolean;
    cooldownRemainingSec: number;
    successCount: number;
    failureCount: number;
    reason?: string;
    lastError?: string;
  }[];
}

/**
 * Masks an API key for safe logging (e.g. "AQ.A...ZiA").
 */
export function maskKey(key: string): string {
  if (!key) return "";
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "***";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/**
 * Checks whether an HTTP status or error message indicates quota exhaustion or rate limits.
 */
export function isQuotaExceededError(status?: number, message?: string): boolean {
  if (status === 429) return true;
  if (status === 503) return true; // High demand / Service overloaded spike
  if (status === 403) {
    const lower = (message ?? "").toLowerCase();
    if (
      lower.includes("quota") ||
      lower.includes("exhausted") ||
      lower.includes("limit") ||
      lower.includes("rate")
    ) {
      return true;
    }
  }
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("rate_limit") ||
    lower.includes("too many requests") ||
    lower.includes("exceeded your current quota") ||
    lower.includes("queries per minute") ||
    lower.includes("queries per day") ||
    lower.includes("daily limit") ||
    lower.includes("free tier limit") ||
    lower.includes("free_tier_requests") ||
    lower.includes("high demand") ||
    lower.includes("rpm") ||
    lower.includes("rpd")
  );
}

/**
 * Reads API keys from environment variables.
 * Supported variables:
 *  - GEMINI_API_KEYS (comma-, semicolon-, or newline-separated)
 *  - GEMINI_API_KEY_1, GEMINI_API_KEY_2, GEMINI_API_KEY_3, ...
 *  - GEMINI_API_KEY (single key fallback)
 *  - Also supports GROQ_API_KEYS, GROQ_API_KEY_1, GROQ_API_KEY_2, GROQ_API_KEY as aliases.
 */
export function loadApiKeys(): string[] {
  const candidates: string[] = [];

  // 1. Delimited lists: GEMINI_API_KEYS / GROQ_API_KEYS
  const geminiMulti = process.env.GEMINI_API_KEYS;
  if (geminiMulti) {
    candidates.push(...geminiMulti.split(/[\n,;]+/));
  }

  const groqMulti = process.env.GROQ_API_KEYS;
  if (groqMulti) {
    candidates.push(...groqMulti.split(/[\n,;]+/));
  }

  // 2. Numbered keys: GEMINI_API_KEY_1..10 / GROQ_API_KEY_1..10
  for (let i = 1; i <= 10; i++) {
    const k = process.env[`GEMINI_API_KEY_${i}`];
    if (k) candidates.push(...k.split(/[\n,;]+/));
    const g = process.env[`GROQ_API_KEY_${i}`];
    if (g) candidates.push(...g.split(/[\n,;]+/));
  }

  // 3. Single key fallback: GEMINI_API_KEY / GROQ_API_KEY
  if (process.env.GEMINI_API_KEY) {
    candidates.push(...process.env.GEMINI_API_KEY.split(/[\n,;]+/));
  }
  if (process.env.GROQ_API_KEY) {
    candidates.push(...process.env.GROQ_API_KEY.split(/[\n,;]+/));
  }

  // Deduplicate and filter empty strings
  const uniqueKeys: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    const clean = raw.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      uniqueKeys.push(clean);
    }
  }

  return uniqueKeys;
}

export class KeyRotator {
  private entries: KeyEntry[] = [];
  private pointer: number = 0;

  constructor(initialKeys?: string[]) {
    this.initKeys(initialKeys ?? loadApiKeys());
  }

  public initKeys(keys: string[]) {
    this.entries = keys.map((key, index) => ({
      id: index + 1,
      key,
      masked: maskKey(key),
      exhaustedUntil: 0,
      failureCount: 0,
      successCount: 0,
    }));
    this.pointer = 0;
  }

  public refreshFromEnv() {
    this.initKeys(loadApiKeys());
  }

  public hasKeys(): boolean {
    return this.entries.length > 0;
  }

  public getKeyCount(): number {
    return this.entries.length;
  }

  public getHealthyKeys(): KeyEntry[] {
    const now = Date.now();
    return this.entries.filter((e) => e.exhaustedUntil <= now);
  }

  /**
   * Returns the currently active key string (used for backwards compatibility).
   */
  public getActiveKey(): string {
    if (this.entries.length === 0) return "";
    const healthy = this.getHealthyKeys();
    if (healthy.length > 0) {
      return healthy[this.pointer % healthy.length].key;
    }
    return this.entries[0].key;
  }

  /**
   * Marks a key as exhausted with an appropriate cooldown based on the error.
   */
  public markExhausted(key: string, error: { status?: number; message?: string }) {
    const entry = this.entries.find((e) => e.key === key);
    if (!entry) return;

    const now = Date.now();
    const msg = error.message ?? "";
    const lower = msg.toLowerCase();

    let cooldownMs = 5 * 60 * 1000; // default 5 minutes
    let reason: KeyEntry["exhaustedReason"] = "quota_exceeded";

    if (
      lower.includes("per day") ||
      lower.includes("daily") ||
      lower.includes("daily limit") ||
      lower.includes("free_tier_requests") ||
      lower.includes("retry in")
    ) {
      cooldownMs = 60 * 60 * 1000; // 1 hour for daily quota limit
      reason = "daily_limit";
    } else if (lower.includes("high demand") || error.status === 503) {
      cooldownMs = 30 * 1000; // 30s for temporary spike in model demand
      reason = "high_demand";
    } else if (lower.includes("per minute") || lower.includes("rpm") || lower.includes("rate limit")) {
      cooldownMs = 60 * 1000; // 60s for RPM limit
      reason = "rate_limit";
    }

    entry.exhaustedUntil = now + cooldownMs;
    entry.failureCount++;
    entry.lastError = msg;
    entry.exhaustedReason = reason;

    const remainingHealthy = this.getHealthyKeys().length;
    console.warn(
      `[KeyRotator] ⚠️ Key #${entry.id} (${entry.masked}) hit quota (${reason}): "${msg}". Cooling down for ${Math.round(cooldownMs / 1000)}s. Healthy keys available: ${remainingHealthy}/${this.entries.length}.`,
    );
  }

  public markSuccess(key: string) {
    const entry = this.entries.find((e) => e.key === key);
    if (!entry) return;
    entry.successCount++;
    if (entry.failureCount > 0) {
      entry.failureCount = 0;
    }
  }

  /**
   * Executes an asynchronous operation with automatic key rotation and failover.
   * If the active key hits quota/rate limits, it fails over to the next healthy key
   * and retries immediately until a key succeeds or all keys are exhausted.
   */
  public async execute<T>(operation: (apiKey: string, entry: KeyEntry) => Promise<T>): Promise<T> {
    if (this.entries.length === 0) {
      throw new Error("No API keys configured");
    }

    const totalKeys = this.entries.length;
    const attemptedIds = new Set<number>();
    let lastError: any = null;

    while (attemptedIds.size < totalKeys) {
      const now = Date.now();
      // Select healthy keys that haven't been tried yet in this request
      let candidates = this.entries.filter((e) => e.exhaustedUntil <= now && !attemptedIds.has(e.id));

      if (candidates.length === 0) {
        // If all available keys are exhausted or attempted, allow trying unattempted keys even if in cooldown
        candidates = this.entries.filter((e) => !attemptedIds.has(e.id));
      }

      if (candidates.length === 0) {
        break;
      }

      // Sort candidates by distance from current pointer (with wraparound)
      const sortedCandidates = [...candidates].sort((a, b) => {
        const offsetA = (a.id - 1 - this.pointer + this.entries.length) % this.entries.length;
        const offsetB = (b.id - 1 - this.pointer + this.entries.length) % this.entries.length;
        return offsetA - offsetB;
      });

      const entry = sortedCandidates[0];
      this.pointer = entry.id % this.entries.length;
      attemptedIds.add(entry.id);

      try {
        const result = await operation(entry.key, entry);
        this.markSuccess(entry.key);
        return result;
      } catch (err: any) {
        lastError = err;
        const status = err?.status;
        const message = err?.message || String(err);

        if (isQuotaExceededError(status, message)) {
          this.markExhausted(entry.key, { status, message });
          if (attemptedIds.size < totalKeys) {
            console.warn(
              `[KeyRotator] 🔄 Failover: Retrying request with next API key (attempt ${attemptedIds.size + 1}/${totalKeys})...`,
            );
            continue;
          }
        } else {
          // Non-quota error (e.g. 400 Bad Request, schema mismatch) -> throw immediately
          throw err;
        }
      }
    }

    // All keys have failed due to quota
    const errorMsg = `All ${totalKeys} API key(s) are exhausted due to quota/rate limits. Last error: ${lastError?.message ?? "Quota exceeded"}`;
    console.error(`[KeyRotator] ❌ ${errorMsg}`);
    const quotaErr = new Error(errorMsg);
    (quotaErr as any).status = 429;
    throw quotaErr;
  }

  /**
   * Reports the current status of all keys without exposing raw keys.
   */
  public getStatus(): KeyStatusReport {
    const now = Date.now();
    return {
      total: this.entries.length,
      healthy: this.entries.filter((e) => e.exhaustedUntil <= now).length,
      exhausted: this.entries.filter((e) => e.exhaustedUntil > now).length,
      keys: this.entries.map((e) => ({
        id: e.id,
        masked: e.masked,
        healthy: e.exhaustedUntil <= now,
        cooldownRemainingSec: e.exhaustedUntil > now ? Math.max(0, Math.round((e.exhaustedUntil - now) / 1000)) : 0,
        successCount: e.successCount,
        failureCount: e.failureCount,
        reason: e.exhaustedReason,
        lastError: e.lastError,
      })),
    };
  }
}

export const keyRotator = new KeyRotator();
