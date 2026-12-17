import { ApiError } from "@/api/errors";

/** UVT and USDT rewards are refused while the treasury coverage is below its red line or cannot be read. */
export type CoverageRefusal = "B1_COVERAGE_BELOW_REDLINE" | "B1_COVERAGE_DATA_UNAVAILABLE";

export function coverageRefusal(cause: unknown): CoverageRefusal | undefined {
  if (!(cause instanceof ApiError) || cause.code !== 422
    || !(cause.kind === "business" || (cause.kind === "http" && cause.status === 422))) return undefined;
  return cause.message === "B1_COVERAGE_BELOW_REDLINE" || cause.message === "B1_COVERAGE_DATA_UNAVAILABLE" ? cause.message : undefined;
}

export function coverageRefusalText(reason: CoverageRefusal | undefined,
  copy: { COVERAGE_BELOW_REDLINE: string; B1_COVERAGE_UNRELIABLE: string }): string | undefined {
  if (!reason) return undefined;
  return reason === "B1_COVERAGE_BELOW_REDLINE" ? copy.COVERAGE_BELOW_REDLINE : copy.B1_COVERAGE_UNRELIABLE;
}
