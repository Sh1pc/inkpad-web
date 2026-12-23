/** Canvas engine: owns the layers, routes pen / finger / mouse input, keeps the viewport. No UI framework. */
import type { EditCommand } from '../history/commands';
import { strokeAt } from '../ink/hit';
import type { Page, ToolType } from '../model/types';
import type { PageImages } from '../pdf/pageImages';
import type { ToolDefinition, ToolEnv, ToolSession, ToolStyle } from '../tools/types';
import { Gestures, isPalmTouch, MAX_FINGERTIP } from './gestures';
import { createLayers, type Layers } from './layers';
import { mostVisiblePage, pageAt } from './layout';
import { LongPress } from './longPress';
import { LiveInk } from './liveInk';
import { toInkPoint, type PointerFrame } from './pointer';
import { Scene } from './scene';
import { clampToContent, fitWidth, pan, toDoc, zoomAround, type Viewport } from './viewport';

export interface EnginePlace {
  readonly pageId: string;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number | null;
}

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
  /** A zigzag over ink erases it. */
  scratchOut?(): boolean;
  /** Hold still at the end of a stroke to snap to a shape. */
  holdToShape?(): boolean;
  /** Pen or finger held still: coordinates are CSS px inside the canvas. Without it long press does nothing. */
  radial?(phase: 'open' | 'move' | 'release' | 'cancel', x: number, y: number): void;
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
const PAN_BUDGET_MS = 8;
const SETTLE_BUDGET_MS = 10;
const PREFETCH_DELAY_MS = 120;
const MARGIN = 16;
const TOP_MARGIN = 76;
const isFingertip = (e: PointerEvent) => Math.max(e.width, e.height) < MAX_FINGERTIP;
/** How close (CSS px) a tap must be to a stroke to count as touching it. */
const TAP_RADIUS = 14;

export class CanvasEngine {
  private readonly layers: Layers;
  private readonly scene = new Scene();
  private readonly ink: LiveInk;
  private readonly gestures = new Gestures();
  /** when the pen last touched down or lifted (performance.now clock), null before the first stroke */
  private lastPenAt: number | null = null;
  private readonly observer: ResizeObserver;
  private readonly abort = new AbortController();
  private view: Viewport = { scale: 1, offsetX: 0, offsetY: 0 };
  /** viewport the base layer was last drawn with */
  private drawn: Viewport = this.view;
  private writingNow: Writing | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private screenDpr = 0;
  private frame = 0;
  private settle: ReturnType<typeof setTimeout> | null = null;
  private prefetchTimer: ReturnType<typeof setTimeout> | null = null;
  private fitted = false;
  private readonly press = new LongPress();
  /** pointer that drives the open radial menu */
  private menuPointer: number | null = null;
  private readonly viewListeners = new Set<() => void>();

