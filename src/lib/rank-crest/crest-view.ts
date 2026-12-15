import { TIERS, drawCrestScene } from "./crest-scene";

/**
 * 等级徽章舞台（设计稿 uvel-v1-redesign 展柜卡 spec-stage 的做法，跑在视图层 renderjs；H5 同线程）。
 * 四层画布叠放：bg（表盘刻度、光晕）和 crest（徽章本体）只在挂载、换等级、换主题、尺寸变化时各画一次；
 * back、front（轨道后半、彗星、前半和微尘）按最多 30 帧实时重画。looping 为 false（离屏、页面隐藏、切后台、
 * 减少动态、省电、低端降级，由逻辑层 useRankFxGuard 判定）或 document.hidden 时不出帧，停在当前一帧。
 */
export interface CrestStageConfig { hostId: string; rank: number; light: boolean; looping: boolean; scale: number; cyRatio: number }

// Templates bind `:change:crest="crestStage.update"` to the renderjs module of that name.
declare module "vue" {
  interface ComponentCustomProperties { crestStage: { update(value: CrestStageConfig): void } }
}

const FRAME_MS = 1000 / 30;
const STATIC_T = 0.6;
const ORBIT_SPEED = 0.9;
const LAYERS = ["bg", "back", "crest", "front"] as const;
type Layer = (typeof LAYERS)[number];
type SceneState = { t: number; px: number; py: number; pulse: number; yaw: number; pitch: number };
type Stage = {
  config: CrestStageConfig;
  host: HTMLElement;
  canvases: Record<Layer, HTMLCanvasElement>;
  ctxs: Partial<Record<Layer, CanvasRenderingContext2D>>;
  w: number;
  h: number;
  state: SceneState;
  resize: ResizeObserver | null;
};

const stages = new Map<string, Stage>();
const owned = new WeakMap<object, Set<string>>();
let frame = 0;
let lastFrame = 0;

// 展柜卡的初始相位：t 按等级错开，偏航左右交替；V0 不转向。
function initialState(rank: number): SceneState {
  const dormant = TIERS[rank].dormant;
  return { t: rank * 0.85, px: 0.5, py: 0.35, pulse: 0, yaw: dormant ? 0 : (rank % 2 ? -0.18 : 0.18), pitch: dormant ? 0.04 : 0.14 };
}

function sceneOpts(stage: Stage, layer: Layer) {
  return { cx: stage.w * 0.5, cy: stage.h * stage.config.cyRatio, scale: stage.config.scale, layer };
}

function paintLive(stage: Stage) {
  const tier = TIERS[stage.config.rank];
  for (const layer of ["back", "front"] as const) drawCrestScene(stage.ctxs[layer], stage.w, stage.h, tier, stage.state, stage.config.light, sceneOpts(stage, layer));
}

/** 按宿主当前尺寸重建画布并画静态两层；宿主还没有尺寸时返回，等 ResizeObserver 回调。 */
function paintAll(stage: Stage) {
  const rect = stage.host.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 2, 2.5);
  stage.w = rect.width;
  stage.h = rect.height;
  for (const layer of LAYERS) {
    const canvas = stage.canvases[layer];
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stage.ctxs[layer] = ctx;
  }
  const tier = TIERS[stage.config.rank];
  const still = { ...stage.state, t: STATIC_T };
  drawCrestScene(stage.ctxs.bg, stage.w, stage.h, tier, still, stage.config.light, sceneOpts(stage, "bg"));
  drawCrestScene(stage.ctxs.crest, stage.w, stage.h, tier, still, stage.config.light, sceneOpts(stage, "crest"));
  paintLive(stage);
}

function frameLoop(now: number) {
  frame = 0;
  const live = document.hidden ? [] : [...stages.values()].filter((stage) => stage.config.looping && stage.w);
  if (!live.length) { lastFrame = 0; return; }
  if (!lastFrame || now - lastFrame >= FRAME_MS - 2) {
    const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 30;
    lastFrame = now;
    for (const stage of live) {
      stage.state.t += ORBIT_SPEED * dt;
      paintLive(stage);
    }
  }
  frame = requestAnimationFrame(frameLoop);
}

function kick() {
  if (!frame) frame = requestAnimationFrame(frameLoop);
}

let visibilityBound = false;
function bindVisibility() {
  if (visibilityBound) return;
  visibilityBound = true;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
}

function createStage(config: CrestStageConfig, host: HTMLElement): Stage {
  const canvases = {} as Record<Layer, HTMLCanvasElement>;
  for (const layer of LAYERS) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;";
    host.appendChild(canvas);
    canvases[layer] = canvas;
  }
  const stage: Stage = { config, host, canvases, ctxs: {}, w: 0, h: 0, state: initialState(config.rank), resize: null };
  if (typeof ResizeObserver === "function") {
    let size = "";
    stage.resize = new ResizeObserver(() => {
      const rect = host.getBoundingClientRect();
      const next = `${rect.width}x${rect.height}`;
      if (next === size) return;
      size = next;
      paintAll(stage);
      if (stage.config.looping) kick();
    });
    stage.resize.observe(host);
  }
  return stage;
}

function removeStage(hostId: string) {
  const stage = stages.get(hostId);
  if (!stage) return;
  stage.resize?.disconnect();
  for (const layer of LAYERS) stage.canvases[layer].remove();
  stages.delete(hostId);
}

export const crestStageView = {
  beforeUnmount(this: object) {
    for (const hostId of owned.get(this) ?? []) removeStage(hostId);
    owned.delete(this);
  },
  methods: {
    update(this: object, config: CrestStageConfig) {
      if (!config) return;
      const host = document.getElementById(config.hostId);
      if (!host) return;
      bindVisibility();
      let hosts = owned.get(this);
      if (!hosts) owned.set(this, hosts = new Set());
      hosts.add(config.hostId);
      let stage = stages.get(config.hostId);
      if (stage && stage.host !== host) { removeStage(config.hostId); stage = undefined; }
      if (!stage) {
        stage = createStage(config, host);
        stages.set(config.hostId, stage);
        paintAll(stage);
      } else {
        const previous = stage.config;
        stage.config = config;
        if (previous.rank !== config.rank) stage.state = initialState(config.rank);
        if (previous.rank !== config.rank || previous.light !== config.light || previous.scale !== config.scale || previous.cyRatio !== config.cyRatio) paintAll(stage);
      }
      if (config.looping) kick();
    },
  },
};
