/** Canvas engine: owns the layers, routes pen / finger / mouse input, keeps the viewport. No UI framework. */
import type { EditCommand } from '../history/commands';
import { strokeAt } from '../ink/hit';
import type { Page, ToolType } from '../model/types';
import type { ToolDefinition, ToolEnv, ToolSession, ToolStyle } from '../tools/types';
import { Gestures } from './gestures';
import { createLayers, type Layers } from './layers';
import { pageAt } from './layout';
import { LiveInk } from './liveInk';
import { toInkPoint, type PointerFrame } from './pointer';
import { Scene } from './scene';
import { clampToContent, fitWidth, pan, toDoc, zoomAround, type Viewport } from './viewport';

/** What the engine needs from the application. */
export interface EngineHost {
  pages(): readonly Page[];
  commit(pageId: string, cmd: EditCommand): void;
  tool(): { def: ToolDefinition; style: ToolStyle };
  fingerDraws(): boolean;
  predict(): boolean;
  undo(): void;
  redo(): void;
  /** true while a pen or finger is writing (used to postpone saving) */
  writing(active: boolean): void;
  viewportChanged(v: Viewport): void;
  /** A tap on a stroke; return true to take it (no ink is started). Optional. */
  strokeTapped?(pageId: string, strokeId: string): boolean;
}

interface Writing {
  readonly pointerId: number;
  readonly finger: boolean;
  readonly startedAt: number;
  readonly frame: PointerFrame;
  readonly session: ToolSession;
}

/** A second finger this soon after the first turns a finger stroke into a gesture. */
const GESTURE_GRACE_MS = 250;
const MARGIN = 16;
const TOP_MARGIN = 76;
/** How close (CSS px) a tap must be to a stroke to count as touching it. */
const TAP_RADIUS = 14;

