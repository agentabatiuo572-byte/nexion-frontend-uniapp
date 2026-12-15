// @ts-nocheck — 绘制代码原样移植自设计稿 uvel-v1-redesign（性能版）的 TIERS 与 drawCrestScene，不改写以保证和设计稿逐像素一致。
// 唯一改动：两处 ctx.filter 模糊改走 withBlur。iOS WebKit 没有 canvas filter，那里在同尺寸草稿画布上画完再做软件高斯模糊（三次盒式模糊，σ 按画布像素，与 Chromium 的 filter 同单位）。

const NATIVE_FILTER = typeof CanvasRenderingContext2D !== "undefined" && "filter" in CanvasRenderingContext2D.prototype;

function boxSizes(sigma) {
  const wIdeal = Math.sqrt(12 * sigma * sigma / 3 + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map((i) => (i < m ? wl : wu));
}

function boxPass(src, dst, w, h, r, horizontal) {
  const n = horizontal ? w : h, lines = horizontal ? h : w;
  const step = horizontal ? 4 : w * 4, inv = 1 / (r + r + 1);
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * w * 4 : line * 4;
    for (let ch = 0; ch < 4; ch++) {
      // 画布外按透明计（与 filter 的 blur 一致）。
      let acc = 0;
      for (let k = 0; k <= Math.min(r, n - 1); k++) acc += src[base + k * step + ch];
      for (let i = 0; i < n; i++) {
        dst[base + i * step + ch] = acc * inv;
        if (i + r + 1 < n) acc += src[base + (i + r + 1) * step + ch];
        if (i - r >= 0) acc -= src[base + (i - r) * step + ch];
      }
    }
  }
}

function softBlur(ctx, sigma) {
  const { width: w, height: h } = ctx.canvas;
  const img = ctx.getImageData(0, 0, w, h), px = img.data;
  let a = new Float32Array(px.length), b = new Float32Array(px.length);
  for (let i = 0; i < px.length; i += 4) { const al = px[i + 3] / 255; a[i] = px[i] * al; a[i + 1] = px[i + 1] * al; a[i + 2] = px[i + 2] * al; a[i + 3] = px[i + 3]; }
  for (const size of boxSizes(sigma)) { const r = (size - 1) / 2; boxPass(a, b, w, h, r, true); boxPass(b, a, w, h, r, false); }
  for (let i = 0; i < px.length; i += 4) { const al = a[i + 3]; px[i + 3] = al; const k = al > 0 ? 255 / al : 0; px[i] = a[i] * k; px[i + 1] = a[i + 1] * k; px[i + 2] = a[i + 2] * k; }
  ctx.putImageData(img, 0, 0);
}

function withBlur(ctx, sigma, draw) {
  if (NATIVE_FILTER) { ctx.save(); ctx.filter = `blur(${sigma}px)`; draw(ctx); ctx.restore(); return; }
  const scratch = document.createElement("canvas");
  scratch.width = ctx.canvas.width; scratch.height = ctx.canvas.height;
  const sctx = scratch.getContext("2d");
  sctx.setTransform(ctx.getTransform());
  draw(sctx);
  softBlur(sctx, sigma);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(scratch, 0, 0); ctx.restore();
}

