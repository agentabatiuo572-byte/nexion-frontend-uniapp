import type { ImportantNotice } from "@/api/important-notice-api";
import {
  buildStaticOrbitSvgMarkup,
  resolveNoticeVisual,
  type NoticePalette,
} from "./important-notice-theme";

export interface NoticeViewConfig {
  hostId: string;
  eventKey: ImportantNotice["eventKey"];
  theme: "dark" | "light";
  title: string;
  reward: string;
  rewardNote: string;
  body: string;
  note: string;
  hasAdvisor: boolean;
  active: boolean;
  ready: boolean;
  session: number;
  backgrounded: boolean;
}

declare module "vue" {
  interface ComponentCustomProperties {
    noticeView: { update(value: NoticeViewConfig): void };
  }
}

type Owner = { callMethod(name: string, value: unknown): void };

const MAX_ANIM_MS = 7600;
const SETTLE_RAMP_MS = 1200;
const FRAME_INTERVAL_MS = 1000 / 30;
const ORBIT_SEGS = 48;
const MIN_TITLE_PX = 16;

interface Mote {
  baseA: number;
  rad: number;
  sp: number;
  sz: number;
  ph: number;
  use2: boolean;
}

function isReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function parseCssRgb(raw: string): [number, number, number] | null {
  const s = raw.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (rgb) return [Math.round(+rgb[1]), Math.round(+rgb[2]), Math.round(+rgb[3])];
  return null;
}

function resolveLightBrandRgb(host: HTMLElement): readonly [number, number, number] {
  try {
    const val = getComputedStyle(host).getPropertyValue("--v5-brand");
    const parsed = parseCssRgb(val);
    if (parsed) return parsed;
  } catch {
    // Fallback below if style reading is unavailable.
  }
  return [14, 72, 230];
}

function releaseCanvas(cv: HTMLCanvasElement | null | undefined) {
  if (!cv) return;
  cv.width = 0;
  cv.height = 0;
  cv.remove();
}

