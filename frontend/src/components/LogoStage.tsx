"use client";

import { useEffect, useRef, useState } from "react";

/*
  The story page's background: the LOCKSTEP mark as a dark red silhouette on black, a red line running
  around its edges (brighter where it passes), and a faint grid with red runners. The mark is a
  character: each section with `data-pose` gives it a move, played by that section's scroll progress.
    wave      raises its first leg and waves
    flip      jumps and turns a full somersault
    stretch   its legs shoot out, it dashes off screen and comes back
    mountain  climbs a red mountain and skis down the other side
    walk      walks across, legs in turn
    bounce    hops
    hide      steps out of the way (sections that have their own visuals)
  Everything is set on refs inside one rAF loop; React renders only on resize.
*/

type Pose = "idle" | "wave" | "flip" | "stretch" | "mountain" | "walk" | "bounce" | "hide";

const CX = 965;
const CY = 950;
const FOOT = 1508;
const LEGS = [
  { x: 713, top: 1042, bottom: 1350 },
  { x: 871, top: 1132, bottom: 1508 },
  { x: 1037, top: 1132, bottom: 1402 },
  { x: 1203, top: 1035, bottom: 1290 },
];
const EYES = [
  { x: 815, y: 857 },
  { x: 1116, y: 857 },
];
const BODY = [
  "M965 364 L1254 534 L965 712 L676 534 Z",
  "M622 628 L932 808 L932 1030 L622 852 Z",
  "M1309 628 L999 808 L999 1030 L1309 852 Z",
];
const legPath = (l: (typeof LEGS)[number]) =>
  `M${l.x - 41} ${l.top} H${l.x + 41} V${l.bottom} a41 41 0 0 1 -82 0 Z`;

// Mountain as fractions of the viewport: a jagged climb to the peak, then a long run down.
const RIDGE: [number, number][] = [
  [-0.02, 0.97], [0.07, 0.86], [0.11, 0.9], [0.19, 0.75], [0.24, 0.8], [0.32, 0.6], [0.37, 0.66],
  [0.45, 0.47], [0.49, 0.53], [0.6, 0.3],
  [0.66, 0.42], [0.7, 0.39], [0.79, 0.62], [0.84, 0.59], [0.93, 0.8], [1.02, 0.86],
];
const PEAK = 9;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Point and slope at distance fraction `f` along a polyline. */
function along(pts: [number, number][], f: number) {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    seg.push(d);
    total += d;
  }
  let want = clamp(f) * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i]! || i === seg.length - 1) {
      const t = seg[i]! ? want / seg[i]! : 0;
      const [x0, y0] = pts[i]!;
      const [x1, y1] = pts[i + 1]!;
      return { x: lerp(x0, x1, t), y: lerp(y0, y1, t), angle: Math.atan2(y1 - y0, x1 - x0) };
    }
    want -= seg[i]!;
  }
  return { x: pts[0]![0], y: pts[0]![1], angle: 0 };
}