  constructor(
    private readonly container: HTMLElement,
    private readonly host: EngineHost,
    private readonly options: { desynchronized?: boolean; backgrounds?: PageImages; place?: EnginePlace | null } = {},
  ) {
    this.scene.backgrounds = options.backgrounds ?? null;
    options.backgrounds?.subscribe((ref) => {
      this.scene.backgroundLoaded(ref);
      this.requestRender();
    });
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

  /** Canvas size in CSS px. */
  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Called whenever the view pans, zooms or resizes. */
  onViewport(listener: () => void): () => void {
    this.viewListeners.add(listener);
    return () => void this.viewListeners.delete(listener);
  }

  /** Where the page's top-left corner is on screen, and the zoom. */
  pageOrigin(pageId: string): { x: number; y: number; scale: number } | null {
    const top = this.scene.layout.tops[this.host.pages().findIndex((p) => p.id === pageId)];
    if (top === undefined) return null;
    return { x: this.view.offsetX, y: this.view.offsetY + top * this.view.scale, scale: this.view.scale };
  }

  /** The page in the middle of the screen and that point in page coordinates. */
  screenCenter(): { pageId: string; x: number; y: number } | null {
    return this.pagePoint(this.width / 2, this.height / 2);
  }

  pagePoint(screenX: number, screenY: number): { pageId: string; x: number; y: number } | null {
    const [x, docY] = toDoc(this.view, screenX, screenY);
    const index = pageAt(this.scene.layout, docY);
    const page = this.host.pages()[index];
    return page ? { pageId: page.id, x, y: docY - this.scene.layout.tops[index]! } : null;
  }

  currentPage(): number {
    const { scale, offsetY } = this.view;
    return mostVisiblePage(this.scene.layout, -offsetY / scale, (this.height - offsetY) / scale);
  }

  /** Moves the view so that the document point (x, y) is in the middle. */
  centerOn(x: number, y: number): void {
    const { scale } = this.view;
    this.setViewport({ scale, offsetX: this.width / 2 - x * scale, offsetY: this.height / 2 - y * scale });
    this.requestRender();
  }

  showPoint(pageId: string, x: number, y: number): void {
    const l = this.scene.layout;
    const top = l.tops[this.host.pages().findIndex((p) => p.id === pageId)];
    if (top === undefined) return;
    this.centerOn(l.infinite ? x : (this.width / 2 - this.view.offsetX) / this.view.scale, y + top);
  }

  place(): EnginePlace | null {
    const at = this.fitted ? this.screenCenter() : null;
    if (!at) return null;
    const l = this.scene.layout;
    const fits = !l.infinite && Math.abs(this.view.scale - fitWidth(this.width, l.width, MARGIN).scale) < 0.01;
    return { ...at, index: this.host.pages().findIndex((p) => p.id === at.pageId), scale: fits ? null : this.view.scale };
  }

  private restore(place: EnginePlace): void {
    const pages = this.host.pages();
    const known = pages.findIndex((p) => p.id === place.pageId);
    const top = this.scene.layout.tops[known < 0 ? Math.min(place.index, pages.length - 1) : known];
    if (top === undefined || ![place.x, place.y].every(Number.isFinite)) return;
    if (place.scale) this.view = zoomAround(this.view, 0, 0, place.scale / this.view.scale);
    const { scale } = this.view;
    const x = place.scale ? this.width / 2 - place.x * scale : this.view.offsetX;
    this.setViewport({ scale, offsetX: x, offsetY: this.height / 2 - (place.y + top) * scale });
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
    this.viewChanged();
  }

  /** Fit the page width (paged) or 100% of an A4-wide view around the middle of the screen (infinite). */
  resetView(): void {
    const l = this.scene.layout;
    this.view = l.infinite
      ? zoomAround(this.view, this.width / 2, this.height / 2, Math.max(0.3, Math.min(1, this.width / 1240)) / this.view.scale)
      : fitWidth(this.width, l.width, MARGIN, TOP_MARGIN);
    this.viewChanged();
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
    this.press.cancel();
    this.closeMenu('cancel', 0, 0);
    this.abort.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    if (this.settle) clearTimeout(this.settle);
    if (this.prefetchTimer) clearTimeout(this.prefetchTimer);
    this.scene.dispose();
    this.options.backgrounds?.dispose();
    this.layers.dispose();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    if (this.fitted && w === this.width && h === this.height && window.devicePixelRatio === this.screenDpr) return;
    this.screenDpr = window.devicePixelRatio;
    this.endWriting();
    this.width = w;
    this.height = h;
    this.dpr = this.layers.resize(w, h);
    this.scene.touch();
    if (!this.fitted) {
      this.fitted = true;
      if (this.scene.layout.infinite) {
        this.view = { scale: Math.max(0.3, Math.min(1, w / 1240)), offsetX: 0, offsetY: 0 };
        this.viewChanged();
      } else this.resetView();
      if (this.options.place) this.restore(this.options.place);
    } else this.viewChanged();
    this.render();
  }

  private viewChanged(): void {
    this.host.viewportChanged(this.view);
    this.viewListeners.forEach((l) => l());
  }

  private render(budgetMs = Infinity): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.width || (!this.scene.stale && this.view === this.drawn)) return;
    const complete = this.scene.render(this.layers.base, this.view, this.dpr, budgetMs);
    this.layers.base.canvas.style.transform = '';
    this.drawn = this.view;
    if (complete) this.schedulePrefetch();
    else this.requestRender();
  }

  private requestRender(): void {
    this.frame ||= requestAnimationFrame(() => this.render(PAN_BUDGET_MS));
  }

  private sharpen(): void {
    if (!this.width) return;
    if (this.view.scale === this.drawn.scale) {
      if (this.view !== this.drawn || this.scene.stale) this.requestRender();
      return;
    }
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const { width, height } = this.layers.base.canvas;
    if (this.scene.prepare(this.view, this.dpr, width, height, SETTLE_BUDGET_MS)) return this.render();
    this.frame = requestAnimationFrame(() => this.sharpen());
  }

  private schedulePrefetch(): void {
    if (this.prefetchTimer) clearTimeout(this.prefetchTimer);
    this.prefetchTimer = setTimeout(() => {
      this.prefetchTimer = null;
      if (this.writingNow || this.gestures.active || this.frame || this.view !== this.drawn) return;
      const { width, height } = this.layers.base.canvas;
      if (!this.scene.prefetch(this.view, this.dpr, width, height, PAN_BUDGET_MS)) this.schedulePrefetch();
    }, PREFETCH_DELAY_MS);
  }

  /** While zooming, move the already rendered picture with CSS; redraw sharp when the gesture ends. */
  private moveView(v: Viewport): void {
    this.setViewport(v);
    if (this.view.scale === this.drawn.scale) return this.requestRender();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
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
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState !== 'visible') return;
        this.scene.repaint();
        this.render();
      },
      { signal },
    );
  }

  private penIdleMs(now: number): number | null {
    if (this.lastPenAt === null) return null;
    return Math.abs(now - this.lastPenAt);
  }

  private isPalm(e: PointerEvent): boolean {
    return e.pointerType === 'touch' && isPalmTouch(Math.max(e.width, e.height), this.penIdleMs(e.timeStamp));
  }

  private down(e: PointerEvent): void {
    e.preventDefault();
    const rect = this.layers.root.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (this.menuPointer !== null) {
      if (e.pointerType !== 'pen') return;
      this.closeMenu('cancel', 0, 0); // a resting hand opened it; the pen wins
    }
    const now = this.writingNow;
    if (!now && !this.gestures.active && e.button === 0 && !this.isPalm(e) && this.tapStroke(e)) return;
    const palm = e.pointerType === 'touch' && now?.finger === false;
    if (!palm) this.press.cancel();
    if (e.pointerType === 'touch') {
      const w = this.writingNow;
      // a palm landing between strokes (or right after the pen) must not move the canvas
      if (!w && !this.gestures.active && this.isPalm(e)) return;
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
        if (isFingertip(e)) this.armLongPress(e.pointerId, x, y);
      } else {
        const alone = !this.gestures.active;
        this.gestures.down(e.pointerId, x, y, e.timeStamp);
        if (alone && isFingertip(e)) this.armLongPress(e.pointerId, x, y);
      }
      return;
    }
    if (e.button !== 0) return;
    this.lastPenAt = e.timeStamp;
    this.gestures.reset(); // a resting palm must not scroll while writing
    this.capture(e.pointerId);
    this.startWriting(e, rect);
    this.armLongPress(e.pointerId, x, y);
  }

  /** Holding still replaces whatever was starting (a dot, a pan) with the radial menu. */
  private armLongPress(pointerId: number, x: number, y: number): void {
    if (!this.host.radial || this.writingNow?.session.noLongPress) return;
    this.pressPointer = pointerId;
    this.press.start(x, y, () => {
      this.cancelWriting();
      this.gestures.reset();
      this.menuPointer = pointerId;
      this.host.radial?.('open', x, y);
    });
  }

  private pressPointer = -1;

  private closeMenu(phase: 'release' | 'cancel', x: number, y: number): void {
    if (this.menuPointer === null) return;
    this.menuPointer = null;
    this.host.radial?.(phase, x, y);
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
      x: Math.round(v.offsetX * this.dpr),
      y: Math.round(v.offsetY * this.dpr) + frame.pageTop * v.scale * this.dpr,
      width: page.width,
      height: page.height,
    };
    return {
      page,
      style,
      dark: this.dark && !page.background,
      scale: v.scale,
      scratchOut: this.host.scratchOut?.() ?? false,
      holdToShape: this.host.holdToShape?.() ?? true,
      startInk: (tool: ToolType) => {
        this.ink.begin(tool, style.color, style.width, this.dark && !page.background, transform);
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
    if (e.pointerId === this.menuPointer || (e.pointerId === this.pressPointer && this.press.waiting)) {
      const rect = this.layers.root.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (e.pointerId === this.menuPointer) return void this.host.radial?.('move', x, y);
      this.press.move(x, y);
    }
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
    if (e.pointerId === this.pressPointer) this.press.cancel();
    if (e.pointerId === this.menuPointer) {
      const rect = this.layers.root.getBoundingClientRect();
      return this.closeMenu(e.type === 'pointercancel' ? 'cancel' : 'release', e.clientX - rect.left, e.clientY - rect.top);
    }
    if (this.writingNow?.pointerId === e.pointerId) return this.endWriting();
    if (e.pointerType !== 'touch') return;
    const action = this.gestures.up(e.pointerId, e.timeStamp);
    if (!this.gestures.active && this.view !== this.drawn) this.sharpen();
    if (e.type === 'pointercancel') return;
    if (action === 'undo') this.host.undo();
    if (action === 'redo') this.host.redo();
  }

  private endWriting(): void {
    const w = this.writingNow;
    if (!w) return;
    this.writingNow = null;
    if (!w.finger) this.lastPenAt = performance.now();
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
      this.sharpen();
    }, 150);
  }
}
