// A minimal PNG decoder for the asset pipeline (P10-01): the palette bake samples a character's base-colour texture
// at each vertex. It covers what the Quaternius packs use (8-bit RGB and RGBA, non-interlaced, all five row filters)
// and refuses anything else by name. The bytes are untrusted pack data: lengths are checked, CRCs are not needed.
import { unzlibSync } from 'fflate';

export interface DecodedPng {
  width: number;
  height: number;
  /** width × height × 4 bytes, row by row from the top. */
  rgba: Uint8Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Biggest side accepted: a guard against a hostile header asking for gigabytes. */
const MAX_SIDE = 8192;

const u32 = (b: Uint8Array, o: number) => ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(bytes: Uint8Array): DecodedPng {
  if (bytes.length < 8 || SIGNATURE.some((v, i) => bytes[i] !== v)) throw new Error('not a PNG file');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Uint8Array[] = [];
  for (let o = 8; o + 8 <= bytes.length; ) {
    const len = u32(bytes, o);
    const type = String.fromCharCode(bytes[o + 4]!, bytes[o + 5]!, bytes[o + 6]!, bytes[o + 7]!);
    const data = bytes.subarray(o + 8, o + 8 + len);
    if (data.length !== len) throw new Error(`PNG chunk ${type} is truncated`);
    if (type === 'IHDR') {
      width = u32(data, 0);
      height = u32(data, 4);
      const [depth, colour, , , interlace] = [data[8], data[9], data[10], data[11], data[12]];
      if (depth !== 8) throw new Error(`PNG bit depth ${depth} is not supported (8 only)`);
      if (colour !== 2 && colour !== 6) throw new Error(`PNG colour type ${colour} is not supported (RGB or RGBA only)`);
      if (interlace !== 0) throw new Error('interlaced PNG is not supported');
      if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new Error(`PNG size ${width}×${height} is out of range`);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (!channels) throw new Error('PNG has no IHDR');
  const joined = new Uint8Array(idat.reduce((s, d) => s + d.length, 0));
  let at = 0;
  for (const d of idat) {
    joined.set(d, at);
    at += d.length;
  }
  const stride = width * channels;
  const raw = unzlibSync(joined, { out: new Uint8Array(height * (stride + 1)) });
  if (raw.length < height * (stride + 1)) throw new Error('PNG image data is truncated');
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      let pred: number;
      if (filter === 0) pred = 0;
      else if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) pred = paeth(a, b, c);
      else throw new Error(`PNG row filter ${filter} is invalid`);
      cur[i] = (row[i]! + pred) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = cur[x * channels]!;
      rgba[o + 1] = cur[x * channels + 1]!;
      rgba[o + 2] = cur[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? cur[x * channels + 3]! : 255;
    }
    [prev, cur] = [cur, prev];
  }
  return { width, height, rgba };
}