function makeGlowSprite(
  size: number,
  coreRgb: readonly [number, number, number],
  haloRgb: readonly [number, number, number],
  coreR: number,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0.5, half, half, half);
  grad.addColorStop(0, `rgba(${coreRgb[0]},${coreRgb[1]},${coreRgb[2]},1)`);
  grad.addColorStop(0.28, `rgba(${haloRgb[0]},${haloRgb[1]},${haloRgb[2]},0.62)`);
  grad.addColorStop(0.65, `rgba(${haloRgb[0]},${haloRgb[1]},${haloRgb[2]},0.14)`);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgb(${coreRgb[0]},${coreRgb[1]},${coreRgb[2]})`;
  ctx.beginPath();
  ctx.arc(half, half, coreR, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function makeMoteSprite(size: number, rgb: readonly [number, number, number]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0.4, half, half, half);
  grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.95)`);
  grad.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.35)`);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

class NoticeViewController {
  private hostId: string;
  private owner: Owner | null = null;
  private config: NoticeViewConfig;
  private destroyed = false;

  // Orbital animation state
  private rafId: number | null = null;
  private backCanvas: HTMLCanvasElement | null = null;
  private frontCanvas: HTMLCanvasElement | null = null;
  private backCtx: CanvasRenderingContext2D | null = null;
  private frontCtx: CanvasRenderingContext2D | null = null;
  private cometFrontSprite: HTMLCanvasElement | null = null;
  private cometBackSprite: HTMLCanvasElement | null = null;
  private moteSprite1: HTMLCanvasElement | null = null;
  private moteSprite2: HTMLCanvasElement | null = null;
  private accentBands: string[] = [];
  private accent2Bands: string[] = [];
  private neutralBands: string[] = [];
  private cosTab: Float32Array;
  private sinTab: Float32Array;
  private motes: Mote[] = [];
  private palette: NoticePalette;
  private isLight = false;
  private isFunds = false;
  private dpr = 1;
  private size = 256;
  private scale = 0.98;
  private t = 0.45;
  private startTs = 0;
  private lastFrameTs = 0;
  private settled = false;
  private canvasKey = "";
  private svgKey = "";
  private session = -1;
  private readyReportedSession = -1;

  // Layout / listeners
  private resizeObserver: ResizeObserver | null = null;
  private advisorTimer: ReturnType<typeof setTimeout> | null = null;
  private layoutRaf: number | null = null;
  private boundScrollBody: HTMLElement | null = null;

  constructor(hostId: string, initial: NoticeViewConfig, owner?: Owner) {
    this.hostId = hostId;
    this.config = initial;
    this.owner = owner ?? null;
    this.palette = resolveNoticeVisual(initial.eventKey).palette;

    this.cosTab = new Float32Array(ORBIT_SEGS + 1);
    this.sinTab = new Float32Array(ORBIT_SEGS + 1);
    for (let i = 0; i <= ORBIT_SEGS; i++) {
      const a = (i / ORBIT_SEGS) * Math.PI * 2;
      this.cosTab[i] = Math.cos(a);
      this.sinTab[i] = Math.sin(a);
    }

    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener("resize", this.onResize);
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!this.destroyed) this.scheduleLayoutSync();
      });
    }

    this.sync(initial, owner);
  }

  private host(): HTMLElement | null {
    return typeof document === "undefined" ? null : document.getElementById(this.hostId);
  }

  private onVisibilityChange = () => {
    if (document.hidden) this.freezeForBackground();
  };

  private onPageHide = () => {
    this.freezeForBackground();
  };

  private onResize = () => {
    if (this.destroyed) return;
    this.scheduleLayoutSync();
    if (this.backCanvas && this.frontCanvas) this.resizeCanvases();
  };

  private onScroll = () => {
    this.updateScrollRail();
  };

  private freezeForBackground() {
    if (this.destroyed) return;
    this.stopLoop();
    this.settled = true;
    const host = this.host();
    if (host) host.classList.add("ind-card--settled");
    this.releaseCanvases();
    if (!this.isFunds && this.config.active) {
      this.mountStaticSvgs();
    }
  }

  sync(next: NoticeViewConfig, owner?: Owner) {
    if (this.destroyed) return;
    if (owner) this.owner = owner;
    const prev = this.config;
    this.config = next;

    const visual = resolveNoticeVisual(next.eventKey);
    this.palette = visual.palette;
    this.isLight = next.theme === "light";
    this.isFunds = visual.category === "funds";

    const host = this.host();
    if (!host) return;

    // Reset session-scoped flags only when a new notice opens (never on foreground return)
    if (next.session !== this.session) {
      this.session = next.session;
      this.settled = false;
      this.t = this.isLight ? 0.9 : 0.45;
      this.canvasKey = "";
      this.svgKey = "";
      host.classList.remove("ind-card--settled");
    }

    this.ensureObservers(host);

    // Check badge image decode readiness in the view layer
    if (!next.ready && next.active) {
      this.checkBadgeDecode(host, next.session);
    }

    // Handle orbit layers & lifecycle
    if (!next.active) {
      // Closing: stop frame loop and release canvases immediately; keep static SVG while fading out
      this.stopLoop();
      this.releaseCanvases();
      if (!this.isFunds) this.mountStaticSvgs();
      else this.clearOrbitSlots(host);
    } else if (this.isFunds) {
      this.stopLoop();
      this.releaseCanvases();
      this.clearOrbitSlots(host);
    } else if (next.backgrounded || document.hidden) {
      this.freezeForBackground();
    } else if (isReducedMotion() || this.settled) {
      this.stopLoop();
      this.releaseCanvases();
      if (this.settled) host.classList.add("ind-card--settled");
      this.mountStaticSvgs();
    } else if (next.ready) {
      this.ensureCanvasRunning(host);
    } else {
      // Waiting for badge decode: keep orbits clean until ready so orbits never precede the badge
      this.stopLoop();
      this.releaseCanvases();
      this.clearOrbitSlots(host);
    }

    this.scheduleLayoutSync();

    // Re-evaluate scroll cue after smooth advisor arrival height transition finishes
    if (prev.hasAdvisor !== next.hasAdvisor) {
      if (this.advisorTimer !== null) clearTimeout(this.advisorTimer);
      this.advisorTimer = setTimeout(() => {
        this.advisorTimer = null;
        if (!this.destroyed) this.syncLayout();
      }, 280);
    }
  }

  private ensureObservers(host: HTMLElement) {
    const scrollBody = host.querySelector<HTMLElement>("[data-scroll-body]");
    if (scrollBody !== this.boundScrollBody) {
      if (this.boundScrollBody) this.boundScrollBody.removeEventListener("scroll", this.onScroll);
      this.boundScrollBody = scrollBody;
      if (scrollBody) scrollBody.addEventListener("scroll", this.onScroll, { passive: true });
    }
    if (!this.resizeObserver && typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) {
          this.scheduleLayoutSync();
          if (this.backCanvas && this.frontCanvas) this.resizeCanvases();
        }
      });
      this.resizeObserver.observe(host);
      const lockup = host.querySelector<HTMLElement>(".ind-lockup");
      if (lockup) this.resizeObserver.observe(lockup);
      if (scrollBody) this.resizeObserver.observe(scrollBody);
    }
  }

  private checkBadgeDecode(host: HTMLElement, session: number) {
    const report = () => {
      if (this.destroyed || this.session !== session || this.readyReportedSession === session) return;
      this.readyReportedSession = session;
      this.owner?.callMethod("onViewBadgeReady", session);
    };
    if (this.isFunds) {
      report();
      return;
    }
    const img = host.querySelector<HTMLImageElement>(".ind-crest-img img")
      ?? host.querySelector<HTMLImageElement>("img.ind-crest-img");
    if (!img) return;
    if (img.complete) {
      if (typeof img.decode === "function" && img.naturalWidth > 0) {
        void img.decode().catch(() => undefined).finally(report);
      } else {
        report();
      }
      return;
    }
    const onDone = () => {
      img.removeEventListener("load", onDone);
      img.removeEventListener("error", onErr);
      if (typeof img.decode === "function" && img.naturalWidth > 0) {
        void img.decode().catch(() => undefined).finally(report);
      } else {
        report();
      }
    };
    const onErr = () => {
      img.removeEventListener("load", onDone);
      img.removeEventListener("error", onErr);
      report();
    };
    img.addEventListener("load", onDone, { once: true });
    img.addEventListener("error", onErr, { once: true });
  }

  private clearOrbitSlots(host: HTMLElement) {
    const back = host.querySelector<HTMLElement>("[data-orbit-back]");
    const front = host.querySelector<HTMLElement>("[data-orbit-front]");
    if (back) back.replaceChildren();
    if (front) front.replaceChildren();
    this.svgKey = "";
  }

  private mountStaticSvgs() {
    const host = this.host();
    if (!host) return;
    const key = `${this.config.eventKey}:${this.config.theme}:${this.t.toFixed(2)}`;
    if (this.svgKey === key) return;
    const back = host.querySelector<HTMLElement>("[data-orbit-back]");
    const front = host.querySelector<HTMLElement>("[data-orbit-front]");
    if (!back || !front) return;
    const lightBrand = this.isLight && this.palette.useBrandLightOrbit ? resolveLightBrandRgb(host) : undefined;
    back.innerHTML = buildStaticOrbitSvgMarkup(this.palette, this.isLight, false, this.t, lightBrand);
    front.innerHTML = buildStaticOrbitSvgMarkup(this.palette, this.isLight, true, this.t, lightBrand);
    this.svgKey = key;
  }

  private ensureCanvasRunning(host: HTMLElement) {
    const key = `${this.session}:${this.config.eventKey}:${this.config.theme}`;
    if (this.canvasKey === key && this.backCanvas && this.frontCanvas) {
      if (this.rafId === null && !this.settled) this.startLoop();
      return;
    }

    this.stopLoop();
    this.releaseCanvases();
    this.svgKey = "";

    const backSlot = host.querySelector<HTMLElement>("[data-orbit-back]");
    const frontSlot = host.querySelector<HTMLElement>("[data-orbit-front]");
    if (!backSlot || !frontSlot) return;

    backSlot.replaceChildren();
    frontSlot.replaceChildren();

    const back = document.createElement("canvas");
    const front = document.createElement("canvas");
    back.className = "ind-orbit-canvas";
    front.className = "ind-orbit-canvas";
    back.style.width = "100%";
    back.style.height = "100%";
    back.style.display = "block";
    front.style.width = "100%";
    front.style.height = "100%";
    front.style.display = "block";
    back.setAttribute("aria-hidden", "true");
    front.setAttribute("aria-hidden", "true");
    backSlot.appendChild(back);
    frontSlot.appendChild(front);

    const backCtx = back.getContext("2d");
    const frontCtx = front.getContext("2d");
    if (!backCtx || !frontCtx) {
      releaseCanvas(back);
      releaseCanvas(front);
      this.mountStaticSvgs();
      return;
    }

    this.backCanvas = back;
    this.frontCanvas = front;
    this.backCtx = backCtx;
    this.frontCtx = frontCtx;
    this.canvasKey = key;

    // Pre-compute depth alpha bands and sprites once per palette/theme
    const useBrandLight = this.isLight && this.palette.useBrandLightOrbit;
    const [gr, gg, gb] = useBrandLight ? resolveLightBrandRgb(host) : this.palette.glowRgb;
    const [g2r, g2g, g2b] = this.palette.glow2Rgb;
    const lightTint = (r: number, g: number, b: number): [number, number, number] =>
      useBrandLight ? [r, g, b] : [(r * 0.52) | 0, (g * 0.52) | 0, (b * 0.52) | 0];

    const primaryRgb: [number, number, number] = this.isLight ? lightTint(gr, gg, gb) : [gr, gg, gb];
    const secondaryRgb: [number, number, number] = this.isLight ? lightTint(g2r, g2g, g2b) : [g2r, g2g, g2b];
    const neutralRgb: [number, number, number] = this.isLight ? [18, 30, 22] : [232, 238, 234];

    this.accentBands = [0.22, 0.42, 0.64].map(a => `rgba(${primaryRgb[0]},${primaryRgb[1]},${primaryRgb[2]},${a})`);
    this.accent2Bands = [0.22, 0.42, 0.64].map(a => `rgba(${secondaryRgb[0]},${secondaryRgb[1]},${secondaryRgb[2]},${a})`);
    this.neutralBands = [0.12, 0.22, 0.34].map(a => `rgba(${neutralRgb[0]},${neutralRgb[1]},${neutralRgb[2]},${a})`);

    const cometCore: [number, number, number] = this.isLight
      ? primaryRgb
      : [Math.min(255, gr + 38), Math.min(255, gg + 38), Math.min(255, gb + 38)];
    this.cometFrontSprite = makeGlowSprite(32, cometCore, primaryRgb, 3.6);
    this.cometBackSprite = makeGlowSprite(24, cometCore, primaryRgb, 2.4);
    this.moteSprite1 = makeMoteSprite(14, primaryRgb);
    this.moteSprite2 = makeMoteSprite(14, useBrandLight ? primaryRgb : secondaryRgb);

    this.motes = [];
    for (let i = 0; i < this.palette.moteCount; i++) {
      this.motes.push({
        baseA: (i / this.palette.moteCount) * Math.PI * 2,
        rad: 68 + (i % 5) * 12,
        sp: (0.10 + (i % 4) * 0.03) * (i % 2 ? 1 : -1),
        sz: 1.8 + (i % 3) * 0.8,
        ph: i * 1.1,
        use2: i % 3 === 0,
      });
    }

    this.resizeCanvases();
    this.renderFrame();
    this.startLoop();
  }

  private resizeCanvases() {
    if (!this.backCanvas || !this.frontCanvas || !this.backCtx || !this.frontCtx) return;
    const slot = this.backCanvas.parentElement ?? this.backCanvas;
    const raw = slot.offsetWidth || Math.round(slot.getBoundingClientRect().width) || 256;
    const size = Math.max(120, Math.min(360, raw));
    if (size <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = size;
    this.scale = (size / 256) * 0.98;
    const px = Math.round(size * this.dpr);
    for (const [cv, ctx] of [[this.backCanvas, this.backCtx], [this.frontCanvas, this.frontCtx]] as const) {
      if (cv.width !== px || cv.height !== px) {
        cv.width = px;
        cv.height = px;
      }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    this.renderFrame();
  }

  private startLoop() {
    if (this.destroyed || this.isFunds || this.settled || !this.backCtx || !this.frontCtx) return;
    this.stopLoop();
    this.startTs = performance.now();
    this.lastFrameTs = this.startTs;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private releaseCanvases() {
    releaseCanvas(this.backCanvas);
    releaseCanvas(this.frontCanvas);
    releaseCanvas(this.cometFrontSprite);
    releaseCanvas(this.cometBackSprite);
    releaseCanvas(this.moteSprite1);
    releaseCanvas(this.moteSprite2);
    this.backCanvas = null;
    this.frontCanvas = null;
    this.backCtx = null;
    this.frontCtx = null;
    this.cometFrontSprite = null;
    this.cometBackSprite = null;
    this.moteSprite1 = null;
    this.moteSprite2 = null;
    this.canvasKey = "";
  }

  private loop = (now: number) => {
    if (this.destroyed || !this.config.active || this.config.backgrounded || document.hidden) {
      this.freezeForBackground();
      return;
    }

    const elapsed = now - this.startTs;
    if (elapsed >= MAX_ANIM_MS) {
      this.settled = true;
      this.renderFrame();
      const host = this.host();
      if (host) host.classList.add("ind-card--settled");
      this.stopLoop();
      return;
    }

    const dt = now - this.lastFrameTs;
    if (dt < FRAME_INTERVAL_MS) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    this.lastFrameTs = now;

    let speedMult = 1;
    if (elapsed > MAX_ANIM_MS - SETTLE_RAMP_MS) {
      const remain = Math.max(0, (MAX_ANIM_MS - elapsed) / SETTLE_RAMP_MS);
      speedMult = remain * remain;
    }

    this.t += (dt * 0.0009) * speedMult;
    this.renderFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private drawRingPass(ctx: CanvasRenderingContext2D, frontPass: boolean) {
    const rings = this.palette.rings;
    const cx = this.size * 0.5;
    const cy = this.size * 0.5;
    const sc = this.scale;
    const fov = 440;
    const cosTab = this.cosTab;
    const sinTab = this.sinTab;
    const t = this.t;
    const pitchBase = 0.06;

    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      const rYaw = t * ring.speed;
      const rPitch = ring.pitch + pitchBase * 0.55;
      const cyw = Math.cos(rYaw), syw = Math.sin(rYaw);
      const cpi = Math.cos(rPitch), spi = Math.sin(rPitch);
      const crl = Math.cos(ring.roll), srl = Math.sin(ring.roll);
      const rad = ring.r;

      const useSecondary = this.palette.level >= 6 && ri === 2;
      const bands = ring.accent
        ? (useSecondary ? this.accent2Bands : this.accentBands)
        : this.neutralBands;
      ctx.lineWidth = ring.accent
        ? (frontPass ? 1.3 : 0.85) * Math.max(0.85, sc)
        : (frontPass ? 0.95 : 0.65) * Math.max(0.85, sc);

      const b0: number[] = [];
      const b1: number[] = [];
      const b2: number[] = [];

      let prevX = 0, prevY = 0, prevZ = 0;
      for (let i = 0; i <= ORBIT_SEGS; i++) {
        const rx = cosTab[i] * rad;
        const ry = sinTab[i] * rad;
        const x1 = rx * cyw;
        const z1 = rx * syw;
        const y2 = ry * cpi - z1 * spi;
        const z2 = ry * spi + z1 * cpi;
        const x3 = x1 * crl - y2 * srl;
        const y3 = x1 * srl + y2 * crl;
        const s = (fov / (fov - z2)) * sc;
        const sx = cx + x3 * s;
        const sy = cy + y3 * s;

        if (i > 0) {
          const zMid = (prevZ + z2) * 0.5;
          if ((frontPass && zMid >= 0) || (!frontPass && zMid < 0)) {
            const norm = (zMid + rad) / (rad * 2);
            const bucket = norm < 0.36 ? b0 : (norm < 0.68 ? b1 : b2);
            bucket.push(prevX, prevY, sx, sy);
          }
        }
        prevX = sx;
        prevY = sy;
        prevZ = z2;
      }

      const allBuckets = [b0, b1, b2];
      for (let bi = 0; bi < 3; bi++) {
        const segArr = allBuckets[bi];
        if (segArr.length === 0) continue;
        ctx.beginPath();
        for (let k = 0; k < segArr.length; k += 4) {
          ctx.moveTo(segArr[k], segArr[k + 1]);
          ctx.lineTo(segArr[k + 2], segArr[k + 3]);
        }
        ctx.strokeStyle = bands[bi];
        ctx.stroke();
      }

      if (ring.comets > 0) {
        const sprite = frontPass ? this.cometFrontSprite : this.cometBackSprite;
        if (sprite) {
          const halfDraw = (frontPass ? 9.5 : 6.8) * sc;
          const fullDraw = halfDraw * 2;
          for (let c = 0; c < ring.comets; c++) {
            const ca = t * (1.05 + ri * 0.22) * (ri % 2 ? -1 : 1) + (c * Math.PI * 2) / ring.comets;
            const rx = Math.cos(ca) * rad;
            const ry = Math.sin(ca) * rad;
            const x1 = rx * cyw;
            const z1 = rx * syw;
            const y2 = ry * cpi - z1 * spi;
            const z2 = ry * spi + z1 * cpi;
            if ((frontPass && z2 >= 0) || (!frontPass && z2 < 0)) {
              const x3 = x1 * crl - y2 * srl;
              const y3 = x1 * srl + y2 * crl;
              const s = (fov / (fov - z2)) * sc;
              const sx = cx + x3 * s;
              const sy = cy + y3 * s;
              ctx.drawImage(sprite, sx - halfDraw, sy - halfDraw, fullDraw, fullDraw);
            }
          }
        }
      }
    }
  }

  private drawMotes(ctx: CanvasRenderingContext2D) {
    if (!this.moteSprite1 || !this.moteSprite2) return;
    const cx = this.size * 0.5;
    const cy = this.size * 0.5;
    const sc = this.scale;
    const t = this.t;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const a = m.baseA + t * m.sp;
      const rad = m.rad * sc;
      const mx = cx + Math.cos(a) * rad;
      const my = cy + Math.sin(a) * (rad * 0.65);
      const tw = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.45 + m.ph));
      const r = m.sz * sc;
      ctx.globalAlpha = tw;
      ctx.drawImage(m.use2 ? this.moteSprite2 : this.moteSprite1, mx - r, my - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  private renderFrame() {
    if (!this.backCtx || !this.frontCtx) return;
    this.backCtx.clearRect(0, 0, this.size, this.size);
    this.frontCtx.clearRect(0, 0, this.size, this.size);
    this.drawRingPass(this.backCtx, false);
    this.drawRingPass(this.frontCtx, true);
    this.drawMotes(this.frontCtx);
  }

  private scheduleLayoutSync() {
    if (this.layoutRaf !== null) cancelAnimationFrame(this.layoutRaf);
    this.layoutRaf = requestAnimationFrame(() => {
      this.layoutRaf = null;
      if (!this.destroyed) this.syncLayout();
    });
  }

  private syncLayout() {
    const host = this.host();
    if (!host) return;
    this.fitTitle(host);
    this.updateFoilWrap(host);
    this.updateScrollCue(host);
  }

  /** Step single-line title from base (21px / 19px on 360) down to 16px min so it never touches big glyph or clips. */
  private fitTitle(host: HTMLElement) {
    const titleEl = host.querySelector<HTMLElement>(".ind-title");
    const lockupEl = host.querySelector<HTMLElement>(".ind-lockup");
    const leftEl = host.querySelector<HTMLElement>(".ind-lockup-left");
    if (!titleEl || !lockupEl || !leftEl) return;

    titleEl.style.removeProperty("--ind-title-fit");
    titleEl.style.removeProperty("letter-spacing");

    const baseRaw = parseFloat(getComputedStyle(titleEl).fontSize);
    const baseSize = Number.isFinite(baseRaw) && baseRaw >= MIN_TITLE_PX ? Math.min(21, baseRaw) : (window.innerWidth <= 374 ? 19 : 21);

    const glyphEl = host.querySelector<HTMLElement>(".ind-glyph");
    const lockupW = lockupEl.clientWidth;
    if (lockupW <= 0) return;

    let availW: number;
    if (glyphEl) {
      const glyphW = glyphEl.getBoundingClientRect().width;
      const gap = parseFloat(getComputedStyle(lockupEl).columnGap || getComputedStyle(lockupEl).gap) || 10;
      availW = Math.floor(lockupW - glyphW - gap - 2);
    } else {
      availW = Math.floor(leftEl.clientWidth);
    }
    if (availW <= 0) return;

    const measure = () => {
      const inner = titleEl.firstElementChild as HTMLElement | null;
      return Math.max(titleEl.scrollWidth, inner ? Math.ceil(inner.getBoundingClientRect().width) : 0);
    };

    let size = baseSize;
    while (size > MIN_TITLE_PX && measure() > availW) {
      size = Math.max(MIN_TITLE_PX, Math.round((size - 0.5) * 10) / 10);
      titleEl.style.setProperty("--ind-title-fit", `${size}px`);
    }

    // If a wide 28-char non-CJK title still edges past availW at 16px, tighten tracking slightly without going below 16px.
    if (size === MIN_TITLE_PX && measure() > availW) {
      const isZh = (document.documentElement.lang || "").toLowerCase().startsWith("zh");
      if (!isZh) {
        for (const ls of ["-0.028em", "-0.036em", "-0.044em"]) {
          titleEl.style.letterSpacing = ls;
          if (measure() <= availW) break;
        }
      }
    }
  }

  private updateFoilWrap(host: HTMLElement) {
    const label = host.querySelector<HTMLElement>(".ind-foil-label");
    const sep = host.querySelector<HTMLElement>(".ind-foil-sep");
    const note = host.querySelector<HTMLElement>(".ind-foil-note");
    if (!label || !sep || !note) return;
    sep.classList.remove("ind-foil-sep--hidden");
    const labelRect = label.getBoundingClientRect();
    const noteRect = note.getBoundingClientRect();
    const wrapped = noteRect.top > labelRect.top + 4 || labelRect.height > 26;
    if (wrapped) sep.classList.add("ind-foil-sep--hidden");
  }

  private updateScrollCue(host: HTMLElement) {
    const wrap = host.querySelector<HTMLElement>("[data-scroll-wrap]");
    const body = host.querySelector<HTMLElement>("[data-scroll-body]");
    if (!wrap || !body) return;
    wrap.classList.remove("is-scrollable");
    const canScroll = body.scrollHeight > body.clientHeight + 4;
    wrap.classList.toggle("is-scrollable", canScroll);
    if (canScroll) {
      body.setAttribute("tabindex", "0");
      body.setAttribute("role", "region");
    } else {
      body.removeAttribute("tabindex");
      body.removeAttribute("role");
    }
    this.updateScrollRail();
  }

  private updateScrollRail() {
    const host = this.host();
    if (!host) return;
    const body = host.querySelector<HTMLElement>("[data-scroll-body]");
    const rail = host.querySelector<HTMLElement>("[data-scroll-rail]");
    if (!body || !rail) return;
    const maxScroll = body.scrollHeight - body.clientHeight;
    if (maxScroll <= 0) {
      rail.style.transform = "translateY(0px)";
      return;
    }
    const ratio = body.scrollTop / maxScroll;
    const trackH = Math.max(20, body.clientHeight - 52);
    rail.style.transform = `translateY(${Math.round(ratio * trackH)}px)`;
  }

  destroy() {
    this.destroyed = true;
    this.stopLoop();
    if (this.layoutRaf !== null) {
      cancelAnimationFrame(this.layoutRaf);
      this.layoutRaf = null;
    }
    if (this.advisorTimer !== null) {
      clearTimeout(this.advisorTimer);
      this.advisorTimer = null;
    }
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener("resize", this.onResize);
    if (this.boundScrollBody) {
      this.boundScrollBody.removeEventListener("scroll", this.onScroll);
      this.boundScrollBody = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.releaseCanvases();
    const host = this.host();
    if (host) this.clearOrbitSlots(host);
  }
}

const controllers = new Map<string, NoticeViewController>();
const owned = new WeakMap<object, Set<string>>();

export const importantNoticeView = {
  beforeUnmount(this: object) {
    for (const hostId of owned.get(this) ?? []) {
      controllers.get(hostId)?.destroy();
      controllers.delete(hostId);
    }
    owned.delete(this);
  },
  methods: {
    update(this: object, config: NoticeViewConfig | undefined, _previous: NoticeViewConfig | undefined, owner?: Owner) {
      if (!config?.hostId) return;
      let hosts = owned.get(this);
      if (!hosts) owned.set(this, hosts = new Set());
      hosts.add(config.hostId);
      const existing = controllers.get(config.hostId);
      if (existing) {
        existing.sync(config, owner);
      } else {
        controllers.set(config.hostId, new NoticeViewController(config.hostId, config, owner));
      }
    },
  },
};
