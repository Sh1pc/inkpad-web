/** Binary .inkp page format, byte-compatible with Android PageCodec.kt. All values big-endian. */
import { unzlibSync, zlibSync } from 'fflate';
import { PAPER_TEMPLATES, TOOL_TYPES, type BackgroundRef, type InkPoint, type Page, type Stroke } from '../model/types';

const MAGIC = 0x494e4b50; // "INKP"
const VERSION = 1;
const Q = 65535;
const HALF_PI = Math.fround(Math.PI / 2);
const TWO_PI = Math.fround(Math.PI * 2);
const POINT_BYTES = 18;
const STROKE_BYTES = 29;
const MAX_BODY = 512 * 1024 * 1024;

const utf8 = new TextEncoder();

export const encodePage = (page: Page): Uint8Array => packBody(encodeBody(page));

export function packBody(body: Uint8Array): Uint8Array {
  const packed = zlibSync(body, { level: 1 });
  const out = new Uint8Array(12 + packed.length);
  const head = new DataView(out.buffer);
  head.setInt32(0, MAGIC);
  head.setInt32(4, VERSION);
  head.setInt32(8, body.length);
  out.set(packed, 12);
  return out;
}

export const decodePage = (bytes: Uint8Array): Page => readBody(new Reader(unpackBody(bytes)));

export const decodeBackground = (bytes: Uint8Array): BackgroundRef | null => readHeader(new Reader(unpackBody(bytes))).background;

function unpackBody(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 12) throw new Error('Файл страницы обрезан');
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (head.getInt32(0) !== MAGIC) throw new Error('Это не страница Inkpad');
  const version = head.getInt32(4);
  if (version > VERSION) throw new Error(`Неподдерживаемая версия страницы ${version}`);
  const size = head.getInt32(8);
  if (size < 0 || size > MAX_BODY) throw new Error('Повреждён файл страницы');
  const body = unzlibSync(bytes.subarray(12), { out: new Uint8Array(size) });
  if (body.length !== size) throw new Error('Файл страницы обрезан');
  return body;
}

const quant = (v: number, max: number): number => Math.trunc((Math.min(max, Math.max(0, v)) / max) * Q);
const dequant = (q: number, max: number): number => (q / Q) * max;

const strokeBytes = new WeakMap<Stroke, Uint8Array>();

function encodeStroke(s: Stroke): Uint8Array {
  const known = strokeBytes.get(s);
  if (known) return known;
  const bytes = new Uint8Array(STROKE_BYTES + s.points.length * POINT_BYTES);
  const v = new DataView(bytes.buffer);
  const t0 = Math.round(s.points[0]?.t ?? 0);
  v.setBigInt64(0, BigInt(s.id));
  v.setUint8(8, TOOL_TYPES.indexOf(s.tool));
  v.setInt32(9, s.color);
  v.setFloat32(13, s.baseWidth);
  v.setInt32(17, s.points.length);
  v.setBigInt64(21, BigInt(t0));
  let o = STROKE_BYTES;
  for (const p of s.points) {
    v.setFloat32(o, p.x);
    v.setFloat32(o + 4, p.y);
    v.setUint16(o + 8, quant(p.pressure, 1));
    v.setUint16(o + 10, quant(p.tilt, HALF_PI));
    v.setUint16(o + 12, quant(p.orientation + Math.PI, TWO_PI));
    v.setInt32(o + 14, Math.round(p.t) - t0);
    o += POINT_BYTES;
  }
  strokeBytes.set(s, bytes);
  return bytes;
}

