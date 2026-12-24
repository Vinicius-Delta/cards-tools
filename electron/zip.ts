/**
 * Just enough of the ZIP format for project files: entries are stored as they are (pictures and
 * videos are already compressed), and a file someone zipped again with compression still reads.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

export type ZipSource = { name: string; data: Buffer } | { name: string; file: string };

export interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  packed: number;
  size: number;
  /** Where the entry's local header starts. */
  offset: number;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8 = 0x0800;
/** Larger needs ZIP64, which this does not write. */
const LIMIT = 0xffffffff;
const CHUNK = 1 << 20;

/** A file's checksum and size, read a piece at a time. */
async function measure(file: string): Promise<{ crc: number; size: number }> {
  let crc = 0;
  let size = 0;
  for await (const chunk of fs.createReadStream(file, { highWaterMark: CHUNK }) as AsyncIterable<Buffer>) {
    crc = zlib.crc32(chunk, crc);
    size += chunk.length;
  }
  return { crc, size };
}

/** MS-DOS date and time, as ZIP headers keep them. */
function stamp(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** Writes the whole archive beside `target` and then puts it in its place, so a failure keeps the old file. */
export async function writeZip(target: string, sources: ZipSource[]): Promise<void> {
  const tmp = `${target}.tmp`;
  const { time, date } = stamp(new Date());
  const out = await fs.promises.open(tmp, 'w');
  try {
    let offset = 0;
    const directory: Buffer[] = [];
    const put = async (b: Buffer): Promise<void> => {
      for (let at = 0; at < b.length; ) at += (await out.write(b, at, b.length - at)).bytesWritten;
      offset += b.length;
    };
    for (const s of sources) {
      const name = Buffer.from(s.name, 'utf8');
      const { crc, size } = 'data' in s ? { crc: zlib.crc32(s.data), size: s.data.length } : await measure(s.file);
      const start = offset;
      if (start + size >= LIMIT) throw new Error('The project is too large for one file (4 GB)');
      const local = Buffer.alloc(30);
      local.writeUInt32LE(LOCAL, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(UTF8, 6);
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(date, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(size, 18);
      local.writeUInt32LE(size, 22);
      local.writeUInt16LE(name.length, 26);
      await put(Buffer.concat([local, name]));
      if ('data' in s) await put(s.data);
      else {
        let sent = 0;
        for await (const chunk of fs.createReadStream(s.file, { highWaterMark: CHUNK }) as AsyncIterable<Buffer>) {
          await put(chunk);
          sent += chunk.length;
        }
        if (sent !== size) throw new Error(`${s.name} changed while it was being saved`);
      }
      const central = Buffer.alloc(46);
      central.writeUInt32LE(CENTRAL, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(UTF8, 8);
      central.writeUInt16LE(time, 12);
      central.writeUInt16LE(date, 14);
      central.writeUInt32LE(crc, 16);
      central.writeUInt32LE(size, 20);
      central.writeUInt32LE(size, 24);
      central.writeUInt16LE(name.length, 28);
      central.writeUInt32LE(start, 42);
      directory.push(Buffer.concat([central, name]));
    }
    const from = offset;
    for (const d of directory) await put(d);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(END, 0);
    end.writeUInt16LE(directory.length, 8);
    end.writeUInt16LE(directory.length, 10);
    end.writeUInt32LE(offset - from, 12);
    end.writeUInt32LE(from, 16);
    await put(end);
    await out.sync();
    await out.close();
    await fs.promises.rename(tmp, target);
  } catch (err) {
    await out.close().catch(() => {});
    await fs.promises.rm(tmp, { force: true });
    throw err;
  }
}

function readAt(fd: number, offset: number, length: number): Buffer {
  const b = Buffer.alloc(length);
  for (let at = 0; at < length; ) {
    const n = fs.readSync(fd, b, at, length - at, offset + at);
    if (!n) throw new Error('The file is cut short');
    at += n;
  }
  return b;
}

/** The entries listed at the end of the archive. */
export function zipEntries(fd: number): ZipEntry[] {
  const { size } = fs.fstatSync(fd);
  const tail = readAt(fd, Math.max(0, size - 65557), Math.min(size, 65557));
  let end = tail.length - 22;
  while (end >= 0 && tail.readUInt32LE(end) !== END) end--;
  if (end < 0) throw new Error('Not a project file');
  const count = tail.readUInt16LE(end + 10);
  const dir = readAt(fd, tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12));
  const list: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > dir.length || dir.readUInt32LE(at) !== CENTRAL) throw new Error('The file is damaged');
    const nameLength = dir.readUInt16LE(at + 28);
    list.push({
      name: dir.toString('utf8', at + 46, at + 46 + nameLength),
      method: dir.readUInt16LE(at + 10),
      crc: dir.readUInt32LE(at + 16),
      packed: dir.readUInt32LE(at + 20),
      size: dir.readUInt32LE(at + 24),
      offset: dir.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + dir.readUInt16LE(at + 30) + dir.readUInt16LE(at + 32);
  }
  return list;
}

function dataStart(fd: number, e: ZipEntry): number {
  const head = readAt(fd, e.offset, 30);
  if (head.readUInt32LE(0) !== LOCAL) throw new Error('The file is damaged');
  return e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
}

const damaged = (e: ZipEntry): Error => new Error(`The file is damaged (${e.name})`);

export function readEntry(fd: number, e: ZipEntry): Buffer {
  if (e.method !== 0 && e.method !== 8) throw damaged(e);
  const packed = readAt(fd, dataStart(fd, e), e.packed);
  const data = e.method === 8 ? zlib.inflateRawSync(packed, { maxOutputLength: e.size || 1 }) : packed;
  if (data.length !== e.size || zlib.crc32(data) !== e.crc) throw damaged(e);
  return data;
}

/** An entry written out as a file of its own, without holding a stored one in memory. */
export async function extractEntry(fd: number, e: ZipEntry, target: string): Promise<void> {
  const part = `${target}.part`;
  if (e.method !== 0) await fs.promises.writeFile(part, readEntry(fd, e));
  else {
    const out = await fs.promises.open(part, 'w');
    let crc = 0;
    try {
      const start = dataStart(fd, e);
      for (let at = 0; at < e.size; at += CHUNK) {
        const chunk = readAt(fd, start + at, Math.min(CHUNK, e.size - at));
        crc = zlib.crc32(chunk, crc);
        await out.write(chunk);
      }
    } finally {
      await out.close();
    }
    if (crc !== e.crc) {
      await fs.promises.rm(part, { force: true });
      throw damaged(e);
    }
  }
  await fs.promises.rename(part, target);
}
