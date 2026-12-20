// One shared player (iOS allows playback only from a user gesture and one element is
// enough), plus a small recorder for "listen – repeat – compare".
import { audioUrl } from './content';
import { get } from './store';

const el = new Audio();
el.preload = 'auto';
let current = '';
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
el.addEventListener('ended', () => { current = ''; notify(); });
el.addEventListener('pause', () => { if (el.ended || el.currentTime === 0) { current = ''; notify(); } });
el.addEventListener('error', () => { current = ''; failed = true; notify(); });
let failed = false;

export const playing = () => current;
export const lastFailed = () => failed;
export function onAudio(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

export function play(file: string, opts: { rate?: number; onEnd?: () => void } = {}): Promise<void> {
  failed = false;
  const url = file.startsWith('blob:') ? file : audioUrl(file);
  el.pause();
  el.src = url;
  el.playbackRate = opts.rate ?? get().settings.rate;
  // keep the pitch natural when slowed down
  (el as any).preservesPitch = true; (el as any).webkitPreservesPitch = true;
  current = file;
  notify();
  if (opts.onEnd) {
    const done = () => { el.removeEventListener('ended', done); opts.onEnd!(); };
    el.addEventListener('ended', done);
  }
  return el.play().catch(() => { current = ''; failed = true; notify(); });
}
export function toggle(file: string) {
  if (current === file && !el.paused) { el.pause(); current = ''; notify(); } else play(file);
}
export function stop() { el.pause(); current = ''; notify(); }

// ---- recording -------------------------------------------------------------------------
let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

export async function startRecording(): Promise<void> {
  stop();
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.start();
}
export function stopRecording(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!recorder) return reject(new Error('not recording'));
    const r = recorder;
    r.onstop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null; recorder = null;
      resolve(URL.createObjectURL(new Blob(chunks, { type: r.mimeType || 'audio/mp4' })));
    };
    r.stop();
  });
}
export function cancelRecording() {
  try { recorder?.stop(); } catch { /* already stopped */ }
  stream?.getTracks().forEach((t) => t.stop());
  stream = null; recorder = null;
}