export const TIERS = [
  {
    level: 0, code: "V0", roman: "0", dormant: true,
    nameZh: "素石原胚", nameEn: "RAW GRAPHITE",
    kicker: "BASE TIER 00 · GENESIS",
    statusTag: "TIER 00 · BASE",
    headline: "欢迎成为 V0 用户",
    foilLabel: "V0 基础礼遇",
    foilNote: "升级解锁 V1 礼包",
    passCode: "BASE · V0-00",
    advisorRole: "专属顾问 · 基础支持",
    specLine: "MATTE BILLET · STATIC · ZERO FX",
    // Quiet Neutral Matte Palette
    accent: "#A4B0AA", accentRgb: "164, 176, 170",
    accentLight: "#4B5751", accentLightRgb: "75, 87, 81",
    foil: "#B8C0BC", foilRgb: "184, 192, 188",
    vGradDark: "linear-gradient(180deg, #E2E7E4 12%, #9EA8A3 62%, #6E7873 100%)",
    vGradLight: "linear-gradient(180deg, #2C3430 12%, #4E5953 68%, #6D7872 100%)",
    ctaBg: "linear-gradient(180deg, #E2E7E4 0%, #CFD6D2 58%, #BCC4C0 100%)",
    ctaFg: "#111614", ctaShadow: "rgba(0, 0, 0, 0.28)",
    // Plain Dormant Matte Circular Disc
    shape: "disc", sides: 36, depth: 4.5, rOut: 50, rMid: 45, rIn: 38.5,
    metalBase: [78, 84, 81], metalSpec: [58, 60, 58],
    metalLightBase: [148, 154, 151], metalLightSpec: [62, 64, 62],
    wellColors: ["#1A1E1C", "#121514", "#0C0F0E"],
    crystalStops: ["#D2DAD6", "#A4AEA9", "#78827D"],
    crystalSide: ["#545C58", "#3C423F"],
    glowRgb: [152, 164, 158], glow2Rgb: [110, 120, 115],
    hardware: "none",
    rings: [],
    glintVertices: [], ticks: 48, moteCount: 0
  },
  {
    level: 1, code: "V1", roman: "I",
    nameZh: "钛金初启", nameEn: "RAW TITANIUM",
    kicker: "TIER 01 · ENTRY PRIVILEGE",
    statusTag: "TIER 01 VERIFIED",
    passCode: "PASS · V1-01",
    advisorRole: "专属顾问 · VIP Concierge",
    specLine: "6-FACET CNC · 2 GIMBALS · GRADE-5 TI",
    // Visual Palette
    accent: "#B8FF2C", accentRgb: "184, 255, 44",
    accentLight: "#15803D", accentLightRgb: "21, 128, 61",
    foil: "#E8D29E", foilRgb: "232, 210, 158",
    vGradDark: "linear-gradient(180deg, #FFFFFF 8%, #DCFA9F 54%, #9EEA12 100%)",
    vGradLight: "linear-gradient(180deg, #09120D 12%, #153121 62%, #1E6B38 100%)",
    ctaBg: "linear-gradient(180deg, #CEFF4E 0%, #B2F520 55%, #9CE50E 100%)",
    ctaFg: "#071005", ctaShadow: "rgba(178, 245, 32, 0.30)",
    // 3D Metallurgy & Geometry
    shape: "hex", sides: 6, depth: 7.5, rOut: 54, rMid: 47, rIn: 39.5,
    metalBase: [110, 118, 114], metalSpec: [138, 144, 140],
    metalLightBase: [138, 146, 142], metalLightSpec: [116, 118, 116],
    wellColors: ["#1A231E", "#0B100D", "#050706"],
    crystalStops: ["#F7FFDC", "#BDFF33", "#6ED80A"],
    crystalSide: ["#4D9E08", "#357404"],
    glowRgb: [184, 255, 44], glow2Rgb: [86, 200, 32],
    hardware: "slot", // 6 o'clock milled laser slot
    rings: [
      { r: 84, pitch: 1.08, roll: 0.42, speed: 0.22, accent: true, comets: 1 },
      { r: 72, pitch: 1.24, roll: -0.68, speed: -0.26, accent: false, comets: 0 }
    ],
    glintVertices: [1], ticks: 60, moteCount: 16
  },
  {
    level: 2, code: "V2", roman: "II",
    nameZh: "冰川锆钢", nameEn: "GLACIER COBALT",
    kicker: "TIER 02 · ZIRCONIUM STEEL",
    statusTag: "TIER 02 VERIFIED",
    passCode: "PASS · V2-02",
    advisorRole: "专属顾问 · Priority Desk",
    specLine: "LUGGED HEX · DUAL NODES · ZIRCONIUM",
    accent: "#38F2D0", accentRgb: "56, 242, 208",
    accentLight: "#0E7490", accentLightRgb: "14, 116, 144",
    foil: "#B8E6E0", foilRgb: "184, 230, 224",
    vGradDark: "linear-gradient(180deg, #FFFFFF 8%, #B2FFF0 52%, #24D8BE 100%)",
    vGradLight: "linear-gradient(180deg, #09181D 10%, #11414D 62%, #0E7490 100%)",
    ctaBg: "linear-gradient(180deg, #6CFFE6 0%, #30EBC9 55%, #16CEAE 100%)",
    ctaFg: "#041614", ctaShadow: "rgba(56, 242, 208, 0.30)",
    shape: "lugHex", sides: 6, depth: 8.2, rOut: 55, rMid: 47.5, rIn: 40,
    metalBase: [118, 134, 144], metalSpec: [132, 142, 148],
    metalLightBase: [134, 152, 162], metalLightSpec: [118, 120, 120],
    wellColors: ["#152429", "#091216", "#04080A"],
    crystalStops: ["#E8FFFB", "#4DF8DC", "#0FB8A2"],
    crystalSide: ["#0B877A", "#075E56"],
    glowRgb: [56, 242, 208], glow2Rgb: [56, 189, 248],
    hardware: "lugs", // twin vertical CNC titanium clamps at 12 & 6
    rings: [
      { r: 86, pitch: 1.04, roll: 0.48, speed: 0.26, accent: true, comets: 2 },
      { r: 74, pitch: 1.22, roll: -0.58, speed: -0.3, accent: false, comets: 1 }
    ],
    glintVertices: [0, 1], ticks: 72, moteCount: 18
  },
  {
    level: 3, code: "V3", roman: "III",
    nameZh: "翡冷翠钛", nameEn: "VERIDIAN ROYAL",
    kicker: "TIER 03 · ROYAL OCTAGON",
    statusTag: "TIER 03 VERIFIED",
    passCode: "PASS · V3-03",
    advisorRole: "高级专属顾问 · Senior Desk",
    specLine: "8-FACET OAK · 4 SCREWS · 3 RINGS",
    accent: "#28F088", accentRgb: "40, 240, 136",
    accentLight: "#047857", accentLightRgb: "4, 120, 87",
    foil: "#BEE8C8", foilRgb: "190, 232, 200",
    vGradDark: "linear-gradient(180deg, #F6FFF8 8%, #98FFC8 52%, #1AD978 100%)",
    vGradLight: "linear-gradient(180deg, #071A12 10%, #0E4932 62%, #059669 100%)",
    ctaBg: "linear-gradient(180deg, #62FFAA 0%, #24EA82 55%, #12CC6A 100%)",
    ctaFg: "#04180D", ctaShadow: "rgba(40, 240, 136, 0.30)",
    shape: "octagon", sides: 8, depth: 8.8, rOut: 56, rMid: 47.5, rIn: 39.5,
    metalBase: [94, 114, 104], metalSpec: [138, 152, 144],
    metalLightBase: [122, 142, 132], metalLightSpec: [126, 130, 126],
    wellColors: ["#11251C", "#07140E", "#030A07"],
    crystalStops: ["#EEFFF4", "#44F89B", "#0DA85A"],
    crystalSide: ["#0B7A43", "#07522D"],
    glowRgb: [40, 240, 136], glow2Rgb: [184, 255, 44],
    hardware: "screws4", // 4 Royal-Oak flush bezel screws
    rings: [
      { r: 89, pitch: 1.02, roll: 0.36, speed: 0.24, accent: true, comets: 2 },
      { r: 78, pitch: 1.24, roll: -0.52, speed: -0.28, accent: false, comets: 1 },
      { r: 68, pitch: 0.78, roll: 0.95, speed: 0.34, accent: true, comets: 0 }
    ],
    glintVertices: [1, 5], ticks: 72, moteCount: 22
  },
  {
    level: 4, code: "V4", roman: "IV",
    nameZh: "香槟金匠", nameEn: "CHAMPAGNE CHRONO",
    kicker: "TIER 04 · 18K CHAMPAGNE GOLD",
    statusTag: "TIER 04 · GOLD",
    passCode: "PASS · V4-04",
    advisorRole: "私人财富顾问 · Private Banker",
    specLine: "WINGED OCTAGON · 18K GOLD · 8 RIVETS",
    accent: "#FFD466", accentRgb: "255, 212, 102",
    accentLight: "#9A6700", accentLightRgb: "154, 103, 0",
    foil: "#F2D590", foilRgb: "242, 213, 144",
    vGradDark: "linear-gradient(180deg, #FFFDF5 8%, #FFE8A3 52%, #E5A92E 100%)",
    vGradLight: "linear-gradient(180deg, #241804 10%, #5C3D06 60%, #A16C08 100%)",
    ctaBg: "linear-gradient(180deg, #FFE494 0%, #F2C44D 55%, #DAA428 100%)",
    ctaFg: "#1A1203", ctaShadow: "rgba(242, 196, 77, 0.34)",
    shape: "wingedOctagon", sides: 8, depth: 9.2, rOut: 56, rMid: 47.5, rIn: 39.5,
    metalBase: [158, 132, 74], metalSpec: [98, 92, 68],
    metalLightBase: [168, 140, 78], metalLightSpec: [86, 84, 72],
    wellColors: ["#221C10", "#110E08", "#070604"],
    crystalStops: ["#FFFBE6", "#FFE078", "#CC8F16"],
    crystalSide: ["#94640D", "#634107"],
    glowRgb: [255, 212, 102], glow2Rgb: [245, 158, 11],
    hardware: "chronoWings", // Nautilus-inspired fluted lateral chronograph wings + 8 rivets
    rings: [
      { r: 90, pitch: 1.06, roll: 0.32, speed: 0.26, accent: true, comets: 2 },
      { r: 80, pitch: 1.24, roll: -0.62, speed: -0.32, accent: false, comets: 1 },
      { r: 70, pitch: 0.84, roll: 1.08, speed: 0.38, accent: true, comets: 1 }
    ],
    glintVertices: [1, 3], ticks: 72, moteCount: 24
  },
  {
    level: 5, code: "V5", roman: "V",
    nameZh: "玫瑰陨钛", nameEn: "ROSE METEORITE",
    kicker: "TIER 05 · 18K ROSE TITANIUM",
    statusTag: "TIER 05 · ROSE",
    passCode: "PASS · V5-05",
    advisorRole: "首席私人顾问 · Lead Concierge",
    specLine: "10-FACET DECAGON · APEX FINIALS · GYRO",
    accent: "#FFA882", accentRgb: "255, 168, 130",
    accentLight: "#B44A2C", accentLightRgb: "180, 74, 44",
    foil: "#F2C0AC", foilRgb: "242, 192, 172",
    vGradDark: "linear-gradient(180deg, #FFF7F4 8%, #FFCBB4 52%, #E67E56 100%)",
    vGradLight: "linear-gradient(180deg, #28100A 10%, #6A2A1A 60%, #B44A2C 100%)",
    ctaBg: "linear-gradient(180deg, #FFC6AC 0%, #F49670 55%, #DC744E 100%)",
    ctaFg: "#1F0A05", ctaShadow: "rgba(244, 150, 112, 0.34)",
    shape: "decagonFinials", sides: 10, depth: 9.8, rOut: 56.5, rMid: 48, rIn: 40,
    metalBase: [164, 108, 92], metalSpec: [92, 82, 76],
    metalLightBase: [172, 116, 100], metalLightSpec: [82, 76, 72],
    wellColors: ["#241714", "#120B0A", "#080504"],
    crystalStops: ["#FFF6F0", "#FFB896", "#D96642"],
    crystalSide: ["#9C4126", "#6B2916"],
    glowRgb: [255, 168, 130], glow2Rgb: [248, 113, 113],
    hardware: "finials", // sculpted sword-tip finials at 12 & 6 + 10 jewel dots
    rings: [
      { r: 92, pitch: 0.96, roll: 0.44, speed: 0.3, accent: true, comets: 2 },
      { r: 81, pitch: 1.28, roll: -0.46, speed: -0.34, accent: true, comets: 2 },
      { r: 71, pitch: 0.72, roll: 1.15, speed: 0.42, accent: false, comets: 1 }
    ],
    glintVertices: [0, 2, 7], ticks: 80, moteCount: 26
  },
  {
    level: 6, code: "V6", roman: "VI",
    nameZh: "紫晶星轨", nameEn: "AMETHYST PRISM",
    kicker: "TIER 06 · DICHROIC RHODIUM",
    statusTag: "TIER 06 · PRISM",
    passCode: "PASS · V6-06",
    advisorRole: "私享客户总监 · VIP Director",
    specLine: "12-FACET · 4 CLAWS · 4 RINGS",
    accent: "#C894FF", accentRgb: "200, 148, 255",
    accentLight: "#6D28D9", accentLightRgb: "109, 40, 217",
    foil: "#DCC6FF", foilRgb: "220, 198, 255",
    vGradDark: "linear-gradient(180deg, #FAF5FF 8%, #DFBFFF 50%, #9E62F8 100%)",
    vGradLight: "linear-gradient(180deg, #180A2E 10%, #451A8A 62%, #6D28D9 100%)",
    ctaBg: "linear-gradient(180deg, #DEC0FF 0%, #B87EFF 55%, #9554EE 100%)",
    ctaFg: "#140724", ctaShadow: "rgba(184, 126, 255, 0.36)",
    shape: "dodecagonClaws", sides: 12, depth: 10.2, rOut: 56, rMid: 47.5, rIn: 39.5,
    metalBase: [108, 102, 134], metalSpec: [132, 128, 120],
    metalLightBase: [122, 114, 152], metalLightSpec: [124, 124, 104],
    wellColors: ["#1D152E", "#0E0A18", "#06040B"],
    crystalStops: ["#F8F2FF", "#CE9BFF", "#68D8FF"],
    crystalSide: ["#6D35B8", "#3B1C6E"],
    glowRgb: [192, 132, 252], glow2Rgb: [96, 165, 250],
    hardware: "claws4", // 4 detached floating exoskeleton claw-brackets at 45° corners
    rings: [
      { r: 94, pitch: 1.02, roll: 0.28, speed: 0.28, accent: true, comets: 2 },
      { r: 84, pitch: 1.26, roll: -0.56, speed: -0.35, accent: false, comets: 2 },
      { r: 75, pitch: 0.78, roll: 1.05, speed: 0.42, accent: true, comets: 1 },
      { r: 67, pitch: 1.38, roll: 0.78, speed: -0.46, accent: false, comets: 1 }
    ],
    glintVertices: [1, 4, 8], ticks: 84, moteCount: 30
  },
  {
    level: 7, code: "V7", roman: "VII",
    nameZh: "苍穹铂钻", nameEn: "AETHER PLATINUM",
    kicker: "TIER 07 · 950 PLATINUM ARMILLARY",
    statusTag: "TIER 07 · PLATINUM",
    passCode: "PASS · V7-07",
    advisorRole: "私享官邸主管 · Private Office",
    specLine: "8-STAR OCTAGRAM · 950 PT · 4 RINGS",
    accent: "#8AF2FF", accentRgb: "138, 242, 255",
    accentLight: "#0369A1", accentLightRgb: "3, 105, 161",
    foil: "#D4EEFA", foilRgb: "212, 238, 250",
    vGradDark: "linear-gradient(180deg, #FFFFFF 6%, #C2F8FF 52%, #52D4F6 100%)",
    vGradLight: "linear-gradient(180deg, #071926 10%, #0C4A6E 60%, #0284C7 100%)",
    ctaBg: "linear-gradient(180deg, #E2FCFF 0%, #8CEEFF 52%, #44D0F4 100%)",
    ctaFg: "#041620", ctaShadow: "rgba(138, 242, 255, 0.38)",
    shape: "octagram", sides: 16, depth: 10.6, rOut: 61, rMid: 49, rIn: 40,
    metalBase: [152, 168, 182], metalSpec: [104, 88, 74],
    metalLightBase: [156, 174, 188], metalLightSpec: [98, 82, 68],
    wellColors: ["#122130", "#081018", "#03070C"],
    crystalStops: ["#FFFFFF", "#98F4FF", "#88FF72"],
    crystalSide: ["#188FB8", "#0D5574"],
    glowRgb: [138, 242, 255], glow2Rgb: [184, 255, 110],
    hardware: "octagramPins", // 8-point interlocking star cage + diamond vertex nodes
    rings: [
      { r: 95, pitch: 0.94, roll: 0.22, speed: 0.3, accent: true, comets: 2 },
      { r: 86, pitch: 1.28, roll: -0.48, speed: -0.36, accent: false, comets: 2 },
      { r: 78, pitch: 0.68, roll: 1.12, speed: 0.44, accent: true, comets: 2 },
      { r: 70, pitch: 1.38, roll: 0.85, speed: -0.48, accent: false, comets: 1 }
    ],
    glintVertices: [0, 4, 8, 12], ticks: 96, moteCount: 34
  },
  {
    level: 8, code: "V8", roman: "VIII",
    nameZh: "黑曜奇点", nameEn: "OBSIDIAN SINGULARITY",
    kicker: "APEX TIER 08 · GRAND COMPLICATION",
    statusTag: "APEX · V8 SOVEREIGN",
    passCode: "PASS · V8-APEX",
    advisorRole: "至尊私人官邸 · Sovereign Office",
    specLine: "12-TURBINE · CROWN · 5 ARMILLARY",
    accent: "#FFE066", accentRgb: "255, 224, 102",
    accentLight: "#8A5A00", accentLightRgb: "138, 90, 0",
    foil: "#FFE394", foilRgb: "255, 227, 148",
    vGradDark: "linear-gradient(180deg, #FFFFFF 4%, #FFF0B3 42%, #F5B82E 78%, #C4FF4D 100%)",
    vGradLight: "linear-gradient(180deg, #1A1202 8%, #543704 54%, #9E6806 100%)",
    ctaBg: "linear-gradient(135deg, #FFF0A8 0%, #FFD452 46%, #E5A21A 100%)",
    ctaFg: "#140D02", ctaShadow: "rgba(255, 212, 82, 0.44)",
    shape: "singularityCrown", sides: 12, depth: 11.4, rOut: 57, rMid: 48.5, rIn: 40.5,
    metalBase: [38, 40, 38], metalSpec: [216, 178, 86], // Forged Meteorite Obsidian lined with 24K Gold!
    metalLightBase: [46, 48, 44], metalLightSpec: [208, 168, 76],
    wellColors: ["#1F1A0F", "#0D0B07", "#040403"],
    crystalStops: ["#FFFFFF", "#FFE88A", "#C4FF4D"],
    crystalSide: ["#B88212", "#6E4B06"],
    glowRgb: [255, 216, 92], glow2Rgb: [184, 255, 44],
    hardware: "singularity", // 12-blade outer CNC turbine fins + levitating geometric 3-prong apex crown!
    rings: [
      { r: 98, pitch: 0.96, roll: 0.18, speed: 0.32, accent: true, comets: 3 },
      { r: 89, pitch: 1.28, roll: -0.45, speed: -0.38, accent: false, comets: 2 },
      { r: 81, pitch: 0.68, roll: 1.06, speed: 0.46, accent: true, comets: 2 },
      { r: 73, pitch: 1.38, roll: 0.78, speed: -0.5, accent: false, comets: 2 },
      { r: 65, pitch: 0.42, roll: -1.18, speed: 0.56, accent: true, comets: 1 }
    ],
    glintVertices: [0, 2, 4, 6, 8, 10], ticks: 96, moteCount: 42
  }
];

