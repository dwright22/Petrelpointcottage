import { crc32, deflateSync, inflateSync } from 'node:zlib';

// Reads and writes the PNG files a browser screenshot is saved as, so two
// screenshots can be compared pixel by pixel with rules of our own (see
// parity.spec.ts). Only what a screenshot uses is handled: 8 bits a channel,
// RGB or RGBA, not interlaced. Anything else is refused, not guessed at.

/** A picture as plain RGBA bytes, four a pixel, row after row from the top. */
export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

const SIGNATURE = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Turns the bytes of a PNG file into a picture. */
export function decodePng(file: Uint8Array): Picture {
  const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG file');
  let width = 0;
  let height = 0;
  let channels = 0;
  const packed: Buffer[] = [];
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const kind = bytes.toString('latin1', at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, colour, , , interlace] = [body[8], body[9], body[10], body[11], body[12]];
      if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) {
        throw new Error(`A PNG of this kind is not handled: depth ${depth}, colour type ${colour}, interlace ${interlace}`);
      }
      channels = colour === 6 ? 4 : 3;
    } else if (kind === 'IDAT') packed.push(body);
    else if (kind === 'IEND') break;
    at += 12 + length;
  }
  if (width === 0 || height === 0 || channels === 0) throw new Error('The PNG has no header');

  const raw = inflateSync(Buffer.concat(packed));
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error(`The PNG holds ${raw.length} bytes, not the ${(stride + 1) * height} its size needs`);

  // Each row starts with one byte that says how it was filtered. Undo it in place, row by row.
  const lines = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? (lines[to + x - channels] ?? 0) : 0;
      const up = y > 0 ? (lines[to + x - stride] ?? 0) : 0;
      const upLeft = y > 0 && x >= channels ? (lines[to + x - stride - channels] ?? 0) : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const guess = left + up - upLeft;
        const [toLeft, toUp, toUpLeft] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - upLeft)];
        predicted = toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft;
      } else if (filter !== 0) throw new Error(`Row ${y} has a filter that does not exist: ${filter}`);
      lines[to + x] = ((raw[from + x] ?? 0) + predicted) & 0xff;
    }
  }
  if (channels === 4) return { width, height, data: lines };

  const data = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    data[pixel * 4] = lines[pixel * 3] ?? 0;
    data[pixel * 4 + 1] = lines[pixel * 3 + 1] ?? 0;
    data[pixel * 4 + 2] = lines[pixel * 3 + 2] ?? 0;
    data[pixel * 4 + 3] = 255;
  }
  return { width, height, data };
}

function chunk(kind: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}

/** Turns a picture into the bytes of a PNG file. */
export function encodePng({ width, height, data }: Picture): Buffer {
  if (data.length !== width * height * 4) throw new Error('The picture does not hold four bytes for every pixel');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  // Every row unfiltered (a leading 0).
  for (let y = 0; y < height; y += 1) raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([Buffer.from(SIGNATURE), chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
