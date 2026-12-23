"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ambientAnimated, subscribeAmbient } from "@/components/app/MotionBackground";

const LINK_DISTANCE = 175;
const FRAME_MS = 48;

/** Teinte secondaire du fond : elle change avec la rubrique, comme dans la V5.2. */
function mood(pathname: string): string {
  if (pathname.startsWith("/profil/boutique")) return "#58ebd7";
  if (pathname.startsWith("/profil") || pathname.startsWith("/potes")) return "#b980ff";
  if (pathname.startsWith("/cartes") || pathname.startsWith("/missions")) return "#ff9f3c";
  if (pathname.startsWith("/apparence")) return "#9eaaff";
  return "#f18187";
}

/** Fond de la V5.2 : halo coloré et constellations. Figé si les animations sont coupées ou l'onglet masqué. */
export function SkyBackground() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const animated = useSyncExternalStore(subscribeAmbient, ambientAnimated, () => false);
  const pathname = usePathname();

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let frame = 0;
    let last = 0;
    let width = 0;
    let stars: { x: number; y: number; phase: number }[] = [];

    const paint = (time: number) => {
      if (animated) frame = requestAnimationFrame(paint);
      if (time && time - last < FRAME_MS) return;
      last = time;
      context.clearRect(0, 0, element.width, element.height);
      const points = stars.map(({ x, y, phase }) => ({ x: x + 20 * Math.sin(time / 5200 + phase), y: y + 22 * Math.cos(time / 6200 + phase), phase }));
      points.forEach((point, index) => {
        for (const other of points.slice(0, index)) {
          const distance = Math.hypot(other.x - point.x, other.y - point.y);
          if (distance >= LINK_DISTANCE) continue;
          context.strokeStyle = `rgba(177,145,255,${0.34 * (1 - distance / LINK_DISTANCE)})`;
          context.beginPath();
          context.moveTo(point.x, point.y);
          context.lineTo(other.x, other.y);
          context.stroke();
        }
        context.fillStyle = `rgba(222,212,255,${0.52 + 0.3 * Math.sin(point.phase + time / 1200)})`;
        context.beginPath();
        context.arc(point.x, point.y, 1 + (point.phase % 1.3), 0, 7);
        context.fill();
      });
    };
    const resize = () => {
      // Sur téléphone, la barre d'adresse change la hauteur au défilement : le ciel ne se redessine que si la largeur change.
      if (width === window.innerWidth) return;
      width = window.innerWidth;
      cancelAnimationFrame(frame);
      element.width = width;
      element.height = window.innerHeight;
      stars = Array.from({ length: width < 700 ? 29 : 82 }, () => ({ x: Math.random() * width, y: Math.random() * element.height, phase: Math.random() * 9 }));
      paint(0);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); };
  }, [animated]);

  return (
    <div className="gn-ambient" aria-hidden="true">
      <div className="gn-air" style={{ "--gn-mood": mood(pathname) } as React.CSSProperties} />
      <canvas ref={canvas} className="gn-sky" />
    </div>
  );
}