/* =========================================================================
   ARCHITECTURAL 3D ROMAN NUMERAL POLYGON ENGINE (I → VIII)
   Every glyph is custom-proportioned inside r=39 sapphire chamber — zero crowding!
   ========================================================================= */
function rectPoly(cx, cy, w, h) {
  const hw = w * 0.5, hh = h * 0.5;
  return [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]];
}

function makePillarI(cx, h, stemW, serifW, serifH) {
  const hh = h * 0.5, hs = stemW * 0.5, hw = serifW * 0.5;
  return [
    [cx - hw, -hh], [cx + hw, -hh],
    [cx + hw, -hh + serifH], [cx + hs, -hh + serifH + 1.4],
    [cx + hs * 0.92, hh - serifH - 1.4], [cx + hw, hh - serifH],
    [cx + hw, hh], [cx - hw, hh],
    [cx - hw, hh - serifH], [cx - hs * 0.92, hh - serifH - 1.4],
    [cx - hs, -hh + serifH + 1.4], [cx - hw, -hh + serifH]
  ];
}

function makeChevronV(cx, h, topSpan, strokeW) {
  const hh = h * 0.5;
  const hw = topSpan * 0.5;
  const tipW = strokeW * 0.42;
  return [
    [cx - hw, -hh],
    [cx - hw + strokeW * 1.15, -hh],
    [cx, hh - strokeW * 1.05],
    [cx + hw - strokeW * 1.15, -hh],
    [cx + hw, -hh],
    [cx + tipW, hh],
    [cx - tipW, hh]
  ];
}

