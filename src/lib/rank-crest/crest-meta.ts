/** 设计稿 TIERS 里逻辑层要用的字段（展柜卡的边框色、顶栏文字和规格行）；绘制数据在 crest-scene.ts，只进视图层。 */
export interface CrestTierMeta { roman: string; accent: string; accentLight: string; accentRgb: string; specLine: string }

export const CREST_TIER_META: readonly CrestTierMeta[] = [
  {
    roman: "0",
    accent: "#A4B0AA",
    accentLight: "#4B5751",
    accentRgb: "164, 176, 170",
    specLine: "MATTE BILLET · STATIC · ZERO FX"
  },
  {
    roman: "I",
    accent: "#B8FF2C",
    accentLight: "#15803D",
    accentRgb: "184, 255, 44",
    specLine: "6-FACET CNC · 2 GIMBALS · GRADE-5 TI"
  },
  {
    roman: "II",
    accent: "#38F2D0",
    accentLight: "#0E7490",
    accentRgb: "56, 242, 208",
    specLine: "LUGGED HEX · DUAL NODES · ZIRCONIUM"
  },
  {
    roman: "III",
    accent: "#28F088",
    accentLight: "#047857",
    accentRgb: "40, 240, 136",
    specLine: "8-FACET OAK · 4 SCREWS · 3 RINGS"
  },
  {
    roman: "IV",
    accent: "#FFD466",
    accentLight: "#9A6700",
    accentRgb: "255, 212, 102",
    specLine: "WINGED OCTAGON · 18K GOLD · 8 RIVETS"
  },
  {
    roman: "V",
    accent: "#FFA882",
    accentLight: "#B44A2C",
    accentRgb: "255, 168, 130",
    specLine: "10-FACET DECAGON · APEX FINIALS · GYRO"
  },
  {
    roman: "VI",
    accent: "#C894FF",
    accentLight: "#6D28D9",
    accentRgb: "200, 148, 255",
    specLine: "12-FACET · 4 CLAWS · 4 RINGS"
  },
  {
    roman: "VII",
    accent: "#8AF2FF",
    accentLight: "#0369A1",
    accentRgb: "138, 242, 255",
    specLine: "8-STAR OCTAGRAM · 950 PT · 4 RINGS"
  },
  {
    roman: "VIII",
    accent: "#FFE066",
    accentLight: "#8A5A00",
    accentRgb: "255, 224, 102",
    specLine: "12-TURBINE · CROWN · 5 ARMILLARY"
  }
];