export class CanvasEngine {
  private readonly layers: Layers;
  private readonly scene = new Scene();
  private readonly ink: LiveInk;
  private readonly gestures = new Gestures();
  private readonly observer: ResizeObserver;
  private readonly abort = new AbortController();
  private view: Viewport = { scale: 1, offsetX: 0, offsetY: 0 };
  /** viewport the base layer was last drawn with */
  private drawn: Viewport = this.view;
  private writingNow: Writing | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  private settle: ReturnType<typeof setTimeout> | null = null;
  private fitted = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly host: EngineHost,
    options: { desynchronized?: boolean } = {},
  ) {
    this.layers = createLayers(container, options.desynchronized ?? true);
    this.ink = new LiveInk(this.layers.liveGroup, this.layers.live, this.layers.tip);
    this.listen();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.scene.setPages(host.pages());
    this.resize();
  }

  get viewport(): Viewport {
    return this.view;
  }

  /** Call after the document changed. */
  refresh(): void {
    this.scene.setPages(this.host.pages());
    this.render();
  }

  setDark(dark: boolean): void {
    this.dark = dark;
    this.scene.setDark(dark);
    this.render();
  }
  private dark = false;

  setViewport(v: Viewport): void {
    const l = this.scene.layout;
    this.view = l.infinite ? v : clampToContent(v, this.width, this.height, l.width, l.height);
    this.host.viewportChanged(this.view);
  }

  /** Fit the page width (paged) or return to the origin at 100% of an A4-wide view (infinite). */
  resetView(): void {
    const l = this.scene.layout;
    this.view = l.infinite
      ? { scale: Math.max(0.3, Math.min(1, this.width / 1240)), offsetX: this.view.offsetX, offsetY: this.view.offsetY }
      : fitWidth(this.width, l.width, MARGIN, TOP_MARGIN);
    this.host.viewportChanged(this.view);
    this.render();
  }

  scrollToPage(index: number): void {
    const top = this.scene.layout.tops[index];
    if (top === undefined) return;
    this.setViewport({ ...this.view, offsetY: TOP_MARGIN - top * this.view.scale });
    this.render();
  }

  dispose(): void {
    this.endWriting();
    this.abort.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    if (this.settle) clearTimeout(this.settle);
    this.scene.dispose();
    this.layers.dispose();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.endWriting();
    this.width = w;
    this.height = h;
    this.dpr = this.layers.resize(w, h);
    if (!this.fitted) {
      this.fitted = true;
      if (this.scene.layout.infinite) {
        this.view = { scale: Math.max(0.3, Math.min(1, w / 1240)), offsetX: 0, offsetY: 0 };
        this.host.viewportChanged(this.view);
      } else this.resetView();
    }
    this.render();
  }

  private render(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.width) return;
    this.layers.base.canvas.style.transform = '';
    this.scene.render(this.layers.base, this.view, this.dpr);
    this.drawn = this.view;
  }

  private requestRender(): void {
    this.frame ||= requestAnimationFrame(() => this.render());
  }

  /** While zooming, move the already rendered picture with CSS; redraw sharp when the gesture ends. */
  private moveView(v: Viewport): void {
    this.setViewport(v);
    if (this.view.scale === this.drawn.scale) return this.requestRender();
    const s = this.view.scale / this.drawn.scale;
    const x = this.view.offsetX - this.drawn.offsetX * s;
    const y = this.view.offsetY - this.drawn.offsetY * s;
    this.layers.base.canvas.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  }

  private listen(): void {
    const el = this.layers.root;
    const signal = this.abort.signal;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
      el.addEventListener(type, fn, { signal, passive: false });
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    // iPadOS cancels pointers for Scribble and system gestures: keep what was written.
    on('pointercancel', (e) => this.up(e));
    on('wheel', (e) => this.wheel(e));
    for (const type of ['touchstart', 'touchmove', 'touchend', 'contextmenu'] as const) on(type, (e) => e.preventDefault());
    el.addEventListener('gesturestart', (e) => e.preventDefault(), { signal });
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    if (e.button === 0 && this.tapStroke(e)) return;
    const rect = this.layers.root.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (e.pointerType === 'touch') {
      const w = this.writingNow;
      if (w && !w.finger) return; // palm while the pen is writing
      if (w && e.timeStamp - w.startedAt > GESTURE_GRACE_MS) return;
      if (w) {
        this.cancelWriting();
        // the first finger joins the gesture
        this.gestures.down(w.pointerId, this.lastTouch.x, this.lastTouch.y, w.startedAt);
      }
      this.capture(e.pointerId);
      if (!w && !this.gestures.active && this.host.fingerDraws()) {
        this.lastTouch = { x, y };
        this.startWriting(e, rect);
      } else this.gestures.down(e.pointerId, x, y, e.timeStamp);
      return;
    }
    if (e.button !== 0) return;
    this.gestures.reset(); // a resting palm must not scroll while writing
    this.capture(e.pointerId);
    this.startWriting(e, rect);
  }

  private lastTouch = { x: 0, y: 0 };

  /** Offers the tap to the host when it lies on a stroke. */
  private tapStroke(e: PointerEvent): boolean {
    if (!this.host.strokeTapped) return false;
    const rect = this.layers.root.getBoundingClientRect();
    const [x, docY] = toDoc(this.view, e.clientX - rect.left, e.clientY - rect.top);
    const index = pageAt(this.scene.layout, docY);
    const page = this.host.pages()[index];
    if (!page) return false;
    const hit = strokeAt(page.strokes, x, docY - this.scene.layout.tops[index]!, TAP_RADIUS / this.view.scale);
    return hit !== null && this.host.strokeTapped(page.id, hit.id);
  }

  private capture(pointerId: number): void {
    try {
      this.layers.root.setPointerCapture(pointerId);
    } catch {
      // the pointer is already gone; events still arrive normally
    }
  }

  private startWriting(e: PointerEvent, rect: DOMRect): void {
    this.endWriting(); // close a stroke whose pointerup never came
    if (this.settle) this.render();
    const [, docY] = toDoc(this.view, e.clientX - rect.left, e.clientY - rect.top);
    const index = pageAt(this.scene.layout, docY);
    const page = this.host.pages()[index];
    if (!page) return;
    if (this.view !== this.drawn) this.render();
    const frame: PointerFrame = {
      left: rect.left,
      top: rect.top,
      viewport: this.view,
      pageTop: this.scene.layout.tops[index]!,
    };
    this.host.writing(true);
    const { def, style } = this.host.tool();
    const session = def.begin(this.toolEnv(index, page, style, frame), toInkPoint(e, frame));
    this.writingNow = { pointerId: e.pointerId, finger: e.pointerType === 'touch', startedAt: e.timeStamp, frame, session };
  }

  private toolEnv(index: number, page: Page, style: ToolStyle, frame: PointerFrame): ToolEnv {
    const v = frame.viewport;
    const transform = {
      scale: v.scale * this.dpr,
      x: v.offsetX * this.dpr,
      y: (v.offsetY + frame.pageTop * v.scale) * this.dpr,
      width: page.width,
      height: page.height,
    };
    return {
      page,
      style,
      dark: this.dark,
      scale: v.scale,
      startInk: (tool: ToolType) => {
        this.ink.begin(tool, style.color, style.width, this.dark, transform);
        return this.ink;
      },
      preview: (shown) => {
        const pages = this.host.pages();
        this.scene.setPages(shown ? pages.map((p, i) => (i === index ? shown : p)) : pages);
        this.requestRender();
      },
      commit: (cmd) => {
        this.host.commit(page.id, cmd);
        this.refresh(); // finished ink must be on screen before the live layer is cleared
      },
      overlay: (draw) => {
        const ctx = this.layers.overlay;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        if (!draw) return;
        ctx.setTransform(transform.scale, 0, 0, transform.scale, transform.x, transform.y);
        draw(ctx);
      },
    };
  }

  private move(e: PointerEvent): void {
    const w = this.writingNow;
    if (w && e.pointerId === w.pointerId) {
      e.preventDefault();
      const coalesced = e.getCoalescedEvents?.() ?? [];
      const points = (coalesced.length ? coalesced : [e]).map((c) => toInkPoint(c, w.frame));
      const predicted = this.host.predict() ? (e.getPredictedEvents?.() ?? []).map((c) => toInkPoint(c, w.frame)) : [];
      if (w.finger) this.lastTouch = { x: e.clientX - w.frame.left, y: e.clientY - w.frame.top };
      w.session.move(points, predicted);
      return;
    }
    if (e.pointerType !== 'touch' || !this.gestures.active) return;
    const rect = this.layers.root.getBoundingClientRect();
    const step = this.gestures.move(e.pointerId, e.clientX - rect.left, e.clientY - rect.top);
    if (step) this.moveView(zoomAround(pan(this.view, step.dx, step.dy), step.focusX, step.focusY, step.zoom));
  }

  private up(e: PointerEvent): void {
    if (this.writingNow?.pointerId === e.pointerId) return this.endWriting();
    if (e.pointerType !== 'touch') return;
    const action = this.gestures.up(e.pointerId, e.timeStamp);
    if (!this.gestures.active && this.view !== this.drawn) this.render();
    if (e.type === 'pointercancel') return;
    if (action === 'undo') this.host.undo();
    if (action === 'redo') this.host.redo();
  }

  private endWriting(): void {
    const w = this.writingNow;
    if (!w) return;
    this.writingNow = null;
    try {
      w.session.end();
    } finally {
      this.ink.clear();
      this.host.writing(false);
    }
  }

  private cancelWriting(): void {
    const w = this.writingNow;
    if (!w) return;
    this.writingNow = null;
    w.session.cancel();
    this.ink.clear();
    this.host.writing(false);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.writingNow) return;
    if (e.ctrlKey || e.metaKey) {
      const rect = this.layers.root.getBoundingClientRect();
      this.moveView(zoomAround(this.view, e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY / 200)));
    } else this.moveView(pan(this.view, -e.deltaX, -e.deltaY));
    if (this.settle) clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.settle = null;
      this.render();
    }, 150);
  }
}