const ROMAN_CACHE = {};
function getRomanPolygons(roman) {
  if (ROMAN_CACHE[roman]) return ROMAN_CACHE[roman];
  let polys = [];
  let ridges = [];

  switch (roman) {
    case "0": {
      // Architectural Braun/Leica geometric zero ring (outer + inner cutout rendered with evenodd)
      const outer = [], inner = [];
      const steps = 28;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        outer.push([Math.cos(a) * 13.8, Math.sin(a) * 19.2]);
        inner.push([Math.cos(a) * 7.6, Math.sin(a) * 12.8]);
      }
      ROMAN_CACHE[roman] = { polys: [], ridges: [], compoundZero: { outer, inner } };
      return ROMAN_CACHE[roman];
    }
    case "I":
      polys = [makePillarI(0, 42, 10.6, 21.5, 4.4)];
      ridges = [[[0, -18.5], [1.5, 0], [0, 18.5], [-1.5, 0]]];
      break;
    case "II":
      polys = [
        makePillarI(-8.2, 38, 6.4, 12.2, 3.6),
        makePillarI(8.2, 38, 6.4, 12.2, 3.6),
        rectPoly(0, -17.3, 28, 3.3),
        rectPoly(0, 17.3, 28, 3.3)
      ];
      ridges = [
        [[-8.2, -15], [-7.2, 0], [-8.2, 15], [-9.2, 0]],
        [[8.2, -15], [9.2, 0], [8.2, 15], [7.2, 0]]
      ];
      break;
    case "III":
      polys = [
        makePillarI(-12.2, 36, 5.2, 9.5, 3.0),
        makePillarI(0, 36, 5.2, 9.5, 3.0),
        makePillarI(12.2, 36, 5.2, 9.5, 3.0),
        rectPoly(0, -16.5, 34, 3.0),
        rectPoly(0, 16.5, 34, 3.0)
      ];
      ridges = [
        [[-12.2, -14], [-11.5, 0], [-12.2, 14], [-12.9, 0]],
        [[0, -14], [0.7, 0], [0, 14], [-0.7, 0]],
        [[12.2, -14], [12.9, 0], [12.2, 14], [11.5, 0]]
      ];
      break;
    case "IV":
      polys = [
        makePillarI(-13.8, 34, 5.6, 10.5, 3.2),
        makeChevronV(6.2, 34, 24, 5.4),
        rectPoly(-3.2, -15.6, 8.2, 2.8),
        rectPoly(15.6, -15.6, 8.2, 2.8)
      ];
      ridges = [[[-13.8, -13], [-13, 0], [-13.8, 13], [-14.6, 0]]];
      break;
    case "V":
      polys = [
        makeChevronV(0, 38, 32, 6.8),
        rectPoly(-13.2, -17.3, 9.8, 3.2),
        rectPoly(13.2, -17.3, 9.8, 3.2)
      ];
      ridges = [[[-12.2, -14], [0, 14.5], [12.2, -14], [10.4, -14], [0, 11], [-10.4, -14]]];
      break;
    case "VI":
      polys = [
        makeChevronV(-6.2, 34, 24, 5.4),
        rectPoly(-15.6, -15.6, 8.2, 2.8),
        rectPoly(3.2, -15.6, 8.2, 2.8),
        makePillarI(13.8, 34, 5.6, 10.5, 3.2)
      ];
      ridges = [[[13.8, -13], [14.6, 0], [13.8, 13], [13, 0]]];
      break;
    case "VII":
      polys = [
        makeChevronV(-10.5, 31, 21, 4.8),
        rectPoly(-18.6, -14.2, 7.2, 2.5),
        rectPoly(-2.4, -14.2, 7.2, 2.5),
        makePillarI(6.6, 31, 4.5, 8.2, 2.7),
        makePillarI(15.6, 31, 4.5, 8.2, 2.7),
        rectPoly(11.1, -14.2, 16.5, 2.5),
        rectPoly(11.1, 14.2, 16.5, 2.5)
      ];
      ridges = [
        [[6.6, -11.5], [7.2, 0], [6.6, 11.5], [6.0, 0]],
        [[15.6, -11.5], [16.2, 0], [15.6, 11.5], [15.0, 0]]
      ];
      break;
    case "VIII":
      // Sovereign Imperial Framed Monogram VIII — matching serif craft across V and III
      polys = [
        makeChevronV(-13.4, 27, 18.4, 4.4),
        rectPoly(-20.4, -12.3, 6.2, 2.3),
        rectPoly(-6.4, -12.3, 6.2, 2.3),
        makePillarI(1.8, 27, 3.8, 6.8, 2.3),
        makePillarI(10.0, 27, 3.8, 6.8, 2.3),
        makePillarI(18.2, 27, 3.8, 6.8, 2.3),
        rectPoly(-0.4, -16.8, 44.5, 2.2),
        rectPoly(-0.4, 16.8, 44.5, 2.2)
      ];
      ridges = [
        [[1.8, -10], [2.3, 0], [1.8, 10], [1.3, 0]],
        [[10.0, -10], [10.5, 0], [10.0, 10], [9.5, 0]],
        [[18.2, -10], [18.7, 0], [18.2, 10], [17.7, 0]]
      ];
      break;
  }

  ROMAN_CACHE[roman] = { polys, ridges };
  return ROMAN_CACHE[roman];
}

/* =========================================================================
   SHARED 3D HOROLOGICAL CREST RENDERER (V1 → V8)
   Used by BOTH iPhone Optical Chambers AND the 8-Specimen Collection Wall
   ========================================================================= */
function rot3D(x, y, z, yaw, pitch, roll = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  let x1 = x * cy - z * sy;
  let z1 = x * sy + z * cy;
  let y1 = y;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  let y2 = y1 * cp - z1 * sp;
  let z2 = y1 * sp + z1 * cp;
  let x2 = x1;
  if (roll !== 0) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const xr = x2 * cr - y2 * sr;
    const yr = x2 * sr + y2 * cr;
    x2 = xr; y2 = yr;
  }
  return { x: x2, y: y2, z: z2 };
}

function project3D(pt, cx, cy, scaleMult, fov = 440) {
  const s = (fov / (fov - pt.z)) * scaleMult;
  return { x: cx + pt.x * s, y: cy + pt.y * s, z: pt.z, s };
}

function buildChassisOutline(tier) {
  const pts = [];
  if (tier.shape === "octagram") {
    // Interlocking 8-pointed Star-Cut Sovereign Octagram (16 alternating outer/valley vertices)
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      const mult = i % 2 === 0 ? 1.0 : 0.805;
      pts.push({ x: Math.cos(a) * mult, y: Math.sin(a) * mult });
    }
  } else {
    const n = tier.sides;
    const offset = n === 8 ? Math.PI / 8 : -Math.PI / 2;
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n + offset;
      pts.push({ x: Math.cos(a), y: Math.sin(a) });
    }
  }
  return pts;
}

