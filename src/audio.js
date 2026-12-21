const FILES = {
  tap: 'Tap.wav',
  whoosh: 'WhooshMed.ogg',
  whooshBig: 'WhooshLarge.ogg',
  whooshSmall: 'WhooshSmall.ogg',
  tick: 'WhooshTiny.ogg',
  stamp: 'StampClickyDown.ogg',
  stampUp: 'StampClickyUp.ogg',
  ding: 'Ding2.ogg',
  page: 'page-flip-4.wav',
  slide: 'Slide1.ogg',
  gavel: 'GavelQuiet.wav',
  can: 'Can.ogg',
  typewriter: 'Typewriter.ogg',
};

const cache = {};
let muted = false;

export function setMuted(v) {
  muted = v;
}
export function isMuted() {
  return muted;
}

export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!window.__taAudioCtx) window.__taAudioCtx = new AC();
    if (window.__taAudioCtx.state === 'suspended') window.__taAudioCtx.resume();
  } catch {
    /* ignore */
  }
}

export function sfx(name, volume = 0.25) {
  if (muted) return;
  try {
    const file = FILES[name];
    if (!file) return;
    let base = cache[name];
    if (!base) {
      base = new Audio(`${import.meta.env.BASE_URL}audio/${file}`);
      base.preload = 'auto';
      cache[name] = base;
    }
    const node = base.cloneNode(true);
    node.volume = Math.max(0, Math.min(1, volume));
    const p = node.play();
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* ignore */
  }
}
