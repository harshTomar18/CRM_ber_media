import React, { useEffect, useRef } from 'react';

/**
 * Ambient animated liquid glass mesh backdrop with organic morphing orbs
 * and a subtle cursor-tracking specular refraction glow.
 */
export function LiquidBackdrop() {
  const glowRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    let rafId = null;
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let currX = targetX;
    let currY = targetY;

    const animate = () => {
      currX += (targetX - currX) * 0.08;
      currY += (targetY - currY) * 0.08;
      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${currX - 260}px, ${currY - 260}px, 0)`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    const onPointerMove = (e) => {
      targetX = e.clientX;
      targetY = e.clientY;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="liquid-backdrop" aria-hidden="true">
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div className="liquid-orb liquid-orb-3" />
      <div className="liquid-orb liquid-orb-4" />
      <div ref={glowRef} className="liquid-cursor-glow" />
      <div className="liquid-noise" />
    </div>
  );
}