function buildInnerWellOutline(tier) {
  const n = tier.shape === "octagram" ? 8 : tier.sides;
  const offset = n === 8 ? Math.PI / 8 : -Math.PI / 2;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n + offset;
    pts.push({ x: Math.cos(a), y: Math.sin(a) });
  }
  return pts;
}

export function drawCrestScene(ctx, w, h, tier, state, isLight, opts = {}) {
  const cx = opts.cx ?? w * 0.5;
  const cy = opts.cy ?? h * 0.43;
  const sc = opts.scale ?? 1.0;
  const t = state.t;
  const px = state.px;
  const py = state.py;
  const yaw = state.yaw;
  const pitch = state.pitch;
  const pulse = tier.dormant ? 0 : (state.pulse || 0);
  const floatY = tier.dormant ? 0 : Math.sin(t * 1.45 + tier.level * 0.7) * 2.8;

  const [gr, gg, gb] = tier.glowRgb;
  const [g2r, g2g, g2b] = tier.glow2Rgb;

  ctx.clearRect(0, 0, w, h);
  // Layers: "bg" dial + glow, "back" rear orbits, "crest" the badge, "front" front orbits + dust.
  const layer = opts.layer || "all";
  const want = (k) => layer === "all" || layer === k;

  if (want("bg")) {
  // 1. HOROLOGICAL RADIAL SUNRAY LATHE DIAL FLOOR
  ctx.save();
  ctx.translate(cx, cy);
  const dialRings = [42, 68, 92, 114, 136];
  for (const rr of dialRings) {
    ctx.beginPath();
    ctx.arc(0, 0, rr * sc, 0, Math.PI * 2);
    ctx.strokeStyle = isLight ? "rgba(16, 28, 20, 0.052)" : "rgba(255, 255, 255, 0.042)";
    ctx.lineWidth = rr === 92 ? 0.9 : 0.6;
    ctx.stroke();
  }

  // Precision Bezel Graduation Ticks
  const tickCount = tier.ticks;
  for (let i = 0; i < tickCount; i++) {
    const a = (i / tickCount) * Math.PI * 2;
    const major = i % (tickCount / 12) === 0;
    const r1 = (major ? 98 : 103) * sc;
    const r2 = 109 * sc;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.strokeStyle = major
      ? (isLight ? `rgba(${gr * 0.45 | 0}, ${gg * 0.45 | 0}, ${gb * 0.45 | 0}, 0.34)` : `rgba(${gr}, ${gg}, ${gb}, 0.38)`)
      : (isLight ? "rgba(18, 30, 22, 0.09)" : "rgba(255, 255, 255, 0.095)");
    ctx.lineWidth = major ? 1.15 : 0.6;
    ctx.stroke();
  }

  // Feathered Anisotropic Brushed Cone Reflection (omitted on dormant V0)
  if (!tier.dormant) {
    const sheenAng = Math.atan2(py - 0.4, px - 0.5);
    withBlur(ctx, 16, (ctx) => {
    ctx.rotate(sheenAng);
    const cone = ctx.createRadialGradient(0, 0, 12 * sc, 0, 0, 128 * sc);
    cone.addColorStop(0, isLight ? "rgba(255,255,255,0.44)" : `rgba(${gr}, ${gg}, ${gb}, 0.09)`);
    cone.addColorStop(0.55, isLight ? `rgba(${gr}, ${gg}, ${gb}, 0.1)` : "rgba(255,255,255,0.04)");
    cone.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 128 * sc, -0.45, 0.45); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 128 * sc, Math.PI - 0.45, Math.PI + 0.45); ctx.closePath(); ctx.fill();
    });
  }
  ctx.restore();

  // 2. VOLUMETRIC CAUSTIC BLOOM BEHIND MONOLITH (silent on dormant V0; scales V1 → V8)
  if (!tier.dormant) {
    const glowR = (88 + tier.level * 3.8 + pulse * 24) * sc;
    const bloom = ctx.createRadialGradient(cx, cy, 4, cx, cy, glowR);
    if (isLight) {
      bloom.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, ${0.26 + tier.level * 0.015 + pulse * 0.16})`);
      bloom.addColorStop(0.48, `rgba(${g2r}, ${g2g}, ${g2b}, 0.09)`);
      bloom.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      bloom.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, ${0.30 + tier.level * 0.018 + pulse * 0.2})`);
      bloom.addColorStop(0.44, `rgba(${g2r}, ${g2g}, ${g2b}, ${0.10 + tier.level * 0.008})`);
      bloom.addColorStop(1, "rgba(0,0,0,0)");
    }
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();
  }

  // V8 Singularity Gravitational Corona Halo
  if (tier.level === 8) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.24);
    const corona = ctx.createRadialGradient(0, 0, 52 * sc, 0, 0, 86 * sc);
    corona.addColorStop(0, "rgba(255, 224, 102, 0)");
    corona.addColorStop(0.55, isLight ? "rgba(196, 148, 34, 0.16)" : "rgba(255, 214, 92, 0.20)");
    corona.addColorStop(0.76, isLight ? "rgba(22, 163, 74, 0.08)" : "rgba(184, 255, 44, 0.11)");
    corona.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(0, 0, 86 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  } // end "bg" layer

  // 3. ORBITAL HOROLOGICAL ARMILLARY RINGS (Depth-sorted Back / Front)
  const drawRings = (frontPass) => {
    for (let ri = 0; ri < tier.rings.length; ri++) {
      const ring = tier.rings[ri];
      const rYaw = yaw * (0.65 - ri * 0.08) + t * ring.speed;
      const rPitch = ring.pitch + pitch * 0.55;
      const segs = 64;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const p0 = rot3D(Math.cos(a0) * ring.r, Math.sin(a0) * ring.r, 0, rYaw, rPitch, ring.roll);
        const p1 = rot3D(Math.cos(a1) * ring.r, Math.sin(a1) * ring.r, 0, rYaw, rPitch, ring.roll);
        const zMid = (p0.z + p1.z) * 0.5;
        if ((frontPass && zMid < 0) || (!frontPass && zMid >= 0)) continue;

        const s0 = project3D(p0, cx, cy, sc);
        const s1 = project3D(p1, cx, cy, sc);
        const depthA = Math.max(0.12, Math.min(1, (zMid + ring.r) / (ring.r * 2)));

        ctx.beginPath();
        ctx.moveTo(s0.x, s0.y);
        ctx.lineTo(s1.x, s1.y);
        if (ring.accent) {
          const useSecondary = tier.level >= 6 && ri === 2;
          const cr = useSecondary ? g2r : gr;
          const cg = useSecondary ? g2g : gg;
          const cb = useSecondary ? g2b : gb;
          ctx.strokeStyle = isLight
            ? `rgba(${cr * 0.52 | 0}, ${cg * 0.52 | 0}, ${cb * 0.52 | 0}, ${0.15 + depthA * 0.45})`
            : `rgba(${cr}, ${cg}, ${cb}, ${0.14 + depthA * 0.54})`;
          ctx.lineWidth = (frontPass ? 1.3 : 0.8) * Math.max(0.8, sc);
        } else {
          ctx.strokeStyle = isLight
            ? `rgba(18, 30, 22, ${0.08 + depthA * 0.24})`
            : `rgba(232, 238, 234, ${0.08 + depthA * 0.28})`;
          ctx.lineWidth = (frontPass ? 0.95 : 0.65) * Math.max(0.8, sc);
        }
        ctx.stroke();
      }

      // Orbiting Luminous Comets / Satellites
      for (let c = 0; c < ring.comets; c++) {
        const ca = t * (1.05 + ri * 0.22) * (ri % 2 ? -1 : 1) + (c * Math.PI * 2) / ring.comets;
        const cp = rot3D(Math.cos(ca) * ring.r, Math.sin(ca) * ring.r, 0, rYaw, rPitch, ring.roll);
        if ((frontPass && cp.z >= 0) || (!frontPass && cp.z < 0)) {
          const cs = project3D(cp, cx, cy, sc);
          ctx.save();
          ctx.fillStyle = isLight ? `rgb(${gr * 0.55 | 0}, ${gg * 0.55 | 0}, ${gb * 0.55 | 0})` : `rgb(${Math.min(255, gr + 30)}, ${Math.min(255, gg + 30)}, ${Math.min(255, gb + 30)})`;
          ctx.shadowColor = `rgba(${gr}, ${gg}, ${gb}, 0.92)`;
          ctx.shadowBlur = 9 * sc;
          ctx.beginPath();
          ctx.arc(cs.x, cs.y, (frontPass ? 2.5 : 1.7) * sc, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  };

  // PASS A: Back Halves of Orbital Armillary Rings
  if (want("back")) drawRings(false);

  if (want("crest")) {

  // 4. PRE-CHASSIS EXTERNAL ARCHITECTURAL HARDWARE (Wings, Lugs, Claws, Turbine Blades, Crown)
  const proj = (x, y, z) => project3D(rot3D(x, y + floatY, z, yaw, pitch), cx, cy, sc);

  // Helper for drawing a 3D metallic quad strip with alloy shading
  const fillMetallicQuad = (pts3D, lumBoost = 0, forceGold = false) => {
    const p2 = pts3D.map(([x, y, z]) => proj(x, y, z));
    const base = forceGold
      ? (isLight ? [146, 104, 24] : [188, 150, 62])
      : (isLight ? tier.metalLightBase : tier.metalBase);
    const spec = forceGold
      ? (isLight ? [92, 86, 52] : [68, 72, 54])
      : (isLight ? tier.metalLightSpec : tier.metalSpec);
    const sVal = Math.max(0.1, Math.min(1, 0.52 + lumBoost + (px - 0.5) * 0.5));
    const r = Math.min(255, Math.round(base[0] + spec[0] * sVal));
    const g = Math.min(255, Math.round(base[1] + spec[1] * sVal));
    const b = Math.min(255, Math.round(base[2] + spec[2] * sVal));
    ctx.beginPath();
    p2.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fill();
    ctx.strokeStyle = forceGold
      ? (isLight ? "rgba(92, 62, 10, 0.42)" : "rgba(255, 244, 196, 0.58)")
      : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 0.65;
    ctx.stroke();
  };

  // Grounded Cast Shadow
  withBlur(ctx, 11, (ctx) => {
  ctx.fillStyle = isLight ? "rgba(12, 24, 18, 0.16)" : "rgba(0, 0, 0, 0.64)";
  ctx.beginPath();
  ctx.ellipse(cx + yaw * 14 * sc, cy + 58 * sc, 45 * sc, 10.5 * sc, 0, 0, Math.PI * 2);
  ctx.fill();
  });

  // V2: Twin Top & Bottom CNC Titanium Clamp Lugs
  if (tier.hardware === "lugs") {
    for (const sgn of [-1, 1]) {
      fillMetallicQuad([[-11, sgn * 48, 4], [11, sgn * 48, 4], [7.5, sgn * 63.5, 1.5], [-7.5, sgn * 63.5, 1.5]], 0.25);
      fillMetallicQuad([[-7.5, sgn * 63.5, 1.5], [7.5, sgn * 63.5, 1.5], [6, sgn * 63.5, -5], [-6, sgn * 63.5, -5]], -0.15);
    }
  }

  // V4: Twin Fluted Lateral Chronograph Crown Wings (Patek Nautilus homage)
  if (tier.hardware === "chronoWings") {
    for (const sgn of [-1, 1]) {
      fillMetallicQuad([[sgn * 48, -16, 4], [sgn * 65.5, -9, 1], [sgn * 65.5, 9, 1], [sgn * 48, 16, 4]], sgn * 0.18 + 0.15);
      fillMetallicQuad([[sgn * 54, -10, 5.5], [sgn * 62, -6, 3.5], [sgn * 62, 6, 3.5], [sgn * 54, 10, 5.5]], 0.35);
    }
  }

  // V5: Diamond-Cut Apex & Nadir Finials + Side Fluted Arcs
  if (tier.hardware === "finials") {
    for (const sgn of [-1, 1]) {
      // Left & right diamond sword facet at 12 & 6 o'clock
      fillMetallicQuad([[0, sgn * 72, 3], [-12, sgn * 53, 5], [0, sgn * 56, 7.5]], 0.35);
      fillMetallicQuad([[0, sgn * 72, 3], [12, sgn * 53, 5], [0, sgn * 56, 7.5]], 0.05);
      // Side micro-guards
      fillMetallicQuad([[sgn * 53, -11, 3], [sgn * 63, -5, 1], [sgn * 63, 5, 1], [sgn * 53, 11, 3]], 0.2);
    }
  }

  // V6: 4 Detached Floating Titanium Exoskeleton Claw-Brackets at 45° diagonals
  if (tier.hardware === "claws4") {
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      const c = Math.cos(ang), s = Math.sin(ang);
      const tx = -s, ty = c; // tangent
      const rA = 61, rB = 69.5, span = 12;
      fillMetallicQuad([
        [c * rA - tx * span, s * rA - ty * span, 4],
        [c * rB - tx * (span * 0.72), s * rB - ty * (span * 0.72), 6],
        [c * rB + tx * (span * 0.72), s * rB + ty * (span * 0.72), 6],
        [c * rA + tx * span, s * rA + ty * span, 4]
      ], (k % 2 ? 0.25 : 0.05));
    }
  }

  // V8: GRAND COMPLICATION 12-BLADE FORGED OBSIDIAN-GOLD TURBINE + LEVITATING SOVEREIGN CROWN
  if (tier.hardware === "singularity") {
    const turbRot = t * 0.16;
    for (let b = 0; b < 12; b++) {
      const a = (b * Math.PI * 2) / 12 + turbRot;
      const aNext = a + 0.22;
      const r0 = 56.5, r1 = 69.5;
      const isGoldBlade = b % 2 === 0;
      fillMetallicQuad([
        [Math.cos(a) * r0, Math.sin(a) * r0, 2],
        [Math.cos(a + 0.07) * r1, Math.sin(a + 0.07) * r1, 4.5],
        [Math.cos(aNext) * (r1 - 2.5), Math.sin(aNext) * (r1 - 2.5), 1.5],
        [Math.cos(aNext - 0.05) * r0, Math.sin(aNext - 0.05) * r0, -1]
      ], 0.22 + Math.sin(a) * 0.18, isGoldBlade);
    }

    // Detached Levitating Architectural 3-Prong Sovereign Gold Crown above 12 o'clock
    const crY = -75 - Math.sin(t * 2.1) * 2.2;
    fillMetallicQuad([[-16, crY + 8, 4], [-21, crY - 2, 5.5], [-7, crY + 4, 5.5], [-10, crY + 9, 4]], 0.3, true);
    fillMetallicQuad([[16, crY + 8, 4], [21, crY - 2, 5.5], [7, crY + 4, 5.5], [10, crY + 9, 4]], 0.12, true);
    // Central diamond spire
    fillMetallicQuad([[0, crY - 8, 7.5], [-8, crY + 7, 5.5], [0, crY + 9, 6.5]], 0.45, true);
    fillMetallicQuad([[0, crY - 8, 7.5], [8, crY + 7, 5.5], [0, crY + 9, 6.5]], 0.15, true);
    // Tiny luminous diamond jewel hovering at crown peak
    const peakP = proj(0, crY - 12.5, 7.5);
    ctx.save();
    ctx.fillStyle = "#FFFFFF";
    ctx.shadowColor = "rgba(255, 224, 102, 0.95)";
    ctx.shadowBlur = 10 * sc;
    ctx.beginPath();
    ctx.arc(peakP.x, peakP.y, 2.2 * sc, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. TRUE 3D EXTRUDED CNC METALLIC CHASSIS
  const outerUnit = buildChassisOutline(tier);
  const wellUnit = buildInnerWellOutline(tier);
  const halfD = tier.depth;
  const frontOuter = outerUnit.map(p => proj(p.x * tier.rOut, p.y * tier.rOut, halfD));
  const backOuter  = outerUnit.map(p => proj(p.x * tier.rOut, p.y * tier.rOut, -halfD));
  const frontMid   = outerUnit.map(p => proj(p.x * tier.rMid, p.y * tier.rMid, halfD + 2.3));
  const frontIn    = wellUnit.map(p => proj(p.x * tier.rIn, p.y * tier.rIn, halfD - 1.2));

  const mBase = isLight ? tier.metalLightBase : tier.metalBase;
  const mSpec = isLight ? tier.metalLightSpec : tier.metalSpec;
  const nOut = outerUnit.length;

  // 5A. Extruded 3D Side Walls (Depth-Sorted Back-to-Front)
  const sides = [];
  for (let i = 0; i < nOut; i++) {
    const j = (i + 1) % nOut;
    const zAvg = (frontOuter[i].z + frontOuter[j].z + backOuter[i].z + backOuter[j].z) * 0.25;
    sides.push({ i, j, zAvg });
  }
  sides.sort((a, b) => a.zAvg - b.zAvg);

  for (const s of sides) {
    const a = frontOuter[s.i], b = frontOuter[s.j], c = backOuter[s.j], d = backOuter[s.i];
    const nx = (outerUnit[s.i].x + outerUnit[s.j].x) * 0.5;
    const ny = (outerUnit[s.i].y + outerUnit[s.j].y) * 0.5;
    const light = Math.max(0.12, Math.min(1, 0.48 + nx * (px - 0.5) * 1.4 - ny * 0.42));
    const r = Math.min(255, Math.round(mBase[0] * 0.55 + mSpec[0] * light * 0.85));
    const g = Math.min(255, Math.round(mBase[1] * 0.55 + mSpec[1] * light * 0.85));
    const bl = Math.min(255, Math.round(mBase[2] * 0.55 + mSpec[2] * light * 0.85));

    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = `rgb(${r},${g},${bl})`;
    ctx.fill();
    ctx.strokeStyle = tier.level === 8 ? "rgba(255, 224, 118, 0.35)" : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  // 5B. Outer Chamfered Metallic Bevel Facets (Smooth Anisotropic Gradients)
  for (let i = 0; i < nOut; i++) {
    const j = (i + 1) % nOut;
    const p0 = frontOuter[i], p1 = frontOuter[j], p2 = frontMid[j], p3 = frontMid[i];
    const angA = (i / nOut) * Math.PI * 2 + px * 1.7;
    const angB = (j / nOut) * Math.PI * 2 + px * 1.7;
    const sA = 0.5 + 0.5 * Math.cos(angA - 0.85);
    const sB = 0.5 + 0.5 * Math.cos(angB - 0.85);
    const fg = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
    fg.addColorStop(0, `rgb(${Math.min(255, Math.round(mBase[0] + mSpec[0] * sA))}, ${Math.min(255, Math.round(mBase[1] + mSpec[1] * sA))}, ${Math.min(255, Math.round(mBase[2] + mSpec[2] * sA))})`);
    fg.addColorStop(1, `rgb(${Math.min(255, Math.round(mBase[0] + mSpec[0] * sB))}, ${Math.min(255, Math.round(mBase[1] + mSpec[1] * sB))}, ${Math.min(255, Math.round(mBase[2] + mSpec[2] * sB))})`);

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = fg;
    ctx.fill();
  }

  // Outer Mid-Ridge Specular Wire
  ctx.beginPath();
  frontMid.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.strokeStyle = tier.level === 8
    ? "rgba(255, 232, 140, 0.86)"
    : (isLight ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.44)");
  ctx.lineWidth = tier.level === 8 ? 1.2 : 0.85;
  ctx.stroke();

  // 5C. Recessed Inner Bevel Deck (Bridge between frontMid and frontIn)
  ctx.beginPath();
  frontMid.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  const deckG = ctx.createLinearGradient(cx - 48 * sc, cy - 48 * sc, cx + 48 * sc, cy + 48 * sc);
  deckG.addColorStop(0, `rgb(${Math.round(mBase[0] * 0.72)}, ${Math.round(mBase[1] * 0.72)}, ${Math.round(mBase[2] * 0.72)})`);
  deckG.addColorStop(1, `rgb(${Math.round(mBase[0] * 0.34)}, ${Math.round(mBase[1] * 0.34)}, ${Math.round(mBase[2] * 0.34)})`);
  ctx.fillStyle = deckG;
  ctx.fill();

  // 6. DEEP SMOKED SAPPHIRE CRYSTAL INNER CHAMBER
  ctx.beginPath();
  frontIn.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  const wellG = ctx.createLinearGradient(cx - 35 * sc, cy - 35 * sc, cx + 35 * sc, cy + 40 * sc);
  wellG.addColorStop(0, tier.wellColors[0]);
  wellG.addColorStop(0.55, tier.wellColors[1]);
  wellG.addColorStop(1, tier.wellColors[2]);
  ctx.fillStyle = wellG;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Internal Luminous Caustic Core inside Well (suppressed to whisper-matte on V0)
  if (!tier.dormant) {
    const wGlow = ctx.createRadialGradient(
      cx + (px - 0.5) * 16 * sc, cy + floatY * sc - 3 * sc, 2,
      cx, cy + floatY * sc, 42 * sc
    );
    wGlow.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, ${0.34 + tier.level * 0.015})`);
    wGlow.addColorStop(0.55, `rgba(${g2r}, ${g2g}, ${g2b}, 0.14)`);
    wGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = wGlow;
    ctx.fillRect(cx - 64 * sc, cy - 64 * sc, 128 * sc, 128 * sc);
  }

  // Fine Horological Concentric Dial Rings inside Sapphire Well
  const cDial = proj(0, 0, halfD - 0.6);
  ctx.strokeStyle = "rgba(255,255,255,0.11)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(cDial.x, cDial.y, 31 * sc * Math.max(0.5, Math.cos(yaw * 0.8)), 31 * sc * Math.max(0.5, Math.cos(pitch * 0.8)), 0, 0, Math.PI * 2);
  ctx.stroke();

  if (tier.level >= 4) {
    ctx.strokeStyle = `rgba(${gr}, ${gg}, ${gb}, 0.2)`;
    ctx.setLineDash([1.5, 4]);
    ctx.beginPath();
    ctx.ellipse(cDial.x, cDial.y, 26 * sc * Math.max(0.5, Math.cos(yaw * 0.8)), 26 * sc * Math.max(0.5, Math.cos(pitch * 0.8)), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 7. TRUE 3D EXTRUDED CRYSTAL ROMAN NUMERAL SCULPTURE (0, I → VIII)
  const { polys, ridges, compoundZero } = getRomanPolygons(tier.roman);

  if (compoundZero) {
    // V0: Quiet Recessed Matte Satin Geometric "0" (no glow, restrained low relief)
    const shOut = compoundZero.outer.map(([x, y]) => proj(x + 1.2, y + 2.0, halfD - 0.8));
    const shIn  = compoundZero.inner.map(([x, y]) => proj(x + 1.2, y + 2.0, halfD - 0.8));
    ctx.beginPath();
    shOut.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    shIn.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fill("evenodd");

    const fOut = compoundZero.outer.map(([x, y]) => proj(x, y, halfD + 1.6));
    const fIn  = compoundZero.inner.map(([x, y]) => proj(x, y, halfD + 1.6));
    const zGrad = ctx.createLinearGradient(cx - 14 * sc, cy - 20 * sc, cx + 14 * sc, cy + 20 * sc);
    zGrad.addColorStop(0, tier.crystalStops[0]);
    zGrad.addColorStop(0.5, tier.crystalStops[1]);
    zGrad.addColorStop(1, tier.crystalStops[2]);
    ctx.beginPath();
    fOut.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    fIn.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fillStyle = zGrad;
    ctx.fill("evenodd");
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else {
    // 7A. Parallax Cast Shadow on Sapphire Dial Floor
    ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
    for (const poly of polys) {
      const sh = poly.map(([x, y]) => proj(x + 2.4, y + 3.8, halfD - 0.9));
      ctx.beginPath();
      sh.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
    }

    // 7B. 3D Extruded Crystal Side Walls
    for (const poly of polys) {
      const bPts = poly.map(([x, y]) => proj(x, y, halfD + 1.6));
      const fPts = poly.map(([x, y]) => proj(x, y, halfD + 5.8));
      for (let k = 0; k < poly.length; k++) {
        const kn = (k + 1) % poly.length;
        ctx.beginPath();
        ctx.moveTo(fPts[k].x, fPts[k].y);
        ctx.lineTo(fPts[kn].x, fPts[kn].y);
        ctx.lineTo(bPts[kn].x, bPts[kn].y);
        ctx.lineTo(bPts[k].x, bPts[k].y);
        ctx.closePath();
        ctx.fillStyle = k % 2 === 0 ? tier.crystalSide[0] : tier.crystalSide[1];
        ctx.fill();
      }
    }

    // 7C. Radiant Faceted Crystal Front Face
    ctx.save();
    ctx.shadowColor = `rgba(${gr}, ${gg}, ${gb}, 0.82)`;
    ctx.shadowBlur = 14 * sc;
    const iGrad = ctx.createLinearGradient(cx - 18 * sc, cy - 22 * sc, cx + 18 * sc, cy + 24 * sc);
    iGrad.addColorStop(0, tier.crystalStops[0]);
    iGrad.addColorStop(0.45, tier.crystalStops[1]);
    iGrad.addColorStop(1, tier.crystalStops[2]);
    ctx.fillStyle = iGrad;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
    ctx.lineWidth = 0.75;
    for (const poly of polys) {
      const fPts = poly.map(([x, y]) => proj(x, y, halfD + 5.8));
      ctx.beginPath();
      fPts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7D. Inner Diamond Specular Ridges
  ctx.fillStyle = "rgba(255, 255, 255, 0.76)";
  for (const rPoly of ridges) {
    const rPts = rPoly.map(([x, y]) => proj(x, y, halfD + 6.4));
    ctx.beginPath();
    rPts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fill();
  }

  // 7E. Anti-Reflective Sapphire Dome Diagonal Glint
  const gx = cx + (px - 0.5) * 48 * sc;
  const glare = ctx.createLinearGradient(gx - 38 * sc, cy - 42 * sc, gx + 38 * sc, cy + 42 * sc);
  glare.addColorStop(0, "rgba(255,255,255,0)");
  glare.addColorStop(0.44, "rgba(255,255,255,0.22)");
  glare.addColorStop(0.52, "rgba(255,255,255,0.04)");
  glare.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glare;
  ctx.fillRect(cx - 64 * sc, cy - 64 * sc, 128 * sc, 128 * sc);
  ctx.restore();

  // Crisp Inner Sapphire Bezel Rim Stroke
  ctx.beginPath();
  frontIn.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.strokeStyle = `rgba(${gr}, ${gg}, ${gb}, ${tier.level === 8 ? 0.82 : 0.48})`;
  ctx.lineWidth = tier.level === 8 ? 1.25 : 0.9;
  ctx.stroke();

  // 8. POST-BEZEL PRECISION MICRO-HARDWARE (Screws, Rivets, Laser Slots, Diamond Pins)
  if (tier.hardware === "slot") {
    const sT = proj(0, tier.rIn + 2.6, halfD + 1.8);
    const sB = proj(0, tier.rMid - 1.2, halfD + 2.2);
    ctx.strokeStyle = tier.accent;
    ctx.lineWidth = 2.0 * sc; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(sT.x, sT.y); ctx.lineTo(sB.x, sB.y); ctx.stroke();
  }
  if (tier.hardware === "screws4" || tier.hardware === "chronoWings" || tier.hardware === "finials") {
    const count = tier.hardware === "screws4" ? 4 : (tier.hardware === "chronoWings" ? 8 : 10);
    const startA = tier.hardware === "screws4" ? Math.PI / 4 : 0;
    const rad = (tier.rIn + tier.rMid) * 0.5;
    for (let s = 0; s < count; s++) {
      const a = startA + (s * Math.PI * 2) / count;
      const sp = proj(Math.cos(a) * rad, Math.sin(a) * rad, halfD + 2.4);
      ctx.fillStyle = "#101512";
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.2 * sc, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tier.level >= 4 ? "#FFF2C2" : "rgba(255,255,255,0.72)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // Micro screw slot
      ctx.beginPath();
      ctx.moveTo(sp.x - 1.4 * sc, sp.y - 0.6 * sc);
      ctx.lineTo(sp.x + 1.4 * sc, sp.y + 0.6 * sc);
      ctx.stroke();
    }
  }
  if (tier.hardware === "octagramPins") {
    // 8 Diamond Studs on Star Tips
    for (let k = 0; k < 16; k += 2) {
      const pt = proj(outerUnit[k].x * (tier.rOut - 4.2), outerUnit[k].y * (tier.rOut - 4.2), halfD + 2.4);
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 1.8 * sc, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 9. PRECISION OPTICAL DIAMOND VERTEX GLINTS (escalate 1 → 6 glints V1→V8)
  for (let gi = 0; gi < tier.glintVertices.length; gi++) {
    const idx = tier.glintVertices[gi] % frontMid.length;
    const gv = frontMid[idx];
    const gAlpha = 0.42 + 0.58 * Math.abs(Math.sin(t * 2.1 + gi * 1.4));
    const gSize = (tier.level >= 7 ? 12 : 9.5) * sc;
    ctx.save();
    ctx.translate(gv.x, gv.y);
    ctx.globalAlpha = gAlpha;
    const gRad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, gSize * 1.25);
    gRad.addColorStop(0, "#FFFFFF");
    gRad.addColorStop(0.35, `rgba(${gr}, ${gg}, ${gb}, 0.7)`);
    gRad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gRad;
    ctx.beginPath(); ctx.arc(0, 0, gSize * 1.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-gSize, 0); ctx.lineTo(gSize, 0);
    ctx.moveTo(0, -gSize); ctx.lineTo(0, gSize);
    if (tier.level === 8) {
      const d = gSize * 0.56;
      ctx.moveTo(-d, -d); ctx.lineTo(d, d);
      ctx.moveTo(d, -d); ctx.lineTo(-d, d);
    }
    ctx.stroke();
    ctx.restore();
  }

  } // end "crest" layer

  // PASS C: Front Halves of 3D Orbital Armillary Rings
  if (want("front")) drawRings(true);

  // PASS D: Floating Atmospheric Metallic & Crystal Dust Motes
  for (let i = 0; i < (want("front") ? tier.moteCount : 0); i++) {
    const baseA = (i / tier.moteCount) * Math.PI * 2;
    const rad = (70 + (i % 5) * 14) * sc;
    const sp = (0.09 + (i % 4) * 0.03) * (i % 2 ? 1 : -1);
    const a = baseA + t * sp;
    const mx = cx + Math.cos(a) * rad;
    const my = cy + Math.sin(a) * (rad * 0.65);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + i * 1.1));
    const use2 = i % 3 === 0;
    const mr = use2 ? g2r : gr, mg = use2 ? g2g : gg, mb = use2 ? g2b : gb;
    ctx.fillStyle = isLight
      ? `rgba(${mr * 0.55 | 0}, ${mg * 0.55 | 0}, ${mb * 0.55 | 0}, ${0.15 + tw * 0.35})`
      : `rgba(${mr}, ${mg}, ${mb}, ${0.16 + tw * 0.5})`;
    ctx.beginPath();
    ctx.arc(mx, my, (0.85 + (i % 3) * 0.42) * sc, 0, Math.PI * 2);
    ctx.fill();
  }
}
