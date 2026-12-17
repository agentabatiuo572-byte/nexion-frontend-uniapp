// Check-in streak badges (design-system 04「签到页连签徽章」): pre-rendered images, one set per theme.
export type StreakBadgeKind = "team" | "streak" | "boost" | "genesis" | "other";
export type StreakBadgeLook = "locked" | "ready" | "activated";

export function streakBadgeImage(kind: StreakBadgeKind, look: StreakBadgeLook, theme: "light" | "dark"): string {
  return `/static/daily/badges/${kind}-${look}-${theme}-432.webp`;
}

// The two streak badges that also enter 我的成就 under these achievement codes; small size, no "ready" look there.
const ACHIEVEMENT_BADGES: Record<string, StreakBadgeKind> = { STREAK_7: "team", STREAK_14: "streak" };

export function achievementBadgeImage(achievementCode: string, unlocked: boolean, theme: "light" | "dark"): string | undefined {
  const kind = ACHIEVEMENT_BADGES[achievementCode];
  return kind && `/static/daily/badges/${kind}-${unlocked ? "activated" : "locked"}-${theme}-144.webp`;
}
