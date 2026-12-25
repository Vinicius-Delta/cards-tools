/**
 * What a video file holds, and a copy the page can play when it cannot play the file as it is. Plain
 * Node: the app and the MCP server both take videos in through here.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { VIDEO_RE } from '../src/project/media';

function ffmpeg(args: string[]): Promise<{ code: number; log: string }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath || !fs.existsSync(ffmpegPath)) return reject(new Error('The video program (ffmpeg) is missing. Run "npm rebuild ffmpeg-static" in the folder of the app.'));
    const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    proc.stderr.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-20000)));
    proc.on('error', reject);
    proc.on('close', (code) => resolve({ code: code ?? -1, log }));
  });
}

export interface Probe {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  /** The page can play it as it is. */
  playable: boolean;
  /** The file says how its colors are coded. */
  tagged: boolean;
}

/** What ffmpeg says about a file (`ffmpeg -i` with no output prints it and stops). */
export async function probe(file: string): Promise<Probe> {
  const { log } = await ffmpeg(['-hide_banner', '-i', file]);
  const video = /Stream #\S+.*?Video: (\w+)(.*)/.exec(log);
  const size = video && /,\s(\d{2,5})x(\d{2,5})/.exec(video[2]);
  if (!video || !size) throw new Error('No video in this file');
  const at = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const audio = /Stream #\S+.*?Audio: (\w+)/.exec(log);
  // phones store upright video sideways, with a note to turn it
  const turned = /rotation of -?90|rotate\s*:\s*-?(90|270)/.test(log);
  const [width, height] = [Number(size[1]), Number(size[2])];
  const playable =
    ['h264', 'vp8', 'vp9', 'av1'].includes(video[1]) &&
    /yuvj?420p[^0-9]/.test(video[2]) &&
    (!audio || ['aac', 'mp3', 'opus', 'vorbis', 'flac'].includes(audio[1]));
  return {
    width: turned ? height : width,
    height: turned ? width : height,
    duration: at ? Number(at[1]) * 3600 + Number(at[2]) * 60 + Number(at[3]) : 0,
    hasAudio: !!audio,
    playable,
    tagged: /\((?:[^()]*, )?(?:bt709|bt601|smpte170m|bt470bg|bt2020)/.test(video[2]),
  };
}

/** The same file always gets the same name. */
function nameFor(source: string, ext: string): string {
  const stat = fs.statSync(source);
  const head = Buffer.alloc(Math.min(stat.size, 1 << 20));
  const fd = fs.openSync(source, 'r');
  fs.readSync(fd, head, 0, head.length, 0);
  fs.closeSync(fd);
  const hash = crypto.createHash('sha1').update(head).update(String(stat.size)).digest('hex').slice(0, 8);
  const base = path.basename(source, path.extname(source)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
  return `assets/${base}-${hash}.${ext}`;
}

/**
 * A video as a project takes it: its asset name, the file to copy in (the source itself, or a copy
 * converted to one the page can play) and what that file holds.
 */
export async function takeVideo(source: string): Promise<{ name: string; file: string; probe: Probe; converted: boolean }> {
  if (!VIDEO_RE.test(source) || !fs.statSync(source).isFile()) throw new Error('That is not a video file');
  const found = await probe(source);
  if (found.playable) return { name: nameFor(source, path.extname(source).slice(1).toLowerCase()), file: source, probe: found, converted: false };
  const name = nameFor(source, 'mp4');
  const dir = path.join(os.tmpdir(), 'cards-media');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, path.basename(name));
  if (!fs.existsSync(out)) {
    const part = `${out}.part.mp4`;
    const { code, log } = await ffmpeg([
      '-y', '-loglevel', 'error', '-i', source,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', part,
    ]);
    if (code !== 0) {
      fs.rmSync(part, { force: true });
      throw new Error(`Could not convert the video: ${log.trim().split('\n').pop()}`);
    }
    fs.renameSync(part, out);
  }
  return { name, file: out, probe: await probe(out), converted: true };
}
