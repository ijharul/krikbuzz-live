// Lightweight Web Audio API cricket sound cues (zero external MP3 files).
// Off by default until the fan enables sound in the header or profile menu.

const SOUND_PREF_KEY = 'krikbuzz_sound';
let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function getSoundPref() {
  try {
    return localStorage.getItem(SOUND_PREF_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSoundPref(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'on' : 'off');
  } catch {
    // Ignore storage quota errors
  }
}

function playTone(ctx, { freq, endFreq = freq, duration = 0.14, type = 'sine', gain = 0.08, delay = 0 }) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }

  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.linearRampToValueAtTime(gain, now + 0.012);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playCricketSound(event) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (event) {
      case 'four':
        // Crisp bat knock + upbeat chord
        playTone(ctx, { freq: 340, endFreq: 180, duration: 0.07, type: 'triangle', gain: 0.1 });
        playTone(ctx, { freq: 523.25, duration: 0.16, type: 'sine', gain: 0.07, delay: 0.06 });
        playTone(ctx, { freq: 659.25, duration: 0.2, type: 'sine', gain: 0.06, delay: 0.12 });
        break;
      case 'six':
        // Rising crowd chime
        playTone(ctx, { freq: 380, endFreq: 190, duration: 0.08, type: 'triangle', gain: 0.11 });
        playTone(ctx, { freq: 523.25, duration: 0.16, type: 'sine', gain: 0.07, delay: 0.06 });
        playTone(ctx, { freq: 659.25, duration: 0.16, type: 'sine', gain: 0.07, delay: 0.13 });
        playTone(ctx, { freq: 783.99, duration: 0.28, type: 'sine', gain: 0.08, delay: 0.2 });
        break;
      case 'wicket':
        // Dramatic descending stumps rattle
        playTone(ctx, { freq: 290, endFreq: 95, duration: 0.14, type: 'sawtooth', gain: 0.07 });
        playTone(ctx, { freq: 440, endFreq: 160, duration: 0.12, type: 'triangle', gain: 0.08, delay: 0.05 });
        playTone(ctx, { freq: 210, endFreq: 80, duration: 0.26, type: 'sine', gain: 0.08, delay: 0.14 });
        break;
      case 'score':
        // Soft chime when an over prediction earns points
        playTone(ctx, { freq: 587.33, duration: 0.12, type: 'sine', gain: 0.06 });
        playTone(ctx, { freq: 880, duration: 0.22, type: 'sine', gain: 0.05, delay: 0.08 });
        break;
      case 'win':
        // Short celebratory arpeggio on match completion
        playTone(ctx, { freq: 523.25, duration: 0.16, type: 'sine', gain: 0.07 });
        playTone(ctx, { freq: 659.25, duration: 0.16, type: 'sine', gain: 0.07, delay: 0.1 });
        playTone(ctx, { freq: 783.99, duration: 0.16, type: 'sine', gain: 0.07, delay: 0.2 });
        playTone(ctx, { freq: 1046.5, duration: 0.34, type: 'sine', gain: 0.08, delay: 0.3 });
        break;
      default:
        break;
    }
  } catch {
    // Ignore autoplay or Web Audio errors silently
  }
}
