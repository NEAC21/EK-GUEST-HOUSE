// Turns the two colours the admin picks (brand + accent) into the colour variables
// the glass design uses. The page background is always a DARK version of the brand colour
// and the accent is kept light enough to read on it, whatever hex the admin chooses.
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export function parseHex(h) {
  const m = /^#([0-9a-f]{6})$/i.exec(h || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb([h, s, l]) {
  if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((x) => Math.round(x * 255));
}
function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const list = (a) => a.join(',');
const hex = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('');

const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mixRgb = (bg, fg, a) => bg.map((v, i) => Math.round(v * (1 - a) + fg[i] * a));
// Raises the lightness of a colour until it reads on `bg` (WCAG contrast >= min).
function readable(h, s, l, bg, min) {
  let rgb = hslToRgb([h, s, l]);
  while (contrast(rgb, bg) < min && l < 0.95) { l += 0.02; rgb = hslToRgb([h, s, l]); }
  return { rgb, l };
}

export function themeVars(brandHex, accentHex) {
  const brand = parseHex(brandHex), accent = parseHex(accentHex);
  const [bh, bs] = rgbToHsl(brand);
  const sat = clamp(bs, 0.25, 0.6);
  const deep = hslToRgb([bh, sat, 0.09]);
  const deep2 = hslToRgb([bh, sat, 0.045]);
  const mid = hslToRgb([bh, clamp(bs, 0.35, 0.7), 0.27]);
  // The brightest thing text can sit on: the strongest backdrop glow with a glass panel on top.
  const ref = mixRgb(mixRgb(deep, mid, 0.6), [255, 255, 255], 0.14);
  const [ah, as, al] = rgbToHsl(accent);
  const a1 = readable(ah, as, clamp(al, 0.62, 0.74), ref, 4.5);
  const a2 = readable(ah, as, Math.max(a1.l + 0.1, 0.74), ref, 6);
  const dark = [27, 20, 8], white = [255, 255, 255];
  const score = (c) => Math.min(contrast(c, a1.rgb), contrast(c, a2.rgb));
  const onAccent = score(dark) >= score(white) ? '#1B1408' : '#FFFFFF';
  const css = `:root{--brand:${brandHex};--accent:${accentHex};--brand-rgb:${list(brand)};` +
    `--deep:${hex(deep)};--deep-2:${hex(deep2)};--mid-rgb:${list(mid)};` +
    `--accent-rgb:${list(a1.rgb)};--accent-fg:${hex(a1.rgb)};--accent-2:${hex(a2.rgb)};` +
    `--on-accent:${onAccent}}`;
  return { css, deepHex: hex(deep) };
}