export function encodeBody(page: Page): Uint8Array {
  const bg = page.background;
  const id = utf8.encode(page.id);
  const pdf = bg?.pdfFile != null ? utf8.encode(bg.pdfFile) : null;
  const image = bg?.imageFile != null ? utf8.encode(bg.imageFile) : null;
  const strokes = page.strokes.map(encodeStroke);
  const size = 64 + id.length + (pdf?.length ?? 0) + (image?.length ?? 0) + strokes.reduce((n, b) => n + b.length, 0);
  const buf = new Uint8Array(size);
  const v = new DataView(buf.buffer);
  let o = 0;
  const u8 = (x: number) => void v.setUint8(o++, x);
  const i32 = (x: number) => (v.setInt32(o, x), (o += 4));
  const f32 = (x: number) => (v.setFloat32(o, x), (o += 4));
  const raw = (b: Uint8Array) => (buf.set(b, o), (o += b.length));
  const str = (b: Uint8Array) => (i32(b.length), raw(b));
  const optStr = (b: Uint8Array | null) => (u8(b ? 1 : 0), b && str(b));

  str(id);
  f32(page.width);
  f32(page.height);
  u8(PAPER_TEMPLATES.indexOf(page.template));
  u8(bg ? 1 : 0);
  if (bg) {
    optStr(pdf);
    i32(bg.pdfPageIndex ?? -1);
    optStr(image);
  }
  i32(strokes.length);
  strokes.forEach(raw);
  return buf.subarray(0, o);
}

class Reader {
  private o = 0;
  get at(): number {
    return this.o;
  }
  readonly v: DataView;
  constructor(readonly b: Uint8Array) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  get remaining(): number {
    return this.b.length - this.o;
  }
  take(n: number): number {
    if (n > this.remaining) throw new Error('Файл страницы обрезан');
    const at = this.o;
    this.o += n;
    return at;
  }
  u8 = () => this.v.getUint8(this.take(1));
  u16 = () => this.v.getUint16(this.take(2));
  i32 = () => this.v.getInt32(this.take(4));
  f32 = () => this.v.getFloat32(this.take(4));
  i64 = () => this.v.getBigInt64(this.take(8));
  str(): string {
    const n = this.i32();
    if (n < 0) throw new Error('Повреждён файл страницы');
    const at = this.take(n);
    return new TextDecoder().decode(this.b.subarray(at, at + n));
  }
  optStr = (): string | null => (this.u8() !== 0 ? this.str() : null);
}

function readHeader(r: Reader): Omit<Page, 'strokes'> {
  const id = r.str();
  const width = r.f32();
  const height = r.f32();
  const template = PAPER_TEMPLATES[r.u8()];
  if (!template) throw new Error('Неизвестный шаблон бумаги');
  return { id, width, height, template, background: readBackground(r) };
}

function readBody(r: Reader): Page {
  const header = readHeader(r);
  const count = r.i32();
  if (count < 0 || count > r.remaining / STROKE_BYTES) throw new Error('Повреждён файл страницы');
  const strokes = Array.from({ length: count }, () => readStroke(r));
  return { ...header, strokes };
}

function readBackground(r: Reader): BackgroundRef | null {
  if (r.u8() === 0) return null;
  const pdfFile = r.optStr();
  const index = r.i32();
  const imageFile = r.optStr();
  return { pdfFile, pdfPageIndex: index >= 0 ? index : null, imageFile };
}

function readStroke(r: Reader): Stroke {
  const start = r.at;
  const id = r.i64().toString();
  const tool = TOOL_TYPES[r.u8()];
  if (!tool) throw new Error('Неизвестный инструмент');
  const color = r.i32();
  const baseWidth = r.f32();
  const n = r.i32();
  if (n < 0 || n > r.remaining / POINT_BYTES) throw new Error('Повреждён файл страницы');
  const t0 = Number(r.i64());
  const { v } = r;
  let o = r.take(n * POINT_BYTES);
  const points: InkPoint[] = [];
  for (let i = 0; i < n; i++, o += POINT_BYTES) {
    points.push({
      x: v.getFloat32(o),
      y: v.getFloat32(o + 4),
      pressure: dequant(v.getUint16(o + 8), 1),
      tilt: dequant(v.getUint16(o + 10), HALF_PI),
      orientation: dequant(v.getUint16(o + 12), TWO_PI) - Math.PI,
      t: t0 + v.getInt32(o + 14),
    });
  }
  const stroke: Stroke = { id, tool, color, baseWidth, points };
  strokeBytes.set(stroke, r.b.subarray(start, r.at));
  return stroke;
}
