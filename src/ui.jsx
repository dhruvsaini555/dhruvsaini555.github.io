import React, { useEffect, useRef, useState } from 'react';
import { engine } from './engine';
import { sfx } from './audio';

export const asset = (p) => `${import.meta.env.BASE_URL}assets/${p}`;
export const eventImg = (id) => asset(`events/${id}.png`);
export const statusImg = (id) => asset(`status/${id}.png`);
export const uiImg = (n) => asset(`ui/${n}.png`);
export const logoImg = (id) => asset(`logos/${id}.png`);

export function Block({ children, className = '', style, dark = false, selected = false, ...rest }) {
  return (
    <div
      className={`block ${dark ? 'block--dark' : ''} ${selected ? 'block--selected' : ''} ${className}`}
      style={style}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Heading({ children, dark = false, className = '', style }) {
  return (
    <div className={`screen-heading ${className}`} style={style}>
      <Block dark={dark} className="heading-block">
        {children}
      </Block>
    </div>
  );
}

export function ProgressBanner({ text }) {
  if (!text) return null;
  return (
    <div className="progress-banner">
      <Block className="progress-block">{text}</Block>
    </div>
  );
}

export function SecretTag({ name }) {
  return (
    <div className="side-tags">
      {name && (
        <Block className="name-tag" key={name}>
          {name}
        </Block>
      )}
      <Block className="seal-tag">
        <img src={statusImg('Undercover')} alt="" />
        <span>For your eyes only</span>
      </Block>
    </div>
  );
}

export function ShareTag({ name }) {
  return (
    <div className="side-tags">
      {name && (
        <Block className="name-tag" key={name}>
          {name}
        </Block>
      )}
      <Block className="seal-tag seal-tag--share">
        <img src={uiImg('infoSwap')} alt="" />
        <span>Only show the chosen player</span>
      </Block>
    </div>
  );
}

export function PlayerTag({ name }) {
  if (!name) return null;
  return (
    <div className="side-tags side-tags--nameonly">
      <Block className="name-tag" key={name}>
        {name}
      </Block>
    </div>
  );
}

// Bottom fingerprint hold button. Hold 1.6 s to continue.
export function HoldFinger({ enabled, onComplete }) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const progressRef = useRef(0);
  const rafRef = useRef(null);
  const lastRef = useRef(0);
  const firedRef = useRef(false);
  const enabledRef = useRef(enabled);
  const completeRef = useRef(onComplete);
  enabledRef.current = enabled;
  completeRef.current = onComplete;

  useEffect(() => {
    if (!enabled) {
      holdingRef.current = false;
      firedRef.current = false;
      progressRef.current = 0;
      setProgress(0);
      setHolding(false);
    }
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const loop = (now) => {
    const dt = Math.min(80, now - (lastRef.current || now));
    lastRef.current = now;
    if (holdingRef.current && enabledRef.current) {
      progressRef.current += dt / 1600;
    } else {
      progressRef.current -= (dt / 1600) * 0.9;
    }
    progressRef.current = Math.max(0, Math.min(1, progressRef.current));
    setProgress(progressRef.current);
    if (holdingRef.current && enabledRef.current && progressRef.current >= 1 && !firedRef.current) {
      firedRef.current = true;
      holdingRef.current = false;
      setHolding(false);
      progressRef.current = 0;
      setProgress(0);
      sfx('stampUp', 0.35);
      completeRef.current && completeRef.current();
    }
    if (holdingRef.current || progressRef.current > 0.001) {
      rafRef.current = requestAnimationFrame(loop);
    } else {
      rafRef.current = null;
      lastRef.current = 0;
    }
  };

  const start = (e) => {
    if (!enabledRef.current) return;
    e.preventDefault();
    try {
      if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    holdingRef.current = true;
    firedRef.current = false;
    setHolding(true);
    sfx('stamp', 0.3);
    if (!rafRef.current) {
      lastRef.current = performance.now();
      rafRef.current = requestAnimationFrame(loop);
    }
  };
  const stop = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    holdingRef.current = false;
    setHolding(false);
  };

  return (
    <div className={`finger-dock ${enabled ? 'is-on' : ''} ${holding ? 'is-holding' : ''}`}>
      <div
        className="finger-card"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onContextMenu={(e) => e.preventDefault()}
        role="button"
        aria-label="Hold to continue"
      >
        <div className="finger-frame" />
        <div className="finger-print">
          <img className="fp-base" src={uiImg('fingerprint')} alt="" draggable="false" />
          <div className="fp-fill" style={{ clipPath: `inset(${100 - progress * 100}% 0 0 0)` }}>
            <img src={uiImg('fingerprint')} alt="" draggable="false" />
          </div>
        </div>
        <div className="finger-bar">
          <i style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

export function ScreenTimer() {
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), 150);
    return () => clearInterval(id);
  }, []);
  const info = engine.getScreenTimerInfo();
  if (!info) return null;
  if (info.remaining >= 21) return null;
  return (
    <div className="screen-timer">
      <Block>{String(Math.max(0, Math.floor(info.remaining))).padStart(2, '0')}</Block>
    </div>
  );
}

export function useNow(interval = 200) {
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), interval);
    return () => clearInterval(id);
  }, [interval]);
  return Date.now();
}

export function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
