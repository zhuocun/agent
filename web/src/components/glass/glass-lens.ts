// Chromium-only refraction maps. Safari cannot run SVG displacement as a
// backdrop, so WebKit keeps the bevel rim. Maps are cached by size and radius
// and must not be rebuilt on streamed text.

const maps = new Map<string, string>();

export function canRefract(): boolean {
  if (typeof window === "undefined" || typeof CSS === "undefined") return false;
  if (!/Chrome\//.test(navigator.userAgent)) return false;
  try {
    return CSS.supports("backdrop-filter", "url(#x)");
  } catch {
    return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function displacementMap(
  width: number,
  height: number,
  radius: number,
  bezel: number,
): string {
  const key = [width, height, Math.round(radius), bezel].join("_");
  const cached = maps.get(key);
  if (cached) return cached;
  const scale = width * height > 60000 ? 0.5 : 1;
  const cw = Math.round(width * scale);
  const ch = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(cw, ch);
  const data = image.data;
  for (let j = 0; j < ch; j += 1) {
    for (let i = 0; i < cw; i += 1) {
      const px = (i + 0.5) / scale - width / 2;
      const py = (j + 0.5) / scale - height / 2;
      const qx = Math.abs(px) - (width / 2 - radius);
      const qy = Math.abs(py) - (height / 2 - radius);
      let nx = 0;
      let ny = 0;
      let dist: number;
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(qx, qy) || 1;
        dist = radius - length;
        nx = qx / length;
        ny = qy / length;
      } else if (qx > qy) {
        dist = radius - qx;
        nx = 1;
      } else {
        dist = radius - qy;
        ny = 1;
      }
      const u = 1 - clamp(dist / bezel, 0, 1);
      const mag = u * u * u * 0.7 + u * u * 0.3;
      const k = (j * cw + i) * 4;
      data[k] = 128 - nx * Math.sign(px) * mag * 127;
      data[k + 1] = 128 - ny * Math.sign(py) * mag * 127;
      data[k + 2] = 255 * smoothstep(0.04, 0.5, u);
      data[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  maps.set(key, url);
  if (maps.size > 60) {
    const first = maps.keys().next().value;
    if (first) maps.delete(first);
  }
  return url;
}
