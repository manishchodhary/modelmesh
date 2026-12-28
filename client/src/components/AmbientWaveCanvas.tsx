import { useEffect, useRef } from "react";

interface AmbientWaveCanvasProps {

  energyPulse: number;

  isActive: boolean;
}

export function AmbientWaveCanvas({
  energyPulse,
  isActive,
}: AmbientWaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 });
  const energyRef = useRef(0);
  const activeRef = useRef(isActive);
  const lastPulseRef = useRef(energyPulse);

  useEffect(() => {
    activeRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (energyPulse !== lastPulseRef.current) {
      lastPulseRef.current = energyPulse;
      energyRef.current = 1;
    }
  }, [energyPulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let t = 0;

    interface Particle {
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      alpha: number;
      phase: number;
    }

    const particles: Particle[] = [];

    const seedParticles = () => {
      particles.length = 0;
      const count = Math.min(82, Math.max(36, Math.floor((width * height) / 18000)));
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: Math.random() * 1.45 + 0.4,
          vx: (Math.random() - 0.5) * 0.22,
          vy: (Math.random() - 0.5) * 0.16 - 0.05,
          alpha: Math.random() * 0.36 + 0.08,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedParticles();
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerRef.current.tx = (e.clientX - rect.left) / rect.width;
      pointerRef.current.ty = (e.clientY - rect.top) / rect.height;
    };

    const draw = () => {

      const p = pointerRef.current;
      p.x += (p.tx - p.x) * 0.045;
      p.y += (p.ty - p.y) * 0.045;

      energyRef.current *= 0.965;
      const targetActiveBoost = activeRef.current ? 0.55 : 0;
      const energy = Math.min(1.2, energyRef.current + targetActiveBoost);

      const speed = prefersReduced ? 0 : 0.0085 + energy * 0.011;
      t += speed;

      ctx.clearRect(0, 0, width, height);

      const cx = width * (0.5 + (p.x - 0.5) * 0.08);
      const cy = height * (0.48 + (p.y - 0.5) * 0.08);
      const rad = Math.max(width, height) * (0.42 + energy * 0.08);
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      glow.addColorStop(0, `rgba(245, 242, 235, ${0.075 + energy * 0.065})`);
      glow.addColorStop(0.45, `rgba(245, 242, 235, ${0.025 + energy * 0.025})`);
      glow.addColorStop(1, "rgba(5, 5, 5, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      if (energy > 0.12) {
        const pulseGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad * 0.6);
        pulseGrad.addColorStop(0, `rgba(229, 57, 53, ${(energy - 0.12) * 0.09})`);
        pulseGrad.addColorStop(1, "rgba(229, 57, 53, 0)");
        ctx.fillStyle = pulseGrad;
        ctx.fillRect(0, 0, width, height);
      }

      const ringBaseR = Math.min(width, height) * 0.24;
      for (let i = 0; i < 3; i++) {
        const r = ringBaseR + i * (ringBaseR * 0.36) + Math.sin(t * 1.4 + i) * 6;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy,
          r * 1.45,
          r * 0.72,
          Math.sin(t * 0.35 + i) * 0.08,
          0,
          Math.PI * 2,
        );
        ctx.strokeStyle = `rgba(245, 242, 235, ${0.045 - i * 0.01 + energy * 0.03})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const ribbonCount = 18;
      const centerY = height * 0.5;
      const pointerDistY = (p.y - 0.5) * 48;
      const steps = 68;

      for (let i = 0; i < ribbonCount; i++) {
        const norm = (i / (ribbonCount - 1)) * 2 - 1;
        const spread = Math.min(height * 0.27, 210);
        const alpha =
          (1 - Math.abs(norm) * 0.72) * (0.14 + energy * 0.14);

        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = u * width;

          const env = Math.sin(u * Math.PI);
          const mouseInfluence = Math.exp(
            -Math.pow((u - p.x) * 3.8, 2),
          );

          const w1 = Math.sin(u * 5.2 + t * 1.15 + norm * 1.7) * (24 + energy * 18);
          const w2 = Math.cos(u * 9.1 - t * 0.8 + norm * 0.9) * (10 + energy * 10);
          const y =
            centerY +
            norm * spread * (0.38 + env * 0.62) +
            (w1 + w2) * env +
            pointerDistY * mouseInfluence * env * 0.55;

          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle =
          i === Math.floor(ribbonCount / 2) && energy > 0.25
            ? `rgba(229, 57, 53, ${0.28 * energy})`
            : `rgba(245, 242, 235, ${alpha})`;
        ctx.lineWidth = i === Math.floor(ribbonCount / 2) ? 1.25 : 0.75;
        ctx.stroke();
      }

      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        if (!prefersReduced) {
          pt.x += pt.vx * (1 + energy * 1.8);
          pt.y += pt.vy * (1 + energy * 1.6);
          if (pt.x < -10) pt.x = width + 10;
          if (pt.x > width + 10) pt.x = -10;
          if (pt.y < -10) pt.y = height + 10;
          if (pt.y > height + 10) pt.y = -10;
        }

        const twinkle = 0.65 + 0.35 * Math.sin(t * 2.2 + pt.phase);
        const a = pt.alpha * twinkle * (1 + energy * 0.45);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245, 242, 235, ${Math.min(0.85, a)})`;
        ctx.fill();

        for (let j = i + 1; j < Math.min(particles.length, i + 7); j++) {
          const other = particles[j];
          const dx = pt.x - other.x;
          const dy = pt.y - other.y;
          const d = Math.hypot(dx, dy);
          if (d < 115) {
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = `rgba(245, 242, 235, ${(1 - d / 115) * (0.065 + energy * 0.06)})`;
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    resize();
    rafId = window.requestAnimationFrame(draw);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
    } else {
      window.addEventListener("resize", resize);
    }
    window.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full block"
    />
  );
}
