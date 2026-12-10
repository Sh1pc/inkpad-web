/** Binary .inkp page format, byte-compatible with Android PageCodec.kt. All values big-endian. */
import { unzlibSync, zlibSync } from 'fflate';
import { PAPER_TEMPLATES, TOOL_TYPES, type BackgroundRef, type InkPoint, type Page, type Stroke } from '../model/types';

const MAGIC = 0x494e4b50; // "INKP"
const VERSION = 1;
const Q = 65535;
const HALF_PI = Math.fround(Math.PI / 2);
const TWO_PI = Math.fround(Math.PI * 2);
const POINT_BYTES = 18;
const MAX_BODY = 512 * 1024 * 1024;

const utf8 = new TextEncoder();

export function encodePage(page: Page): Uint8Array {
  const body = writeBody(page);
  const packed = zlibSync(body, { level: 1 });
  const out = new Uint8Array(12 + packed.length);
  const head = new DataView(out.buffer);
  head.setInt32(0, MAGIC);
  head.setInt32(4, VERSION);
  head.setInt32(8, body.length);
  out.set(packed, 12);
  return out;
}

export function decodePage(bytes: Uint8Array): Page {
  if (bytes.length < 12) throw new Error('Файл страницы обрезан');
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (head.getInt32(0) !== MAGIC) throw new Error('Это не страница Inkpad');
  const version = head.getInt32(4);
  if (version > VERSION) throw new Error(`Неподдерживаемая версия страницы ${version}`);
  const size = head.getInt32(8);
  if (size < 0 || size > MAX_BODY) throw new Error('Повреждён файл страницы');
  const body = unzlibSync(bytes.subarray(12), { out: new Uint8Array(size) });
  if (body.length !== size) throw new Error('Файл страницы обрезан');
  return readBody(new Reader(body));
}

const quant = (v: number, max: number): number => Math.trunc((Math.min(max, Math.max(0, v)) / max) * Q);
const dequant = (q: number, max: number): number => (q / Q) * max;

function writeBody(page: Page): Uint8Array {
  const bg = page.background;
  const id = utf8.encode(page.id);
  const pdf = bg?.pdfFile != null ? utf8.encode(bg.pdfFile) : null;
  const image = bg?.imageFile != null ? utf8.encode(bg.imageFile) : null;
  const points = page.strokes.reduce((n, s) => n + s.points.length, 0);
  const size =
    64 + id.length + (pdf?.length ?? 0) + (image?.length ?? 0) + page.strokes.length * 29 + points * POINT_BYTES;
  const buf = new Uint8Array(size);
  const v = new DataView(buf.buffer);
  let o = 0;
  const u8 = (x: number) => void v.setUint8(o++, x);
  const i32 = (x: number) => (v.setInt32(o, x), (o += 4));
  const f32 = (x: number) => (v.setFloat32(o, x), (o += 4));
  const u16 = (x: number) => (v.setUint16(o, x), (o += 2));
  const i64 = (x: bigint) => (v.setBigInt64(o, x), (o += 8));
  const str = (b: Uint8Array) => (i32(b.length), buf.set(b, o), (o += b.length));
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
  i32(page.strokes.length);
  for (const s of page.strokes) {
    i64(BigInt(s.id));
    u8(TOOL_TYPES.indexOf(s.tool));
    i32(s.color);
    f32(s.baseWidth);
    i32(s.points.length);
    const t0 = Math.round(s.points[0]?.t ?? 0);
    i64(BigInt(t0));
    for (const p of s.points) {
      f32(p.x);
      f32(p.y);
      u16(quant(p.pressure, 1));
      u16(quant(p.tilt, HALF_PI));
      u16(quant(p.orientation + Math.PI, TWO_PI));
      i32(Math.round(p.t) - t0);
    }
  }
  return buf.subarray(0, o);
}

class Reader {
  private o = 0;
  private readonly v: DataView;
  constructor(private readonly b: Uint8Array) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  get remaining(): number {
    return this.b.length - this.o;
  }
  private take(n: number): number {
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

function readBody(r: Reader): Page {
  const id = r.str();
  const width = r.f32();
  const height = r.f32();
  const template = PAPER_TEMPLATES[r.u8()];
  if (!template) throw new Error('Неизвестный шаблон бумаги');
  const background = readBackground(r);
  const count = r.i32();
  if (count < 0 || count > r.remaining / 29) throw new Error('Повреждён файл страницы');
  const strokes = Array.from({ length: count }, () => readStroke(r));
  return { id, width, height, template, strokes, background };
}

function readBackground(r: Reader): BackgroundRef | null {
  if (r.u8() === 0) return null;
  const pdfFile = r.optStr();
  const index = r.i32();
  const imageFile = r.optStr();
  return { pdfFile, pdfPageIndex: index >= 0 ? index : null, imageFile };
}

function readStroke(r: Reader): Stroke {
  const id = r.i64().toString();
  const tool = TOOL_TYPES[r.u8()];
  if (!tool) throw new Error('Неизвестный инструмент');
  const color = r.i32();
  const baseWidth = r.f32();
  const n = r.i32();
  if (n < 0 || n > r.remaining / POINT_BYTES) throw new Error('Повреждён файл страницы');
  const t0 = Number(r.i64());
  const points = Array.from({ length: n }, (): InkPoint => {
    const x = r.f32();
    const y = r.f32();
    const pressure = dequant(r.u16(), 1);
    const tilt = dequant(r.u16(), HALF_PI);
    const orientation = dequant(r.u16(), TWO_PI) - Math.PI;
    return { x, y, pressure, tilt, orientation, t: t0 + r.i32() };
  });
  return { id, tool, color, baseWidth, points };
}
