import type { ImportantNotice } from "@/api/important-notice-api";

export interface NoticeOrbitRing {
  readonly r: number;
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly accent: boolean;
  readonly comets: number;
}

export interface NoticePalette {
  readonly level: number;
  readonly accent: string;
  readonly accentLight: string;
  readonly accentLightText: string;
  readonly foil: string;
  readonly foilBgLight: string;
  readonly foilBorderLight: string;
  readonly foilLabelDark: string;
  readonly foilNoteDark: string;
  readonly foilLabelLight: string;
  readonly foilNoteLight: string;
  readonly vGradDark: string;
  readonly vGradLight: string;
  readonly ctaBg: string;
  readonly ctaFg: string;
  readonly ctaShadow: string;
  readonly ctaBgLight: string;
  readonly glowRgb: readonly [number, number, number];
  readonly glow2Rgb: readonly [number, number, number];
  readonly useBrandLightOrbit?: boolean;
  readonly rings: readonly NoticeOrbitRing[];
  readonly moteCount: number;
}

export interface NoticeTierConfig extends NoticePalette {
  readonly code: `V${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;
  readonly statusTag: string;
  readonly kicker: string;
}

export interface NoticeVisualMeta {
  readonly category: "celebration" | "funds";
  readonly tier: number;
  readonly badgeKey: string | null;
  readonly fundsEmblem: "paused" | "review" | null;
  readonly topLeft: string;
  readonly topRight: string;
  readonly kicker: string;
  readonly bigGlyph: string;
  readonly bigGlyphOrdinal: boolean;
  readonly palette: NoticePalette;
}

export const DECORATIVE_LABELS = {
  online: "ONLINE",
  ordinalNum: "1",
  ordinalSuffix: "ST",
} as const;

export const TIER_CONFIGS: Readonly<Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, NoticeTierConfig>> = {
  1: {
    level: 1,
    code: "V1",
    statusTag: "TIER 01 VERIFIED",
    kicker: "TIER 01 · ENTRY PRIVILEGE",
    accent: "#B8FF2C",
    accentLight: "#15803D",
    accentLightText: "#116D33",
    foil: "#E8D29E",
    foilBgLight: "linear-gradient(96deg, #F5F0DF 0%, #F7F4EA 54%, #F4EEDB 100%)",
    foilBorderLight: "rgba(176, 144, 72, 0.24)",
    foilLabelDark: "#F6EED8",
    foilNoteDark: "#DCD2BA",
    foilLabelLight: "#2D220E",
    foilNoteLight: "#5A441C",
    vGradDark: "linear-gradient(180deg, #FFFFFF 8%, #DCFA9F 54%, #9EEA12 100%)",
    vGradLight: "linear-gradient(180deg, #09120D 12%, #153121 62%, #1E6B38 100%)",
    ctaBg: "linear-gradient(180deg, #CEFF4E 0%, #B2F520 55%, #9CE50E 100%)",
    ctaFg: "#071005",
    ctaShadow: "rgba(178, 245, 32, 0.30)",
    ctaBgLight: "linear-gradient(180deg, #168640 0%, #137538 56%, #0E5D2C 100%)",
    glowRgb: [184, 255, 44],
    glow2Rgb: [86, 200, 32],
    rings: [
      { r: 84, pitch: 1.08, roll: 0.42, speed: 0.22, accent: true, comets: 1 },
      { r: 72, pitch: 1.24, roll: -0.68, speed: -0.26, accent: false, comets: 0 },
    ],
    moteCount: 16,
  },
  2: {
    level: 2,
    code: "V2",
    statusTag: "TIER 02 VERIFIED",
    kicker: "TIER 02 · ZIRCONIUM STEEL",
    accent: "#38F2D0",
    accentLight: "#0E7490",
    accentLightText: "#0B647D",
    foil: "#B8E6E0",
    foilBgLight: "linear-gradient(96deg, #E8F5F1 0%, #EFF8F4 54%, #E5F4F0 100%)",
    foilBorderLight: "rgba(42, 134, 128, 0.22)",
    foilLabelDark: "#E6F7F5",
    foilNoteDark: "#BDDCD8",
    foilLabelLight: "#0C2926",
    foilNoteLight: "#214D47",
    vGradDark: "linear-gradient(180deg, #FFFFFF 8%, #B2FFF0 52%, #24D8BE 100%)",
    vGradLight: "linear-gradient(180deg, #09181D 10%, #11414D 62%, #0E7490 100%)",
    ctaBg: "linear-gradient(180deg, #6CFFE6 0%, #30EBC9 55%, #16CEAE 100%)",
    ctaFg: "#041614",
    ctaShadow: "rgba(56, 242, 208, 0.30)",
    ctaBgLight: "linear-gradient(180deg, #0F7E9B 0%, #0D6F8A 56%, #09586E 100%)",
    glowRgb: [56, 242, 208],
    glow2Rgb: [56, 189, 248],
    rings: [
      { r: 86, pitch: 1.04, roll: 0.48, speed: 0.26, accent: true, comets: 2 },
      { r: 74, pitch: 1.22, roll: -0.58, speed: -0.30, accent: false, comets: 1 },
    ],
    moteCount: 18,
  },
  3: {
    level: 3,
    code: "V3",
    statusTag: "TIER 03 VERIFIED",
    kicker: "TIER 03 · ROYAL OCTAGON",
    accent: "#28F088",
    accentLight: "#047857",
    accentLightText: "#047050",
    foil: "#BEE8C8",
    foilBgLight: "linear-gradient(96deg, #E9F6EB 0%, #F0F8F0 54%, #E7F5E9 100%)",
    foilBorderLight: "rgba(44, 138, 86, 0.22)",
    foilLabelDark: "#E8F7EC",
    foilNoteDark: "#C2DEC9",
    foilLabelLight: "#0E2A17",
    foilNoteLight: "#235032",
    vGradDark: "linear-gradient(180deg, #F6FFF8 8%, #98FFC8 52%, #1AD978 100%)",
    vGradLight: "linear-gradient(180deg, #071A12 10%, #0E4932 62%, #059669 100%)",
    ctaBg: "linear-gradient(180deg, #62FFAA 0%, #24EA82 55%, #12CC6A 100%)",
    ctaFg: "#04180D",
    ctaShadow: "rgba(40, 240, 136, 0.30)",
    ctaBgLight: "linear-gradient(180deg, #05835F 0%, #047353 56%, #035A41 100%)",
    glowRgb: [40, 240, 136],
    glow2Rgb: [184, 255, 44],
    rings: [
      { r: 89, pitch: 1.02, roll: 0.36, speed: 0.24, accent: true, comets: 2 },
      { r: 78, pitch: 1.24, roll: -0.52, speed: -0.28, accent: false, comets: 1 },
      { r: 68, pitch: 0.78, roll: 0.95, speed: 0.34, accent: true, comets: 0 },
    ],
    moteCount: 22,
  },
  4: {
    level: 4,
    code: "V4",
    statusTag: "TIER 04 · GOLD",
    kicker: "TIER 04 · 18K CHAMPAGNE GOLD",
    accent: "#FFD466",
    accentLight: "#9A6700",
    accentLightText: "#855700",
    foil: "#F2D590",
    foilBgLight: "linear-gradient(96deg, #F8F0DB 0%, #F9F5E7 54%, #F7EFD7 100%)",
    foilBorderLight: "rgba(176, 132, 42, 0.25)",
    foilLabelDark: "#FBF1D7",
    foilNoteDark: "#DFD2B2",
    foilLabelLight: "#2E2108",
    foilNoteLight: "#5E4514",
    vGradDark: "linear-gradient(180deg, #FFFDF5 8%, #FFE8A3 52%, #E5A92E 100%)",
    vGradLight: "linear-gradient(180deg, #241804 10%, #5C3D06 60%, #A16C08 100%)",
    ctaBg: "linear-gradient(180deg, #FFE494 0%, #F2C44D 55%, #DAA428 100%)",
    ctaFg: "#1A1203",
    ctaShadow: "rgba(242, 196, 77, 0.34)",
    ctaBgLight: "linear-gradient(180deg, #9D6900 0%, #8D5D00 56%, #754C00 100%)",
    glowRgb: [255, 212, 102],
    glow2Rgb: [245, 158, 11],
    rings: [
      { r: 90, pitch: 1.06, roll: 0.32, speed: 0.26, accent: true, comets: 2 },
      { r: 80, pitch: 1.24, roll: -0.62, speed: -0.32, accent: false, comets: 1 },
      { r: 70, pitch: 0.84, roll: 1.08, speed: 0.38, accent: true, comets: 1 },
    ],
    moteCount: 24,
  },
  5: {
    level: 5,
    code: "V5",
    statusTag: "TIER 05 · ROSE",
    kicker: "TIER 05 · 18K ROSE TITANIUM",
    accent: "#FFA882",
    accentLight: "#B44A2C",
    accentLightText: "#9E3E22",
    foil: "#F2C0AC",
    foilBgLight: "linear-gradient(96deg, #F8EAE3 0%, #F9F2EC 54%, #F7E8E0 100%)",
    foilBorderLight: "rgba(182, 104, 78, 0.24)",
    foilLabelDark: "#FBECE6",
    foilNoteDark: "#DFC6BC",
    foilLabelLight: "#33170E",
    foilNoteLight: "#633122",
    vGradDark: "linear-gradient(180deg, #FFF7F4 8%, #FFCBB4 52%, #E67E56 100%)",
    vGradLight: "linear-gradient(180deg, #28100A 10%, #6A2A1A 60%, #B44A2C 100%)",
    ctaBg: "linear-gradient(180deg, #FFC6AC 0%, #F49670 55%, #DC744E 100%)",
    ctaFg: "#1F0A05",
    ctaShadow: "rgba(244, 150, 112, 0.34)",
    ctaBgLight: "linear-gradient(180deg, #BF5132 0%, #AE4629 56%, #94391F 100%)",
    glowRgb: [255, 168, 130],
    glow2Rgb: [248, 113, 113],
    rings: [
      { r: 92, pitch: 0.96, roll: 0.44, speed: 0.30, accent: true, comets: 2 },
      { r: 81, pitch: 1.28, roll: -0.46, speed: -0.34, accent: true, comets: 2 },
      { r: 71, pitch: 0.72, roll: 1.15, speed: 0.42, accent: false, comets: 1 },
    ],
    moteCount: 26,
  },
  6: {
    level: 6,
    code: "V6",
    statusTag: "TIER 06 · PRISM",
    kicker: "TIER 06 · DICHROIC RHODIUM",
    accent: "#C894FF",
    accentLight: "#6D28D9",
    accentLightText: "#6D28D9",
    foil: "#DCC6FF",
    foilBgLight: "linear-gradient(96deg, #F2ECFA 0%, #F5F3F9 54%, #F0EAFA 100%)",
    foilBorderLight: "rgba(124, 84, 198, 0.22)",
    foilLabelDark: "#F3EBFF",
    foilNoteDark: "#D2C3EB",
    foilLabelLight: "#20103B",
    foilNoteLight: "#452A70",
    vGradDark: "linear-gradient(180deg, #FAF5FF 8%, #DFBFFF 50%, #9E62F8 100%)",
    vGradLight: "linear-gradient(180deg, #180A2E 10%, #451A8A 62%, #6D28D9 100%)",
    ctaBg: "linear-gradient(180deg, #DEC0FF 0%, #B87EFF 55%, #9554EE 100%)",
    ctaFg: "#140724",
    ctaShadow: "rgba(184, 126, 255, 0.36)",
    ctaBgLight: "linear-gradient(180deg, #7C3AED 0%, #6D28D9 56%, #581EC0 100%)",
    glowRgb: [192, 132, 252],
    glow2Rgb: [96, 165, 250],
    rings: [
      { r: 94, pitch: 1.02, roll: 0.28, speed: 0.28, accent: true, comets: 2 },
      { r: 84, pitch: 1.26, roll: -0.56, speed: -0.35, accent: false, comets: 2 },
      { r: 75, pitch: 0.78, roll: 1.05, speed: 0.42, accent: true, comets: 1 },
      { r: 67, pitch: 1.38, roll: 0.78, speed: -0.46, accent: false, comets: 1 },
    ],
    moteCount: 30,
  },
  7: {
    level: 7,
    code: "V7",
    statusTag: "TIER 07 · PLATINUM",
    kicker: "TIER 07 · 950 PLATINUM ARMILLARY",
    accent: "#8AF2FF",
    accentLight: "#0369A1",
    accentLightText: "#025A8B",
    foil: "#D4EEFA",
    foilBgLight: "linear-gradient(96deg, #EFF7F9 0%, #F4F9F8 54%, #EEF7F9 100%)",
    foilBorderLight: "rgba(56, 128, 172, 0.22)",
    foilLabelDark: "#EAF6FC",
    foilNoteDark: "#C2D8E6",
    foilLabelLight: "#0B2433",
    foilNoteLight: "#1F4961",
    vGradDark: "linear-gradient(180deg, #FFFFFF 6%, #C2F8FF 52%, #52D4F6 100%)",
    vGradLight: "linear-gradient(180deg, #071926 10%, #0C4A6E 60%, #0284C7 100%)",
    ctaBg: "linear-gradient(180deg, #E2FCFF 0%, #8CEEFF 52%, #44D0F4 100%)",
    ctaFg: "#041620",
    ctaShadow: "rgba(138, 242, 255, 0.38)",
    ctaBgLight: "linear-gradient(180deg, #047AB9 0%, #0369A1 56%, #025382 100%)",
    glowRgb: [138, 242, 255],
    glow2Rgb: [184, 255, 110],
    rings: [
      { r: 95, pitch: 0.94, roll: 0.22, speed: 0.30, accent: true, comets: 2 },
      { r: 86, pitch: 1.28, roll: -0.48, speed: -0.36, accent: false, comets: 2 },
      { r: 78, pitch: 0.68, roll: 1.12, speed: 0.44, accent: true, comets: 2 },
      { r: 70, pitch: 1.38, roll: 0.85, speed: -0.48, accent: false, comets: 1 },
    ],
    moteCount: 34,
  },
  8: {
    level: 8,
    code: "V8",
    statusTag: "APEX · V8 SOVEREIGN",
    kicker: "APEX TIER 08 · GRAND COMPLICATION",
    accent: "#FFE066",
    accentLight: "#8A5A00",
    accentLightText: "#805200",
    foil: "#FFE394",
    foilBgLight: "linear-gradient(96deg, #FBF4DC 0%, #FBF7E8 54%, #FCF3D8 100%)",
    foilBorderLight: "rgba(186, 138, 36, 0.28)",
    foilLabelDark: "#FFF5D6",
    foilNoteDark: "#E5D7AE",
    foilLabelLight: "#2E2004",
    foilNoteLight: "#5E430E",
    vGradDark: "linear-gradient(180deg, #FFFFFF 4%, #FFF0B3 42%, #F5B82E 78%, #C4FF4D 100%)",
    vGradLight: "linear-gradient(180deg, #1A1202 8%, #543704 54%, #9E6806 100%)",
    ctaBg: "linear-gradient(135deg, #FFF0A8 0%, #FFD452 46%, #E5A21A 100%)",
    ctaFg: "#140D02",
    ctaShadow: "rgba(255, 212, 82, 0.44)",
    ctaBgLight: "linear-gradient(180deg, #936000 0%, #825400 56%, #694200 100%)",
    glowRgb: [255, 216, 92],
    glow2Rgb: [184, 255, 44],
    rings: [
      { r: 98, pitch: 0.96, roll: 0.18, speed: 0.32, accent: true, comets: 3 },
      { r: 89, pitch: 1.28, roll: -0.45, speed: -0.38, accent: false, comets: 2 },
      { r: 81, pitch: 0.68, roll: 1.06, speed: 0.46, accent: true, comets: 2 },
      { r: 73, pitch: 1.38, roll: 0.78, speed: -0.50, accent: false, comets: 2 },
      { r: 65, pitch: 0.42, roll: -1.18, speed: 0.56, accent: true, comets: 1 },
    ],
    moteCount: 42,
  },
};

/** Non-tier palette for First Purchase, First Withdrawal, and Funds notices (brand accent via --v5-brand). */
export const BRAND_PALETTE: NoticePalette = {
  level: 0,
  accent: "#B8FF2C",
  accentLight: "var(--v5-brand)",
  accentLightText: "var(--v5-brand)",
  foil: "#E8D29E",
  foilBgLight: "linear-gradient(96deg, #F6F0DF 0%, #FAF6EA 54%, #F3EBD6 100%)",
  foilBorderLight: "rgba(176, 144, 72, 0.24)",
  foilLabelDark: "#F5EBD2",
  foilNoteDark: "#DCD2BA",
  foilLabelLight: "#2D220E",
  foilNoteLight: "#5A441C",
  vGradDark: "linear-gradient(180deg, #FFFFFF 8%, #DCFA9F 54%, #9EEA12 100%)",
  vGradLight: "linear-gradient(180deg, #0A2FA6 10%, var(--v5-brand) 60%, #4C7BF7 100%)",
  ctaBg: "linear-gradient(180deg, #CEFF4E 0%, #B2F520 55%, #9CE50E 100%)",
  ctaFg: "#071005",
  ctaShadow: "rgba(178, 245, 32, 0.28)",
  ctaBgLight: "linear-gradient(180deg, #2D63F2 0%, var(--v5-brand) 56%, #0A3BC6 100%)",
  glowRgb: [184, 255, 44],
  glow2Rgb: [104, 208, 24],
  useBrandLightOrbit: true,
  rings: [
    { r: 86, pitch: 1.08, roll: 0.42, speed: 0.22, accent: true, comets: 1 },
    { r: 74, pitch: 1.24, roll: -0.68, speed: -0.28, accent: false, comets: 0 },
  ],
  moteCount: 18,
};

const NON_TIER_META: Readonly<Record<"FIRST_PURCHASE" | "FIRST_WITHDRAWAL" | "WITHDRAWAL_FROZEN" | "PURCHASE_REVIEW", NoticeVisualMeta>> = {
  FIRST_PURCHASE: {
    category: "celebration",
    tier: 0,
    badgeKey: "first-purchase",
    fundsEmblem: null,
    topLeft: "UVEL · MILESTONE",
    topRight: "ORDER DELIVERED",
    kicker: "FIRST PURCHASE",
    bigGlyph: "1ST",
    bigGlyphOrdinal: true,
    palette: BRAND_PALETTE,
  },
  FIRST_WITHDRAWAL: {
    category: "celebration",
    tier: 0,
    badgeKey: "first-withdrawal",
    fundsEmblem: null,
    topLeft: "UVEL · MILESTONE",
    topRight: "PAYOUT COMPLETE",
    kicker: "FIRST WITHDRAWAL",
    bigGlyph: "1ST",
    bigGlyphOrdinal: true,
    palette: BRAND_PALETTE,
  },
  WITHDRAWAL_FROZEN: {
    category: "funds",
    tier: 0,
    badgeKey: null,
    fundsEmblem: "paused",
    topLeft: "UVEL · NOTICE",
    topRight: "PAUSED",
    kicker: "WITHDRAWAL STATUS",
    bigGlyph: "",
    bigGlyphOrdinal: false,
    palette: BRAND_PALETTE,
  },
  PURCHASE_REVIEW: {
    category: "funds",
    tier: 0,
    badgeKey: null,
    fundsEmblem: "review",
    topLeft: "UVEL · NOTICE",
    topRight: "IN REVIEW",
    kicker: "PAYMENT STATUS",
    bigGlyph: "",
    bigGlyphOrdinal: false,
    palette: BRAND_PALETTE,
  },
};

export function resolveNoticeVisual(eventKey: ImportantNotice["eventKey"]): NoticeVisualMeta {
  const rankMatch = /^VRANK_V([1-8])$/.exec(eventKey);
  if (rankMatch) {
    const num = Number(rankMatch[1]) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    const cfg = TIER_CONFIGS[num];
    return {
      category: "celebration",
      tier: num,
      badgeKey: `v${num}`,
      fundsEmblem: null,
      topLeft: "UVEL · PRIVILEGE",
      topRight: cfg.statusTag,
      kicker: cfg.kicker,
      bigGlyph: cfg.code,
      bigGlyphOrdinal: false,
      palette: cfg,
    };
  }
  return NON_TIER_META[eventKey as keyof typeof NON_TIER_META] ?? NON_TIER_META.FIRST_PURCHASE;
}

export function noticeCssVars(palette: NoticePalette): Record<string, string> {
  return {
    "--ind-accent": palette.accent,
    "--ind-accent-light": palette.accentLight,
    "--ind-accent-light-text": palette.accentLightText,
    "--ind-foil": palette.foil,
    "--ind-foil-bg-light": palette.foilBgLight,
    "--ind-foil-border-light": palette.foilBorderLight,
    "--ind-foil-label-dark": palette.foilLabelDark,
    "--ind-foil-note-dark": palette.foilNoteDark,
    "--ind-foil-label-light": palette.foilLabelLight,
    "--ind-foil-note-light": palette.foilNoteLight,
    "--ind-v-grad-dark": palette.vGradDark,
    "--ind-v-grad-light": palette.vGradLight,
    "--ind-cta-bg": palette.ctaBg,
    "--ind-cta-fg": palette.ctaFg,
    "--ind-cta-shadow": palette.ctaShadow,
    "--ind-cta-bg-light": palette.ctaBgLight,
  };
}

export function noticeBadgeSrc(badgeKey: string, theme: "dark" | "light"): string {
  return `/static/important-notice/badges/${badgeKey}-${theme}.webp`;
}

export function advisorCartoonSrc(theme: "dark" | "light"): string {
  return theme === "light"
    ? "/static/img/marketing/support-advisor-light-20261102.webp"
    : "/static/img/marketing/support-advisor-dark-20261102.webp";
}

function firstCluster(word: string): string {
  const match = /^\p{L}\p{M}*/u.exec(word);
  if (match) return match[0];
  return Array.from(word)[0] ?? "";
}

/** First + last word initials for Latin/other scripts; first character for Chinese names. */
export function advisorInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "U";
  if (/\p{Script=Han}/u.test(trimmed)) {
    const compact = trimmed.replace(/\s+/g, "");
    return Array.from(compact)[0] ?? "U";
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (firstCluster(parts[0]) + firstCluster(parts[parts.length - 1])).toUpperCase();
  }
  return firstCluster(parts[0]).toUpperCase() || "U";
}

function rot3D(x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  let x2 = x1;
  let yf = y2;
  if (roll !== 0) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const xr = x2 * cr - yf * sr;
    const yr = x2 * sr + yf * cr;
    x2 = xr;
    yf = yr;
  }
  return { x: x2, y: yf, z: z2 };
}

function project3D(pt: { x: number; y: number; z: number }, cx: number, cy: number, scaleMult: number, fov: number) {
  const s = (fov / (fov - pt.z)) * scaleMult;
  return { x: cx + pt.x * s, y: cy + pt.y * s, z: pt.z };
}

/** Static SVG orbit frame used under prefers-reduced-motion and after background canvas release. */
export function buildStaticOrbitSvgMarkup(
  palette: NoticePalette,
  isLight: boolean,
  frontPass: boolean,
  t = 0.85,
  lightBrandRgb?: readonly [number, number, number],
): string {
  const size = 256;
  const cx = 128;
  const cy = 128;
  const sc = 0.98;
  const fov = 440;
  const pitch = 0.06;

  const useBrandLight = isLight && palette.useBrandLightOrbit && lightBrandRgb;
  const [gr, gg, gb] = useBrandLight ? lightBrandRgb : palette.glowRgb;
  const [g2r, g2g, g2b] = palette.glow2Rgb;
  const parts: string[] = [];

  for (let ri = 0; ri < palette.rings.length; ri++) {
    const ring = palette.rings[ri];
    const rYaw = t * ring.speed;
    const rPitch = ring.pitch + pitch * 0.55;
    const segs = 48;
    let d = "";
    let penDown = false;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const p = rot3D(Math.cos(a) * ring.r, Math.sin(a) * ring.r, 0, rYaw, rPitch, ring.roll);
      const keep = frontPass ? p.z >= 0 : p.z < 0;
      if (!keep) {
        penDown = false;
        continue;
      }
      const s = project3D(p, cx, cy, sc, fov);
      d += `${penDown ? "L" : "M"}${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      penDown = true;
    }
    if (d) {
      let stroke: string;
      if (ring.accent) {
        const use2 = palette.level >= 6 && ri === 2;
        const cr = use2 ? g2r : gr;
        const cg = use2 ? g2g : gg;
        const cb = use2 ? g2b : gb;
        stroke = isLight
          ? (useBrandLight
            ? `rgba(${cr},${cg},${cb},${frontPass ? 0.52 : 0.24})`
            : `rgba(${(cr * 0.52) | 0},${(cg * 0.52) | 0},${(cb * 0.52) | 0},${frontPass ? 0.50 : 0.24})`)
          : `rgba(${cr},${cg},${cb},${frontPass ? 0.56 : 0.24})`;
      } else {
        stroke = isLight
          ? `rgba(18,30,22,${frontPass ? 0.28 : 0.14})`
          : `rgba(232,238,234,${frontPass ? 0.30 : 0.14})`;
      }
      const sw = ring.accent ? (frontPass ? 1.3 : 0.85) : (frontPass ? 0.95 : 0.65);
      parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`);
    }

    for (let c = 0; c < ring.comets; c++) {
      const ca = t * (1.05 + ri * 0.22) * (ri % 2 ? -1 : 1) + (c * Math.PI * 2) / ring.comets;
      const cp = rot3D(Math.cos(ca) * ring.r, Math.sin(ca) * ring.r, 0, rYaw, rPitch, ring.roll);
      if ((frontPass && cp.z >= 0) || (!frontPass && cp.z < 0)) {
        const cs = project3D(cp, cx, cy, sc, fov);
        const col = isLight
          ? (useBrandLight ? `rgb(${gr},${gg},${gb})` : `rgb(${(gr * 0.55) | 0},${(gg * 0.55) | 0},${(gb * 0.55) | 0})`)
          : `rgb(${Math.min(255, gr + 30)},${Math.min(255, gg + 30)},${Math.min(255, gb + 30)})`;
        parts.push(`<circle cx="${cs.x.toFixed(1)}" cy="${cs.y.toFixed(1)}" r="${frontPass ? 6.5 : 4.5}" fill="${col}" fill-opacity="0.28"/>`);
        parts.push(`<circle cx="${cs.x.toFixed(1)}" cy="${cs.y.toFixed(1)}" r="${frontPass ? 2.4 : 1.6}" fill="${col}"/>`);
      }
    }
  }

  if (frontPass) {
    for (let i = 0; i < palette.moteCount; i++) {
      const a = (i / palette.moteCount) * Math.PI * 2 + 0.3;
      const rad = (70 + (i % 5) * 12) * sc;
      const mx = cx + Math.cos(a) * rad;
      const my = cy + Math.sin(a) * (rad * 0.65);
      const use2 = i % 3 === 0 && !useBrandLight;
      const mr = use2 ? g2r : gr;
      const mg = use2 ? g2g : gg;
      const mb = use2 ? g2b : gb;
      const fill = isLight
        ? (useBrandLight ? `rgba(${mr},${mg},${mb},0.34)` : `rgba(${(mr * 0.55) | 0},${(mg * 0.55) | 0},${(mb * 0.55) | 0},0.34)`)
        : `rgba(${mr},${mg},${mb},0.42)`;
      const r = (0.85 + (i % 3) * 0.4) * sc;
      parts.push(`<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}"/>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" class="ind-orbit-svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">${parts.join("")}</svg>`;
}
