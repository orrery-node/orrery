// A question said out loud where the browser can't write it down by itself, as on most phones. A model on somebody's computer
// does it: the sound is made small here, leaves in a box like any question, always as long as every other one, and what comes
// back is words. They wait in the field to be read, and leave again, sealed, when somebody presses Ask.
//   The computer that listens hears a voice, and a voice is somebody's own. So nothing is recorded before a press, nobody
// is sent anything before a yes to that one computer, and when it can't listen after all, no other gets it instead.
import { askLarge, type Fetch } from './asklarge.ts';
import { SOUND_OUT } from './newcomers.ts';
import type { Listener } from './passon.ts';

/** As many samples a second as speech needs, one byte for each: what fits the box a photo goes in is 24 seconds. */
export const RATE = 16_000;
export const MOST_SECONDS = 24;
const HEAD = 44;

/** A recording as a WAV file of one channel and eight bits, as loud as it gets: at eight bits a soft voice would be all steps. */
export function wavOf(samples: Float32Array): Uint8Array {
  const n = Math.min(samples.length, RATE * MOST_SECONDS), out = new Uint8Array(HEAD + n), v = new DataView(out.buffer);
  const say = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  say(0, 'RIFF'); v.setUint32(4, 36 + n, true); say(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  say(36, 'data'); v.setUint32(40, n, true);
  const up = Math.min(40, 0.95 / Math.max(loudest(samples), 1e-6));
  // The noise that rounding makes follows the voice unless it is stirred a little.
  for (let i = 0; i < n; i++) out[HEAD + i] = Math.max(0, Math.min(255, Math.round(samples[i]! * up * 127 + 128 + Math.random() - 0.5)));
  return out;
}

const loudest = (s: Float32Array): number => { let top = 0; for (const x of s) if (x > top) top = x; else if (-x > top) top = -x; return top; };

/** Whether somebody spoke at all: three tenths of a second that are well above the quiet between words. A model given a
 * recording of a quiet room makes words up. The last two are the finger on the button, and a recorder that begins with
 * nothing at all says nothing about the room. Nothing at all between words does: some browsers take the room out. */
export function spoke(samples: Float32Array): boolean {
  const step = RATE / 10, loud: number[] = [];
  for (let at = 0; at + step <= samples.length; at += step) { let sum = 0; for (let i = at; i < at + step; i++) sum += samples[i]! ** 2; loud.push(Math.sqrt(sum / step)); }
  const heard = loud.slice(0, -2), room = heard.slice(Math.max(0, heard.findIndex((x) => x > 1e-5))).sort((a, b) => a - b), quiet = room[Math.floor(room.length / 10)] ?? 0;
  return heard.filter((x) => x > 0.004 && x > quiet * 1.8).length >= 3;
}

/** Then the computer had no part in it. */
export const QUIET = 'Nothing was heard, so nothing was sent.';
export const WRITE_DOWN = 'You are a stenographer. Write down word for word what is said in the recording, in the language it is said in. Do not answer it, do not translate it and add nothing. If nobody speaks, write only a dash.';

const base64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 8_192) s += String.fromCharCode(...b.subarray(i, i + 8_192)); return btoa(s); };
export const requestOf = (model: string, wav: string) => ({
  model, stream: true, max_tokens: SOUND_OUT, reasoning_effort: 'none', temperature: 0,
  messages: [{ role: 'user', content: [{ type: 'text', text: WRITE_DOWN }, { type: 'input_audio', input_audio: { data: wav, format: 'wav' } }] }],
});

/** What was said, as one line. Nothing when the model heard nobody. */
export function heardOf(said: string): string {
  const line = said.replace(/\s+/g, ' ').trim(), bare = /^["\u201c\u00ab]([^"\u201c\u201d\u00ab\u00bb]*)["\u201d\u00bb]$/.exec(line)?.[1] ?? line;
  return /[\p{L}\p{N}]/u.test(bare) ? bare.trim() : '';
}

