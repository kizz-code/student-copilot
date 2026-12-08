'use client';

import { useEffect } from 'react';

/**
 * Scroll motion for the landing page. Content is visible without JS; this only
 * runs once mounted, and does nothing when the visitor prefers reduced motion.
 *
 * - [data-line-section]: sets --p (0..1) as the section scrolls past, which fills
 *   its line, and marks it data-arrived once the line reaches the station.
 * - [data-reveal]: marked data-shown the first time it enters the viewport.
 * - [data-hero-map]: drifts slightly slower than the page while the hero is visible.
 */
export function LandingMotion() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    root.classList.add('motion-ready');

    const sections = [...document.querySelectorAll<HTMLElement>('[data-line-section]')];
    const reveals = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
    const map = document.querySelector<HTMLElement>('[data-hero-map]');

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.shown = '';
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.15 },
    );
    reveals.forEach((el) => io.observe(el));

    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      for (const s of sections) {
        const r = s.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * 0.62 - r.top) / Math.max(1, r.height)));
        s.style.setProperty('--p', p.toFixed(4));
        if (r.top < vh * 0.7) s.dataset.arrived = '';
      }
      if (map) {
        const y = window.scrollY;
        if (y < vh * 1.2) map.style.transform = `translate3d(0, ${(y * 0.12).toFixed(1)}px, 0)`;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
      io.disconnect();
      root.classList.remove('motion-ready');
    };
  }, []);
  return null;
}
