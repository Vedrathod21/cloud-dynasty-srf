/**
 * SRF-001 Render Farm · Deterministic Placeholder Image Worker
 * Cloud Dynasty Research Prototype (migrated from render_farm/worker.py & diffusers_worker.py)
 *
 * Pure Node.js PNG encoder (zero native deps) producing the exact deterministic
 * placeholder PNG layout from the Pillow worker: prompt-hash color, gold border,
 * header, job metadata, word-wrapped prompt, and prototype footer.
 */

import zlib from 'node:zlib';
import { contentHash } from '../security/identity.js';
import { Job, JobState } from '../backend/job.js';

// In-memory store for rendered PNG buffers keyed by job_id (and node-scoped keys)
export const resultImageStore = new Map<string, Buffer>();

// Compact 5x7 bitmap font (uppercase + lowercase mapped to uppercase, digits, basic punctuation)
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00100', '00100'],
  ',': ['00000', '00000', '00000', '00000', '00000', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '·': ['00000', '00000', '00000', '00100', '00000', '00000', '00000'],
  '×': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRGBPng(width: number, height: number, pixels: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function setPixel(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 3;
  pixels[idx] = r;
  pixels[idx + 1] = g;
  pixels[idx + 2] = b;
}

function drawRectOutline(
  pixels: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: [number, number, number]
): void {
  const [r, g, b] = color;
  for (let t = 0; t < thickness; t++) {
    for (let x = x0 + t; x <= x1 - t; x++) {
      setPixel(pixels, width, height, x, y0 + t, r, g, b);
      setPixel(pixels, width, height, x, y1 - t, r, g, b);
    }
    for (let y = y0 + t; y <= y1 - t; y++) {
      setPixel(pixels, width, height, x0 + t, y, r, g, b);
      setPixel(pixels, width, height, x1 - t, y, r, g, b);
    }
  }
}

function drawText(
  pixels: Uint8Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
  text: string,
  scale: number,
  color: [number, number, number]
): void {
  const [r, g, b] = color;
  let cursorX = startX;
  for (const ch of text) {
    const key = FONT_5X7[ch] ? ch : FONT_5X7[ch.toUpperCase()] ? ch.toUpperCase() : ' ';
    const glyph = FONT_5X7[key];
    for (let row = 0; row < glyph.length; row++) {
      for (let col = 0; col < glyph[row].length; col++) {
        if (glyph[row][col] === '1') {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              setPixel(
                pixels,
                width,
                height,
                cursorX + col * scale + sx,
                startY + row * scale + sy,
                r,
                g,
                b
              );
            }
          }
        }
      }
    }
    cursorX += 6 * scale;
  }
}

export function generatePlaceholderImage(
  prompt: string,
  width = 512,
  height = 512,
  jobId = ''
): { pngBytes: Buffer; sha256: string } {
  const safeW = Math.max(64, Math.min(2048, Math.floor(width)));
  const safeH = Math.max(64, Math.min(2048, Math.floor(height)));

  // Deterministic background colour from prompt hash (matches Python worker.py)
  const h = contentHash(Buffer.from(prompt, 'utf-8'));
  const bgR = (parseInt(h.slice(0, 2), 16) % 180) + 40;
  const bgG = (parseInt(h.slice(2, 4), 16) % 180) + 40;
  const bgB = (parseInt(h.slice(4, 6), 16) % 180) + 40;

  const pixels = new Uint8Array(safeW * safeH * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    pixels[i] = bgR;
    pixels[i + 1] = bgG;
    pixels[i + 2] = bgB;
  }

  // Decorative border
  drawRectOutline(pixels, safeW, safeH, 8, 8, safeW - 9, safeH - 9, 4, [200, 180, 120]);

  const scale = safeW >= 320 ? 2 : 1;
  const lineStep = scale === 2 ? 26 : 14;

  // Title
  drawText(pixels, safeW, safeH, 24, 24, 'CLOUD DYNASTY · SRF-001', scale, [255, 240, 200]);

  // Job info
  drawText(pixels, safeW, safeH, 24, 60, `JOB: ${jobId}`, scale, [220, 220, 220]);
  drawText(pixels, safeW, safeH, 24, 90, `SIZE: ${safeW}×${safeH}`, scale, [200, 200, 200]);

  // Prompt (wrapped)
  let y = 136;
  const charPx = 6 * scale;
  const maxChars = Math.max(12, Math.floor((safeW - 48) / charPx));
  const words = prompt.split(/\s+/).filter(Boolean);
  let line = '';

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (test.length > maxChars) {
      drawText(pixels, safeW, safeH, 24, y, line, scale, [255, 255, 255]);
      y += lineStep;
      line = w;
      if (y > safeH - 64) {
        break;
      }
    } else {
      line = test;
    }
  }
  if (line && y <= safeH - 64) {
    drawText(pixels, safeW, safeH, 24, y, line, scale, [255, 255, 255]);
  }

  // Footer
  drawText(
    pixels,
    safeW,
    safeH,
    24,
    Math.max(24, safeH - 36),
    'MOCK RENDER · RESEARCH PROTOTYPE',
    1,
    [220, 220, 200]
  );

  const pngBytes = encodeRGBPng(safeW, safeH, pixels);
  return { pngBytes, sha256: contentHash(pngBytes) };
}

export function executeJob(job: Job): Job {
  job.transition(JobState.RENDERING);

  if (job.job_type !== 'image_generation' && job.job_type !== 'txt2img') {
    job.transition(JobState.FAILED);
    job.error = `Unsupported job_type: ${job.job_type}`;
    return job;
  }

  try {
    // Diffusers / PyTorch is not available in Node.js container; automatic fallback to deterministic placeholder
    const { pngBytes, sha256 } = generatePlaceholderImage(
      job.prompt,
      job.width,
      job.height,
      job.job_id
    );
    resultImageStore.set(job.job_id, pngBytes);
    job.result_path = `/api/v1/jobs/${job.job_id}/result`;
    job.result_hash = sha256;
    job.metadata.render_engine = 'placeholder';
    job.metadata.result_bytes = pngBytes.length;
    job.transition(JobState.COMPLETED);
  } catch (err) {
    job.transition(JobState.FAILED);
    job.error = err instanceof Error ? err.message : String(err);
  }

  return job;
}
