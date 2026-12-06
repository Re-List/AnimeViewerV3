// frontend/src/components/BootLoader.jsx
// Boot splash: the Re:List wordmark is "typed" onto a canvas and a hand-drawn
// garden grows out of each letter (the Type Garden animation), then it withers
// and grows again until the app is ready. Colours come from the active theme.
import { useEffect, useRef, useState } from "react";
import { getCurrentTheme } from "../services/themeService";

const LOGO_TEXT = "Re:List";
const TYPE_INTERVAL = 180;
const HOLD_AFTER_TYPING = 1200;
const WITHER_INTERVAL = 60;
const REST_AFTER_WITHER = 420;
const FADE_MS = 550;

function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean.split("").map((c) => c + c).join("")
      : clean.padEnd(6, "0").slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
}

function rgbToHex([r, g, b]) {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("")}`;
}

function mixColor(a, b, t) {
  const from = hexToRgb(a);
  const to = hexToRgb(b);
  return rgbToHex(from.map((v, i) => v + (to[i] - v) * t));
}

function isHex(value) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value || ""));
}

// Flower = theme accent, stems/leaves = a lighter mix of it, letters = text
// colour, background = theme background, veins = the background (cut-out look).
function resolvePalette() {
  let theme;
  try {
    theme = getCurrentTheme() || {};
  } catch {
    theme = {};
  }

  const isDark = theme.isDark !== false;
  const accent = isHex(theme.accent)
    ? theme.accent
    : isHex(theme.color1)
      ? theme.color1
      : isDark
        ? "#ff0080"
        : "#c02b4e";

  const bg = isHex(theme.bgPrimary) ? theme.bgPrimary : isDark ? "#0a0a12" : "#faf6f8";
  const text = isHex(theme.textPrimary) ? theme.textPrimary : isDark ? "#ffffff" : "#1a1a24";

  return {
    bg,
    text,
    flower: accent,
    stem: mixColor(accent, text, 0.45),
    line: mixColor(accent, text, 0.28),
    vein: bg,
  };
}

export default function BootLoader({ holdMs = 3300, onDone }) {
  const canvasRef = useRef(null);
  const doneRef = useRef(onDone);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const pal = resolvePalette();

    // ---------- state ----------
    let W = 0;
    let H = 0;
    let dpr = 1;
    let S = 0; // target type size
    let Sd = 0; // eased type size used for drawing
    let NOW = 0;
    let lastFrame = 0;
    let raf = 0;
    let letters = [];
    let uid = 1;
    let phase = "type";
    let typed = 0;
    let lastStep = 0;
    const cache = {};

    // ---------- helpers (ported from the Type Garden source) ----------
    const h = (n) => {
      const x = Math.sin(n) * 43758.5453;
      return x - Math.floor(x);
    };
    const spr = (t, k = 7, w = 16) => (t <= 0 ? 0 : 1 - Math.exp(-t * k) * Math.cos(t * w));
    const eo = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

    const rng = (seed) => {
      let s = seed | 0;
      return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    const bez = (a, b, c, d, n) => {
      const P = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        P.push([
          u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
          u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
        ]);
      }
      return P;
    };

    const at = (P, u) => {
      const n = P.length;
      const i = Math.min(n - 2, Math.max(1, Math.round(u * (n - 1))));
      return [P[i], Math.atan2(P[i + 1][1] - P[i - 1][1], P[i + 1][0] - P[i - 1][0])];
    };

    const jit = (id, f, amp) =>
      !amp
        ? [0, 0, 0]
        : [
            (h(id * 1.37 + f * 7.13) * 2 - 1) * amp,
            (h(id * 2.71 + f * 3.11) * 2 - 1) * amp,
            (h(id * 5.3 + f * 1.7) * 2 - 1) * 0.035,
          ];

    const tracePath = (c, p, closed) => {
      const n = p.length;
      if (n < 2) return;
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (closed) {
        const s = mid(p[n - 1], p[0]);
        c.moveTo(s[0], s[1]);
        for (let i = 0; i < n; i++) {
          const q = mid(p[i], p[(i + 1) % n]);
          c.quadraticCurveTo(p[i][0], p[i][1], q[0], q[1]);
        }
        c.closePath();
      } else {
        c.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < n - 1; i++) {
          const q = mid(p[i], p[i + 1]);
          c.quadraticCurveTo(p[i][0], p[i][1], q[0], q[1]);
        }
        c.lineTo(p[n - 1][0], p[n - 1][1]);
      }
    };

    const fontFor = (px) => `900 ${px}px Arial, "Helvetica Neue", Helvetica, sans-serif`;

    const backend = (g) => ({
      fill: (p, col) => {
        g.beginPath();
        tracePath(g, p, true);
        g.fillStyle = col;
        g.fill();
      },
      stroke: (p, col, w) => {
        g.beginPath();
        tracePath(g, p, false);
        g.strokeStyle = col;
        g.lineWidth = w;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.stroke();
      },
      text: (ch, x, y, size, col) => {
        g.font = fontFor(size);
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.fillStyle = col;
        g.fillText(ch, x, y);
      },
    });

    const vine = (base, dir, len, amp, waves, ph, bend, n = 40) => {
      const P = [[base[0], base[1]]];
      const step = len / n;
      let x = base[0];
      let y = base[1];
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        const a = dir + bend * u + amp * Math.sin(u * Math.PI * waves + ph) * Math.min(1, u * 3);
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        P.push([x, y]);
      }
      return P;
    };

    const curl = (P, sign, rad) => {
      const n = P.length;
      const e = P[n - 1];
      const a = Math.atan2(e[1] - P[n - 2][1], e[0] - P[n - 2][0]);
      const c = [e[0] - Math.sin(a) * sign * rad, e[1] + Math.cos(a) * sign * rad];
      const a0 = Math.atan2(e[1] - c[1], e[0] - c[0]);
      for (let i = 1; i <= 14; i++) {
        const u = i / 14;
        const t = a0 + sign * u * Math.PI * 1.6;
        const rr = rad * (1 - 0.5 * u);
        P.push([c[0] + Math.cos(t) * rr, c[1] + Math.sin(t) * rr]);
      }
      return P;
    };

    const weave = (r, startLayer) => {
      const cuts = [];
      const nc = 1 + Math.floor(r() * 3);
      for (let i = 0; i < nc; i++) cuts.push(0.15 + r() * 0.7);
      cuts.sort((a, b) => a - b);

      const segs = [];
      let u0 = 0;
      let layer = startLayer;
      for (const c of cuts) {
        if (c <= u0) continue;
        segs.push({ u0, u1: c, layer });
        if (r() < 0.3) {
          const gap = 0.02 + r() * 0.03;
          u0 = Math.min(0.98, c + gap);
        } else {
          u0 = c;
        }
        layer = 1 - layer;
      }
      segs.push({ u0, u1: 1, layer });
      return segs;
    };

    const layerAt = (segs, u) => {
      for (const s of segs) if (u >= s.u0 && u <= s.u1) return s.layer;
      return segs[segs.length - 1].layer;
    };

    const measure = (ch) => {
      if (cache[ch] != null) return cache[ch];
      ctx.font = fontFor(100);
      let w = ctx.measureText(ch).width / 100;
      if (ch === " ") w *= 1.4;
      cache[ch] = w;
      return w;
    };

    const wordParams = (ws) => {
      const r = rng(ws * 7 + 13);
      const dens = 1;
      return {
        roseP: 0.3 + r() * 0.3,
        leafy: (0.6 + r() * 0.8) * dens,
        dens,
        lean: (r() - 0.5) * 0.6,
        big: 0.85 + r() * 0.45,
        curvy: 0.8 + r() * 0.6,
        bridgeP: Math.min(0.95, (0.45 + r() * 0.35) * dens),
        w: 0.5,
      };
    };

    function grow(r, E, nid, p, o) {
      const tip = o.tip || (r() < p.roseP ? "rose" : r() < 0.45 ? "fan" : r() < 0.6 ? "leaf" : "curl");
      let P =
        o.pts ||
        vine(o.base, o.dir, o.len, (0.35 + r() * 0.45) * p.curvy, 1 + r() * 1.6, r() * 6.28, (r() - 0.5) * 1.2, 40);
      if (tip === "curl") P = curl(P, r() < 0.5 ? -1 : 1, 0.05 + r() * 0.05);

      const segs = weave(r, o.layer0 != null ? o.layer0 : r() < 0.5 ? 0 : 1);
      const dur = Math.max(320, (o.len || 0.8) * 620);
      const thorns = [];
      const nt = Math.floor(r() * 2.5);
      for (let i = 0; i < nt; i++) thorns.push({ u: 0.15 + r() * 0.65, s: r() < 0.5 ? -1 : 1 });
      E.push({ t: "stem", id: nid(), pts: P, segs, d0: o.d0, dur, w: o.depth ? 0.82 : 1, thorns });

      const nl = Math.floor(r() * 2.8 * p.leafy);
      let side = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < nl; i++) {
        const u = 0.25 + r() * 0.6;
        const [q, a] = at(P, u);
        side = -side;
        E.push({
          t: "leaf",
          id: nid(),
          x: q[0],
          y: q[1],
          a: a + side * (0.55 + r() * 0.5),
          L: (0.14 + r() * 0.2) * (o.depth ? 0.8 : 1),
          bend: (r() - 0.5) * 1.2,
          layer: layerAt(segs, u),
          d0: o.d0 + dur * u,
        });
      }

      const [tipPoint, tipAngle] = at(P, 1);
      const tipDelay = o.d0 + dur * 0.8;
      const tipLayer = layerAt(segs, 1);

      if (tip === "rose") {
        const R = (0.13 + r() * 0.15) * p.big * (o.depth ? 0.75 : 1);
        const over = tipPoint[1] > -0.78 && tipPoint[1] < 0.05 && Math.abs(tipPoint[0]) < p.w * 0.5;
        const layer = over ? (r() < 0.22 ? 1 : 0) : r() < 0.6 ? 1 : tipLayer;
        E.push({
          t: "rose",
          id: nid(),
          x: tipPoint[0],
          y: tipPoint[1],
          R,
          rot: (r() - 0.5) * 1.0,
          ph1: r() * 6.28,
          ph2: r() * 6.28,
          turns: 1.8 + r(),
          layer,
          d0: tipDelay,
        });
        if (r() < 0.2) {
          const oo = tipAngle + (r() < 0.5 ? 1 : -1) * 1.3;
          E.push({
            t: "rose",
            id: nid(),
            x: tipPoint[0] + Math.cos(oo) * R * 1.4,
            y: tipPoint[1] + Math.sin(oo) * R * 1.4,
            R: R * (0.6 + r() * 0.3),
            rot: (r() - 0.5) * 1.2,
            ph1: r() * 6.28,
            ph2: r() * 6.28,
            turns: 1.8 + r(),
            layer,
            d0: tipDelay + 120,
          });
        }
      } else if (tip === "fan") {
        const spread = 0.6 + r() * 0.3;
        for (let j = 0; j < 2; j++) {
          E.push({
            t: "leaf",
            id: nid(),
            x: tipPoint[0],
            y: tipPoint[1],
            a: tipAngle + (j - 0.5) * spread,
            L: 0.2 + r() * 0.2,
            bend: (j - 0.5) * 0.8,
            layer: tipLayer,
            d0: tipDelay + j * 60,
          });
        }
      } else if (tip === "leaf") {
        E.push({
          t: "leaf",
          id: nid(),
          x: tipPoint[0],
          y: tipPoint[1],
          a: tipAngle + (r() - 0.5) * 0.3,
          L: 0.16 + r() * 0.16,
          bend: r() - 0.5,
          layer: tipLayer,
          d0: tipDelay,
        });
      }

      if (!o.depth && r() < 0.3) {
        const u = 0.35 + r() * 0.35;
        const [q, a] = at(P, u);
        grow(r, E, nid, p, {
          base: q,
          dir: a + (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.4),
          len: (o.len || 0.8) * (0.35 + r() * 0.2),
          d0: o.d0 + dur * u,
          depth: 1,
          layer0: layerAt(segs, u),
        });
      }

      return P;
    }

    function gen(l) {
      const r = rng((l.ws ^ Math.imul(l.wi + 1, 2654435761)) + Math.floor(Math.random() * 1e6));
      const p = wordParams(l.ws);
      const E = [];
      let k0 = 0;
      const nid = () => l.id * 100 + k0++;
      const w = measure(l.ch);
      const inX = () => (r() - 0.5) * w * 0.7;
      p.w = w;

      const up = 1 + (r() < 0.45 * p.dens ? 1 : 0);
      for (let i = 0; i < up; i++) {
        grow(r, E, nid, p, {
          base: [inX(), -r() * 0.3],
          dir: -Math.PI / 2 + p.lean * 0.5 + (r() - 0.5) * 0.7,
          len: 0.6 + r() * 0.5,
          d0: 40 + i * 130,
          tip: l.wi === 0 && i === 0 ? "rose" : null,
        });
      }

      if (r() < 0.4 * p.dens) {
        grow(r, E, nid, p, {
          base: [inX(), -0.1 - r() * 0.35],
          dir: Math.PI / 2 + (r() - 0.5) * 0.8,
          len: 0.35 + r() * 0.35,
          d0: 160,
        });
      }

      if (l.prev && r() < p.bridgeP) {
        const px = -(measure(l.prev.ch) + w) / 2;
        const a = [inX(), -0.05 - r() * 0.55];
        const b = [px + (r() - 0.5) * 0.25, -0.05 - r() * 0.55];
        const bulge = (r() < 0.55 ? -1 : 1) * (0.4 + r() * 0.4);
        const dx = b[0] - a[0];
        let P = bez(a, [a[0] + dx * 0.15, a[1] + bulge], [b[0] - dx * 0.15, b[1] + bulge * 0.9], b, 40);
        if (r() < 0.45) P = P.slice(0, Math.floor(P.length * (0.7 + r() * 0.2)));
        grow(r, E, nid, p, {
          pts: P,
          len: Math.abs(dx) + Math.abs(bulge),
          d0: 90,
          tip: r() < 0.5 ? "curl" : r() < 0.5 ? "leaf" : "rose",
        });
      }

      if (l.wi === 0) {
        grow(r, E, nid, p, {
          base: [-w * 0.3, -0.15 - r() * 0.4],
          dir: Math.PI + (r() - 0.5) * 1.2,
          len: 0.45 + r() * 0.3,
          d0: 120,
          tip: "curl",
        });
      }

      l.els = E;

      const T = [];
      const tr = rng(l.id * 977 + Math.floor(Math.random() * 1e6));
      grow(tr, T, () => l.id * 100 + 90 + T.length, p, {
        base: [w * 0.25, -0.1 - tr() * 0.45],
        dir: (tr() - 0.5) * 1.4,
        len: 0.45 + tr() * 0.25,
        d0: 0,
        tip: "curl",
        depth: 1,
      });
      l.tend = T.filter((e) => e.t === "stem").slice(0, 1);
    }

    // ---------- drawing ----------
    function strokeRange(B, P, a, b, col, w) {
      const n = P.length - 1;
      const ia = a * n;
      const ib = b * n;
      const lerp = (t) => {
        const i = Math.min(n - 1, Math.max(0, Math.floor(t)));
        const f = t - i;
        return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f];
      };
      const pts = [lerp(ia)];
      for (let i = Math.floor(ia) + 1; i < ib; i++) pts.push(P[i]);
      pts.push(lerp(ib));
      if (pts.length >= 2) B.stroke(pts, col, w);
    }

    function thorn(B, P, u, s, size) {
      const [p, a] = at(P, u);
      const d = a + s * 2.3;
      const L = size * 0.045;
      B.stroke([p, [p[0] + Math.cos(d) * L, p[1] + Math.sin(d) * L]], pal.stem, size * 0.022);
    }

    function leaf(B, bx, by, a, L, bend) {
      if (L < 0.5) return;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa;
      const py = ca;
      const axis = (u) => {
        const b = Math.sin(Math.PI * u) * bend * 0.15 * L;
        return [bx + ca * u * L + px * b, by + sa * u * L + py * b];
      };
      const halfWidth = (u) => L * 0.18 * Math.sin(Math.PI * Math.pow(u, 0.8));
      const N = 12;
      const s1 = [];
      const s2 = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const c = axis(u);
        const w = halfWidth(u);
        s1.push([c[0] + px * w, c[1] + py * w]);
        s2.push([c[0] - px * w, c[1] - py * w]);
      }
      const tip = axis(1);
      const base = axis(0);
      B.fill([base, ...s1.slice(1, N), tip, tip, ...s2.slice(1, N).reverse(), base], pal.stem);
      if (L > 6) {
        const v = [];
        for (let i = 0; i <= 8; i++) v.push(axis(0.08 + (0.72 * i) / 8));
        B.stroke(v, pal.vein, Math.max(0.8, L * 0.03));
      }
    }

    function rose(B, cx, cy, R, rot, e, age) {
      if (R < 0.6) return;
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const T = (x, y) => {
        const dx = x * cr - y * sr;
        const dy = x * sr + y * cr;
        return [cx + dx, cy + dy];
      };

      // petals, back to front: [cx, cy, rx, ry, angle, depth, edge]
      const petals = [
        [0, -0.36, 0.56, 0.54, 0, 0, 0],
        [-0.5, -0.06, 0.6, 0.6, -0.35, 0, 0],
        [0.52, -0.06, 0.6, 0.6, 0.35, 0, 0],
        [-0.42, 0.3, 0.62, 0.48, 0.2, 0.12, 1],
        [0.47, 0.3, 0.62, 0.48, -0.2, 0.12, 1],
        [0.05, 0.42, 0.56, 0.38, 0, 0.14, 0],
      ];

      const anchorY = 0.5;
      const lw = Math.max(0.8, R * 0.045);
      const stagger = 85;

      petals.forEach((q, i) => {
        const s = spr((age - i * stagger) / 1000, 8, 14);
        if (s <= 0.001) return;
        const open = (1 - Math.min(1, s)) * (q[0] < 0 ? 0.5 : -0.5);
        const ang = q[4] + open;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const pt = (th) => {
          const rr = 1 + 0.08 * Math.sin(3 * th + e.ph1 + i) + 0.04 * Math.sin(5 * th + e.ph2);
          const lx = Math.cos(th) * q[2] * rr;
          const ly = Math.sin(th) * q[3] * rr;
          const px = q[0] + lx * ca - ly * sa;
          const py = q[1] + lx * sa + ly * ca;
          return T(px * s * R, (anchorY + (py - anchorY) * s) * R);
        };
        const pts = [];
        for (let k = 0; k < 26; k++) pts.push(pt((k / 26) * Math.PI * 2));
        B.fill(pts, pal.flower);

        if (q[6] && R >= 12 && s > 0.4) {
          const arc = [];
          for (let k = 0; k <= 14; k++) arc.push(pt(Math.PI * (1.18 + (0.64 * k) / 14)));
          strokeRange(B, arc, 0, Math.min(1, (s - 0.4) / 0.5), pal.line, lw * 0.8);
        }
      });

      const fr = eo((age - petals.length * stagger - 80) / 520);
      if (fr > 0 && R > 3) {
        const spiral = [];
        const turns = R < 20 ? Math.min(e.turns, 1.3) : R < 32 ? e.turns * 0.8 : e.turns;
        for (let i = 0; i <= 70; i++) {
          const u = i / 70;
          const th = e.ph1 + u * turns * Math.PI * 2;
          const rr = R * (0.08 + 0.57 * u);
          spiral.push(T(Math.cos(th) * rr * 1.05, Math.sin(th) * rr * 0.72 - 0.12 * R));
        }
        strokeRange(B, spiral, 0, fr, pal.line, lw);

        if (R >= 14) {
          const scallop = [];
          for (let i = 0; i <= 36; i++) {
            const u = i / 36;
            scallop.push(
              T(
                (-0.72 + 1.5 * u) * R,
                0.36 * R + 0.16 * R * Math.abs(Math.sin(u * Math.PI * 3))
              )
            );
          }
          strokeRange(B, scallop, 0, fr, pal.line, lw);
        }
      }
    }

    function wpt(l, x, y, size) {
      const t = (NOW - l.birth) / 1000;
      if (t > 0 && t < 2.2) {
        const heightAbove = Math.max(0, (l.y - y) / size);
        const damp = Math.exp(-t * 3.2);
        const dir = l.id % 2 ? 1 : -1;
        x += size * 0.05 * heightAbove * damp * Math.sin(t * 11) * dir;
        y += size * 0.025 * heightAbove * damp * Math.sin(t * 11 + 1.2);
      }
      return [x, y];
    }

    function drawStem(B, e, l, age, fade, st, f, amp, layer, forced) {
      const size = st.S;
      const fr = forced != null ? forced : eo((age - e.d0) / e.dur) * fade;
      if (fr <= 0) return;

      const j = jit(e.id, f, amp);
      const P = e.pts.map((p) => {
        const q = wpt(l, l.x + p[0] * size + j[0], l.y + p[1] * size + j[1], size);
        return [q[0], q[1]];
      });

      for (const sg of e.segs) {
        if (sg.layer !== layer) continue;
        const b = Math.min(sg.u1, fr);
        if (b <= sg.u0) continue;
        strokeRange(B, P, sg.u0, b, pal.stem, size * 0.022 * (e.w || 1));
      }

      for (const th of e.thorns) {
        if (fr > th.u && layerAt(e.segs, th.u) === layer) thorn(B, P, th.u, th.s, size);
      }
    }

    function drawEl(B, e, l, age, fade, st, f, amp) {
      const size = st.S;
      const j = jit(e.id, f, amp);
      const wx = (x, y) => wpt(l, l.x + x * size + j[0], l.y + y * size + j[1], size);

      if (e.t === "leaf") {
        const sc = spr((age - e.d0) / 1000, 7, 15) * fade;
        if (sc <= 0) return;
        const p = wx(e.x, e.y);
        leaf(B, p[0], p[1], e.a + j[2], e.L * size * sc, e.bend);
      } else if (e.t === "rose") {
        const a = age - e.d0;
        if (a < 0 || fade <= 0.001) return;
        const p = wx(e.x, e.y);
        rose(B, p[0], p[1], e.R * size * fade, e.rot + j[2], e, a);
      }
    }

    // ---------- layout + frames ----------
    function layout(snap) {
      const active = letters.filter((l) => !l.dead);
      if (!active.length) return;

      const units = active.reduce((sum, l) => sum + measure(l.ch), 0);
      S = Math.min(H * 0.26, (W * 0.72) / Math.max(0.001, units));

      let x = W / 2 - (units * S) / 2;
      const baseline = H / 2 + 0.33 * S;

      for (const l of active) {
        const w = measure(l.ch) * S;
        l.tx = x + w / 2;
        l.ty = baseline;
        l.tw = w;
        if (snap || l.x == null) {
          l.x = l.tx;
          l.y = l.ty;
        }
        x += w;
      }

      if (snap || !Sd) Sd = S;
    }

    function paint(now) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);

      const B = backend(ctx);
      const f = Math.floor(now / 120);
      const amp = Math.max(0.8, Sd * 0.01);
      const st = { S: Sd };
      const fadeOf = (l) => (l.dead ? 1 - eo((now - l.dead) / 320) : 1);
      const alive = letters.filter((l) => !l.dead);
      const lastAlive = alive[alive.length - 1] || null;

      const drawLayer = (layer) => {
        for (const l of letters) {
          if (!l.els || !l.els.length) continue;
          const age = now - l.birth;
          const fade = fadeOf(l);

          for (const e of l.els) {
            if (e.t === "stem") drawStem(B, e, l, age, fade, st, f, amp, layer);
            else if (e.layer === layer) drawEl(B, e, l, age, fade, st, f, amp);
          }

          if (l.tend && l.tend.length && (l.dead || l === lastAlive)) {
            const fr = eo((now - l.birth - 150) / 450);
            for (const e of l.tend) drawStem(B, e, l, age, fade, st, f, amp, layer, fr * fade);
          }
        }
      };

      drawLayer(0);
      for (const l of letters) if (!l.dead) B.text(l.ch, l.x, l.y, Sd, pal.text);
      drawLayer(1);
    }

    function addLetter(ch) {
      const alive = letters.filter((l) => !l.dead);
      const prev = alive[alive.length - 1];
      const sameWord = Boolean(prev && prev.ch !== " ");
      const l = {
        ch,
        id: uid++,
        birth: performance.now(),
        ws: sameWord ? prev.ws : Math.floor(Math.random() * 1e9),
        wi: sameWord ? prev.wi + 1 : 0,
        prev: sameWord ? prev : null,
        els: [],
        endEls: null,
        tend: null,
        x: null,
        y: null,
      };
      gen(l);
      letters.push(l);
      layout(false);
    }

    function tick(now) {
      if (phase === "type") {
        if (typed < LOGO_TEXT.length) {
          if (now - lastStep >= TYPE_INTERVAL) {
            addLetter(LOGO_TEXT[typed]);
            typed += 1;
            lastStep = now;
          }
        } else if (now - lastStep >= HOLD_AFTER_TYPING) {
          phase = "wither";
          lastStep = now;
        }
      } else {
        const alive = letters.filter((l) => !l.dead);
        if (!alive.length) {
          if (now - lastStep >= REST_AFTER_WITHER) {
            phase = "type";
            typed = 0;
            lastStep = now;
          }
        } else if (now - lastStep >= WITHER_INTERVAL) {
          const last = alive[alive.length - 1];
          last.dead = now;
          layout(false);
          lastStep = now;
        }
      }
    }

    function frame(now) {
      const dt = Math.min(64, now - (lastFrame || now));
      lastFrame = now;
      NOW = now;

      const k = 1 - Math.exp(-dt / 90);
      Sd += (S - Sd) * k;
      for (const l of letters) {
        if (!l.dead && l.tx != null) {
          l.x += (l.tx - l.x) * k;
          l.y += (l.ty - l.y) * k;
        }
      }
      letters = letters.filter((l) => !(l.dead && now - l.dead > 320));

      paint(now);
      tick(now);

      raf = requestAnimationFrame(frame);
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = rect.width;
      H = rect.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      layout(true);
    }

    resize();
    window.addEventListener("resize", resize);

    lastStep = performance.now();
    raf = requestAnimationFrame(frame);

    const fadeTimer = setTimeout(() => setFading(true), Math.max(1400, holdMs - FADE_MS));
    const doneTimer = setTimeout(() => {
      if (typeof doneRef.current === "function") doneRef.current();
    }, Math.max(1600, holdMs));

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [holdMs]);

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10000,
        background: "var(--bg-primary)",
        opacity: fading ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease`,
        pointerEvents: fading ? "none" : "auto",
      }}
    >
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