export function LogoStage() {
  const [size, setSize] = useState({ w: 1440, h: 900 });
  const rig = useRef<SVGGElement>(null);
  const legs = useRef<(SVGGElement | null)[]>([]);
  const eyes = useRef<(SVGEllipseElement | null)[]>([]);
  const mountain = useRef<SVGGElement>(null);

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const { w, h } = size;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = w < 768;
    const ridge = RIDGE.map(([x, y]) => [x * w, y * h] as [number, number]);
    const up = ridge.slice(0, PEAK + 1);
    const down = ridge.slice(PEAK);
    let pointer = { x: w / 2, y: h / 2 };
    const onMove = (e: PointerEvent) => (pointer = { x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", onMove, { passive: true });

    let frame = 0;
    const draw = (now: number) => {
      const time = now / 1000;
      // Which section is in the middle of the screen, and how far through it are we?
      const mid = h * 0.5;
      let pose: Pose = "idle";
      let t = 0;
      for (const el of document.querySelectorAll<HTMLElement>("[data-pose]")) {
        const r = el.getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) {
          pose = el.dataset.pose as Pose;
          t = clamp((mid - r.top) / r.height);
          break;
        }
      }
      const env = smooth(0, 0.14, t) * (1 - smooth(0.86, 1, t));

      // Resting place: right side on desktop, centred and quieter on phones.
      const s0 = (mobile ? 0.5 : 0.66) * h / 1230;
      let x = mobile ? w * 0.5 : w * 0.76;
      let y = h * 0.56 + Math.sin(time * 1.6) * 8;
      let s = s0;
      let rot = 0;
      let sy = 1;
      let opacity = mobile ? 0.35 : 1;
      const legRot = [0, 0, 0, 0];
      const legLen = [1, 1, 1, 1];
      let mountainOn = 0;

      if (pose === "hide") {
        opacity *= 1 - env;
      } else if (pose === "wave") {
        legRot[0] = env * (128 + Math.sin(time * 9) * 22);
        rot = env * -6;
      } else if (pose === "flip") {
        const p = ease(clamp((t - 0.15) / 0.7));
        rot = p * 360;
        y -= Math.sin(Math.PI * p) * h * 0.22;
        sy = 1 - 0.18 * Math.max(0, Math.sin(Math.PI * clamp((t - 0.82) / 0.12)));
        LEGS.forEach((_, i) => (legRot[i] = Math.sin(Math.PI * p) * (i < 2 ? -24 : 24)));
      } else if (pose === "stretch") {
        const grow = smooth(0.08, 0.38, t) * (1 - smooth(0.72, 0.92, t));
        LEGS.forEach((_, i) => (legLen[i] = 1 + grow * (1.6 + i * 0.25)));
        y -= grow * 220 * s;
        const go = smooth(0.4, 0.62, t);
        const back = smooth(0.66, 0.9, t);
        x = back > 0 ? lerp(w + 700 * s, x, back) : lerp(x, -700 * s, go);
        rot = back > 0 ? 10 * (1 - back) : -14 * go;
      } else if (pose === "mountain") {
        mountainOn = env;
        const sm = s0 * 0.42;
        const climb = clamp((t - 0.12) / 0.48);
        const ski = clamp((t - 0.6) / 0.3);
        const at = t < 0.6 ? along(up, climb) : along(down, ski);
        const stepBob = t < 0.6 ? Math.abs(Math.sin(climb * 40)) * 10 : 0;
        const tx = at.x;
        const ty = at.y - (FOOT - CY) * sm - stepBob;
        x = lerp(x, tx, env);
        y = lerp(y, ty, env);
        s = lerp(s0, sm, env);
        rot = t < 0.6 ? env * Math.sin(climb * 40) * 4 : env * (at.angle * 180) / Math.PI;
        if (t < 0.6) LEGS.forEach((_, i) => (legRot[i] = env * Math.sin(climb * 40 + i * 1.6) * 16));
        else LEGS.forEach((_, i) => (legRot[i] = env * -10 * (i % 2 ? 1 : 0.6)));
      } else if (pose === "walk") {
        x = lerp(x, lerp(w * 0.86, w * 0.14, t), env);
        LEGS.forEach((_, i) => (legRot[i] = env * Math.sin(time * 7 + i * Math.PI * 0.5) * 18));
        y -= env * Math.abs(Math.sin(time * 7)) * 10;
        rot = env * 4;
      } else if (pose === "bounce") {
        const hop = Math.abs(Math.sin(t * Math.PI * 5));
        y -= env * hop * h * 0.1;
        sy = 1 - env * (1 - hop) * 0.12;
      }

      if (rig.current) {
        rig.current.setAttribute(
          "transform",
          `translate(${x} ${y}) rotate(${rot}) scale(${s} ${s * sy}) translate(${-CX} ${-CY})`,
        );
        rig.current.style.opacity = String(opacity);
        rig.current.style.setProperty("--fa", String(0.13 + mountainOn * 0.4));
      }
      legs.current.forEach((g, i) => {
        const l = LEGS[i % 4]!;
        g?.setAttribute("transform", `translate(${l.x} ${l.top}) rotate(${legRot[i % 4]!}) scale(1 ${legLen[i % 4]!}) translate(${-l.x} ${-l.top})`);
      });
      // Eyes blink every few seconds and follow the pointer a little.
      const blink = time % 4.6 < 0.13 ? 0.08 : 1;
      const dx = clamp((pointer.x - x) / w, -0.5, 0.5) * 22;
      const dy = clamp((pointer.y - y) / h, -0.5, 0.5) * 26;
      eyes.current.forEach((e, i) => {
        e?.setAttribute("transform", `translate(${EYES[i]!.x + dx} ${EYES[i]!.y + dy}) scale(1 ${blink})`);
      });
      if (mountain.current) {
        mountain.current.style.opacity = String(mountainOn * (mobile ? 0.35 : 1));
        mountain.current.style.setProperty("--draw", String(1 - mountainOn));
      }
      if (!reduced) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const onVis = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !reduced) frame = requestAnimationFrame(draw);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [size]);

  const { w, h } = size;
  const ridge = RIDGE.map(([x, y]) => `${x * w},${y * h}`).join(" ");
  const [px, py] = [RIDGE[PEAK]![0] * w, RIDGE[PEAK]![1] * h];
  const snow = [
    [px, py],
    [lerp(RIDGE[PEAK - 1]![0], RIDGE[PEAK]![0], 0.55) * w, lerp(RIDGE[PEAK - 1]![1], RIDGE[PEAK]![1], 0.55) * h],
    [px - w * 0.018, py + h * 0.07],
    [px - w * 0.004, py + h * 0.05],
    [px + w * 0.012, py + h * 0.075],
    [lerp(RIDGE[PEAK + 1]![0], RIDGE[PEAK]![0], 0.45) * w, lerp(RIDGE[PEAK + 1]![1], RIDGE[PEAK]![1], 0.45) * h],
  ]
    .map((p) => p.join(","))
    .join(" ");

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-paper">
      <div className="stage-grid absolute inset-0">
        <span className="grid-run grid-run-h" style={{ top: "240px", animationDelay: "-1s" }} />
        <span className="grid-run grid-run-h" style={{ top: "600px", animationDelay: "-5s", animationDuration: "11s" }} />
        <span className="grid-run grid-run-v" style={{ left: "360px", animationDelay: "-3s" }} />
        <span className="grid-run grid-run-v" style={{ left: "1080px", animationDelay: "-7s", animationDuration: "13s" }} />
      </div>
      <svg className="absolute inset-0 size-full" viewBox={`0 0 ${w} ${h}`}>
        <g ref={mountain} style={{ opacity: 0 }}>
          <polygon points={`${ridge} ${w * 1.02},${h} ${-w * 0.02},${h}`} fill="#2a0606" fillOpacity="0.6" />
          <polyline className="ridge-draw" points={ridge} pathLength={1} fill="none" stroke="var(--color-brand)" strokeWidth="5" strokeLinejoin="round" />
          <polygon points={snow} fill="#f4f4f2" />
          <circle cx={px} cy={py} r="9" fill="#030303" stroke="#f4f4f2" strokeWidth="4" />
        </g>
        <g ref={rig} style={{ opacity: 0 }}>
          <g className="logo-body">
            {BODY.map((d) => (
              <path key={d} d={d} />
            ))}
            {LEGS.map((l, i) => (
              <g key={l.x} ref={(el) => void (legs.current[i] = el)}>
                <path d={legPath(l)} />
              </g>
            ))}
          </g>
          {EYES.map((e, i) => (
            <ellipse key={e.x} ref={(el) => void (eyes.current[i] = el)} rx="30" ry="45" fill="#030303" />
          ))}
          {/* the running red line: a faint trail, a brighter trail and the head */}
          {["comet-trail", "comet-mid", "comet-head"].map((c) => (
            <g key={c} className={c}>
              {BODY.map((d) => (
                <path key={d} d={d} pathLength={1} />
              ))}
              {LEGS.map((l, i) => (
                <g key={l.x} ref={(el) => void (legs.current[4 + i + (c === "comet-trail" ? 0 : c === "comet-mid" ? 4 : 8)] = el)}>
                  <path d={legPath(l)} pathLength={1} />
                </g>
              ))}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