export type Wrote = { /** Empty when it heard no words. */ text: string; /** It ran out of room before it had written all of it down. */ cut: boolean };
/** Has a recording written down by one computer, the one somebody said yes to. `had` has its name in it from the moment it
 * may have the recording, whatever comes of it. */
export async function writeDown(samples: Float32Array, to: Listener, on: (text: string) => void, get: Fetch, stop?: AbortSignal, had: string[] = []): Promise<Wrote> {
  if (!spoke(samples)) throw new Error(QUIET);
  const wav = base64(wavOf(samples));
  const said = await askLarge({ request: (model) => requestOf(model, wav), only: to, sound: true, nobody: `${to.name} can\u2019t listen any more, so nothing was sent.` }, (e) => on(heardOf(e.text)), get, stop, had);
  return { text: heardOf(said.words), cut: said.cut };
}

export type Tape = { /** Somebody is through: gives what was recorded. */ stop(): void; /** Off, and nothing is kept. */ drop(): void };
export type Taped = { why: 'done' | 'long'; samples: Float32Array } | { why: 'refused' | 'no-mic' | 'failed' | /** The microphone went off, and nobody here had said so. */ 'cut' };
type Win = { navigator: { mediaDevices?: { getUserMedia(o: { audio: object }): Promise<MediaStream> } }; MediaRecorder?: typeof MediaRecorder; OfflineAudioContext?: typeof OfflineAudioContext };

/** Whether this browser can record at all. */
export const records = (w: unknown): boolean => { const x = w as Win; return !!x.navigator?.mediaDevices?.getUserMedia && typeof x.MediaRecorder === 'function' && typeof x.OfflineAudioContext === 'function'; };

/** Records until somebody is through, or until it is as long as it can be. The microphone is let go of before anything else
 * is done with what was said. */
export function tape(w: unknown, on: { open(): void; end(t: Taped): void }, most = MOST_SECONDS): Tape {
  const x = w as Win;
  let over = false, rec: MediaRecorder | null = null, mic: MediaStream | null = null, wait: ReturnType<typeof setTimeout> | undefined, why: 'done' | 'long' | null = null;
  const parts: Blob[] = [];
  const off = () => { clearTimeout(wait); for (const t of mic?.getTracks() ?? []) t.stop(); mic = null; };
  const end = (t: Taped) => { if (over) return; over = true; off(); parts.length = 0; on.end(t); };
  const stop = (as: 'done' | 'long' = 'done') => { why = as; if (rec?.state === 'recording') rec.stop(); };
  void (async () => {
    try {
      mic = await x.navigator.mediaDevices!.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      return end({ why: /NotFound|NotReadable|Overconstrained/.test((e as Error).name) ? 'no-mic' : (e as Error).name === 'NotAllowedError' || (e as Error).name === 'SecurityError' ? 'refused' : 'failed' });
    }
    if (over) return off();
    try {
      rec = new x.MediaRecorder!(mic);
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      rec.onerror = () => end({ why: 'failed' });
      rec.onstop = async () => {
        if (over) return;
        // Somebody took the microphone back in the browser's own menu, or pulled it out. That is no yes to sending it.
        const as = why;
        if (!as) return end({ why: 'cut' });
        off();
        try {
          const whole = await new Blob(parts, { type: rec!.mimeType }).arrayBuffer();
          const sound = await new x.OfflineAudioContext!(1, 1, RATE).decodeAudioData(whole);
          end({ why: as, samples: sound.getChannelData(0).slice(0, RATE * MOST_SECONDS) });
        } catch { end({ why: 'failed' }); }
      };
      rec.start();
      on.open();
      wait = setTimeout(() => stop('long'), most * 1_000);
    } catch { end({ why: 'failed' }); }
  })();
  return { stop: () => stop(), drop: () => { if (over) return; over = true; off(); parts.length = 0; if (rec?.state === 'recording') rec.stop(); } };
}
