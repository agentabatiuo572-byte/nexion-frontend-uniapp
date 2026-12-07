import { ApiError } from "@/api/errors";

export const READ_RECOVERY_DELAYS_MS = [3_000, 10_000, 30_000] as const;

export function isReadAuthorizationDenial(cause: unknown): boolean {
  if (!(cause instanceof ApiError)) return false;
  return cause.status === 401 || cause.status === 403 || cause.code === 401 || cause.code === 403;
}

/** A definite negative response to a read, including a rejected business envelope. */
export function isReadRefusal(cause: unknown): boolean {
  return isReadAuthorizationDenial(cause) || (cause instanceof ApiError && cause.kind === "business");
}

export function isHttpReadRateLimit(cause: unknown): cause is ApiError {
  return cause instanceof ApiError && cause.kind === "http" && !isReadAuthorizationDenial(cause)
    && (cause.status === 429 || (cause.status === undefined && cause.code === 429));
}

/** For a composite or non-GET transport that cannot expose the failing URL's cooldown. */
export function readRateLimitDeadline(cause: unknown): number {
  return isHttpReadRateLimit(cause) ? Date.now() + (cause.retryAfterMs ?? 30_000) : 0;
}

/** Only explicit temporary read failures may retain already-confirmed display. */
export function isTransientReadFailure(cause: unknown): boolean {
  if (!(cause instanceof ApiError) || isReadAuthorizationDenial(cause)) return false;
  return cause.kind === "network" || (cause.kind === "http"
    && ((cause.status !== undefined && cause.status >= 500 && cause.status <= 599) || isHttpReadRateLimit(cause)));
}

export type PaymentAccess = { status: "ready" | "pending" | "transient" | "changed" }
  | { status: "limited"; retryNotBefore: number }
  | { status: "denied"; cause: unknown };
export const paymentAccessReady: PaymentAccess = { status: "ready" };

export function paymentAccessForReadFailure(cause: unknown, retryNotBefore?: number): PaymentAccess {
  if (isReadAuthorizationDenial(cause)) return { status: "denied", cause };
  if (isHttpReadRateLimit(cause))
    return { status: "limited", retryNotBefore: retryNotBefore || Date.now() + (cause.retryAfterMs ?? 30_000) };
  return { status: "transient" };
}
