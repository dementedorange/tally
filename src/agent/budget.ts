import type { Usage } from "../llm/types.js";

// Daily token caps, per person and for everyone together. A turn reserves its worst case up front
// and settles to the real usage after; if a provider doesn't report usage we charge the estimate,
// so a missing number can never make calls free.
export const FALLBACK_TOKENS = 4000;

export class TokenBudget {
  private used = new Map<string, number>();
  private day = "";

  constructor(private caps: { perUser: number; total: number }, private today = () => new Date().toISOString().slice(0, 10)) {}

  private roll() {
    const d = this.today();
    if (d !== this.day) {
      this.day = d;
      this.used.clear();
    }
  }

  private get(key: string) {
    return this.used.get(key) ?? 0;
  }

  /** Holds `tokens` for this user. False when either cap would be passed. */
  reserve(user: string, tokens: number): boolean {
    this.roll();
    if (this.get(user) + tokens > this.caps.perUser || this.get("*") + tokens > this.caps.total) return false;
    this.used.set(user, this.get(user) + tokens);
    this.used.set("*", this.get("*") + tokens);
    return true;
  }

  /** Swaps a reservation for what the call actually cost. */
  settle(user: string, reserved: number, usage: Usage | null) {
    this.roll();
    const real = usage ? usage.inputTokens + usage.outputTokens : FALLBACK_TOKENS;
    const delta = real - reserved;
    this.used.set(user, Math.max(0, this.get(user) + delta));
    this.used.set("*", Math.max(0, this.get("*") + delta));
  }

  usedBy(user: string) {
    this.roll();
    return this.get(user);
  }
}
