import * as THREE from "three";

/**
 * Texturas procedurales para dar acabado realista a la cabina.
 * Se generan en el navegador (sin descargas externas) y se reutilizan entre materiales.
 */

function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d") };
}

function finishTexture(canvas, { repeat = [1, 1], srgb = false } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 8;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Relieve de cuero vacuno con grano fino y poros. */
export function makeLeatherBump(repeat = [4, 4]) {
  const { canvas, ctx } = makeCanvas(256, 256);
  const img = ctx.createImageData(256, 256);
  const rand = seededRandom(7719);
  for (let y = 0; y < 256; y += 1) {
    for (let x = 0; x < 256; x += 1) {
      const i = (y * 256 + x) * 4;
      const cell = Math.sin(x * 0.6 + Math.sin(y * 0.14) * 1.6) * Math.cos(y * 0.6 + Math.sin(x * 0.12) * 1.6);
      const grain = rand() * 34 + cell * 13 + 150;
      const value = Math.max(70, Math.min(230, grain));
      img.data[i] = value;
      img.data[i + 1] = value;
      img.data[i + 2] = value;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Poros y pliegues sutiles
  const rand2 = seededRandom(9917);
  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 900; i += 1) {
    const x = rand2() * 256;
    const y = rand2() * 256;
    const r = 0.6 + rand2() * 1.5;
    ctx.fillStyle = rand2() > 0.5 ? "#3c3c3c" : "#c9c9c9";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return finishTexture(canvas, { repeat });
}

/** Relieve de cuero perforado para los insertos centrales. */
export function makePerforatedBump(repeat = [3, 3]) {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seededRandom(1234);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y += 1) {
    for (let x = 0; x < 256; x += 1) {
      const i = (y * 256 + x) * 4;
      const value = 140 + (rand() - 0.5) * 36;
      img.data[i] = value;
      img.data[i + 1] = value;
      img.data[i + 2] = value;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const step = 32;
  for (let row = -1; row < 10; row += 1) {
    for (let col = -1; col < 10; col += 1) {
      const cx = col * step + (row % 2 === 0 ? 0 : step / 2) + 16;
      const cy = row * 16 + 8;
      const gradient = ctx.createRadialGradient(cx, cy, 1, cx, cy, 7.5);
      gradient.addColorStop(0, "#181818");
      gradient.addColorStop(0.62, "#303030");
      gradient.addColorStop(1, "rgba(140,140,140,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finishTexture(canvas, { repeat });
}

/** Trama de tejido técnico (ligamento tupido) para butacas reclinables. */
export function makeFabricBump(repeat = [7, 7]) {
  const { canvas, ctx } = makeCanvas(128, 128);
  const rand = seededRandom(4821);
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y += 1) {
    for (let x = 0; x < 128; x += 1) {
      const i = (y * 128 + x) * 4;
      const warp = (y % 6 < 3 ? 1 : 0) * 38;
      const weft = (x % 6 < 3 ? 1 : 0) * 24;
      const checker = (Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0 ? 18 : -10;
      const value = 108 + warp + weft + checker + (rand() - 0.5) * 32;
      img.data[i] = value;
      img.data[i + 1] = value;
      img.data[i + 2] = value;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTexture(canvas, { repeat });
}

/** Subtle color variation for upholstery under changing light. */
export function makeUpholsteryColor(isFabric = false) {
  const { canvas, ctx } = makeCanvas(256, 256);
  const pixels = ctx.createImageData(256, 256);
  const random = seededRandom(isFabric ? 847 : 531);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const index = (y * 256 + x) * 4;
    const weave = isFabric ? ((x % 4 < 2) === (y % 4 < 2) ? 8 : -8) : 0;
    const value = Math.max(205, Math.min(255, 238 + weave + (random() - 0.5) * 24));
    pixels.data.set([value, value, value, 255], index);
  }
  ctx.putImageData(pixels, 0, 0);
  return finishTexture(canvas, { repeat: [3, 3], srgb: true });
}

/** Piso de madera técnica en tono nogal oscuro. */
export function makeWoodFloor() {
  const { canvas, ctx } = makeCanvas(1024, 1024);
  const rand = seededRandom(2026);
  ctx.fillStyle = "#3a2c24";
  ctx.fillRect(0, 0, 1024, 1024);
  const plankH = 128;
  const plankW = 512;
  for (let row = 0; row < 8; row += 1) {
    const offset = row % 2 === 0 ? 0 : -plankW / 2;
    for (let col = -1; col < 3; col += 1) {
      const x = col * plankW + offset;
      const y = row * plankH;
      const tone = 42 + Math.floor(rand() * 26);
      const grad = ctx.createLinearGradient(x, y, x + plankW, y + plankH);
      grad.addColorStop(0, `rgb(${tone + 24}, ${Math.floor(tone * 0.78) + 14}, ${Math.floor(tone * 0.6) + 8})`);
      grad.addColorStop(0.5, `rgb(${tone + 12}, ${Math.floor(tone * 0.68) + 10}, ${Math.floor(tone * 0.52) + 6})`);
      grad.addColorStop(1, `rgb(${tone + 2}, ${Math.floor(tone * 0.6) + 8}, ${Math.floor(tone * 0.46) + 5})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, plankW, plankH);
      // Vetas
      for (let i = 0; i < 26; i += 1) {
        const gy = y + rand() * plankH;
        const gx = x + rand() * plankW * 0.4;
        const len = 80 + rand() * 320;
        ctx.strokeStyle = `rgba(${rand() > 0.5 ? "20,12,8" : "160,120,86"}, ${0.05 + rand() * 0.1})`;
        ctx.lineWidth = 0.7 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.bezierCurveTo(gx + len * 0.3, gy + (rand() - 0.5) * 9, gx + len * 0.6, gy + (rand() - 0.5) * 9, gx + len, gy + (rand() - 0.5) * 4);
        ctx.stroke();
      }
      // Junta
      ctx.strokeStyle = "rgba(8, 6, 5, 0.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y + 1.5, plankW - 3, plankH - 3);
    }
  }
  return finishTexture(canvas, { repeat: [3, 8], srgb: true });
}

/** Alfombra del pasillo con micropatrón corporativo. */
export function makeCarpetTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = seededRandom(5102);
  ctx.fillStyle = "#0e2740";
  ctx.fillRect(0, 0, 256, 256);
  const img = ctx.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 26;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(120, 150, 180, 0.18)";
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 5);
      ctx.lineTo(x + 27, y + 16);
      ctx.lineTo(x + 16, y + 27);
      ctx.lineTo(x + 5, y + 16);
      ctx.closePath();
      ctx.stroke();
    }
  }
  return finishTexture(canvas, { repeat: [2, 10], srgb: true });
}

/** Paisaje costeño/serrano peruano visible a través de las ventanas panorámicas. */
export function makeExteriorTexture() {
  const { canvas, ctx } = makeCanvas(1024, 512);
  // Cielo de tarde
  const sky = ctx.createLinearGradient(0, 0, 0, 360);
  sky.addColorStop(0, "#4f87c4");
  sky.addColorStop(0.42, "#8db7df");
  sky.addColorStop(0.7, "#f2cfae");
  sky.addColorStop(1, "#f7b77d");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  // Sol bajo y suave
  const sun = ctx.createRadialGradient(720, 310, 10, 720, 310, 220);
  sun.addColorStop(0, "rgba(255, 240, 205, 0.95)");
  sun.addColorStop(0.25, "rgba(255, 208, 150, 0.45)");
  sun.addColorStop(1, "rgba(255, 190, 130, 0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 1024, 512);

  // Nubes suaves
  ctx.save();
  ctx.filter = "blur(10px)";
  const clouds = [
    [140, 110, 180, 34, 0.35],
    [420, 70, 220, 42, 0.42],
    [840, 150, 170, 30, 0.3],
    [590, 195, 260, 28, 0.28],
  ];
  clouds.forEach(([x, y, w, h, a]) => {
    ctx.fillStyle = `rgba(255, 250, 242, ${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // Cerros andinos en capas
  const layers = [
    { color: "#6f7f9f", base: 392, amp: 135, seed: 12, alpha: 0.85 },
    { color: "#4f5f7f", base: 412, amp: 105, seed: 51, alpha: 0.9 },
    { color: "#394860", base: 448, amp: 74, seed: 93, alpha: 0.95 },
    { color: "#253348", base: 482, amp: 48, seed: 140, alpha: 1 },
  ];
  layers.forEach((layer) => {
    const rand = seededRandom(layer.seed);
    ctx.globalAlpha = layer.alpha;
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(0, 512);
    let y = layer.base;
    ctx.lineTo(0, y);
    for (let x = 0; x <= 1024; x += 32) {
      const peak = Math.sin((x + layer.seed * 7) * 0.011) * layer.amp * 0.55
        + Math.sin((x + layer.seed * 13) * 0.027) * layer.amp * 0.3
        + (rand() - 0.5) * layer.amp * 0.18;
      y = layer.base - Math.abs(peak);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(1024, 512);
    ctx.closePath();
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Franja de valle costero
  const ground = ctx.createLinearGradient(0, 430, 0, 512);
  ground.addColorStop(0, "rgba(92, 104, 88, 0.5)");
  ground.addColorStop(1, "#2a3a3b");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 440, 1024, 72);

  return finishTexture(canvas, { repeat: [1, 1], srgb: true });
}

/** Letrero corporativo / señalética de cabina. */
export function makeSignTexture({
  title = "LLAMBAYEC EXPRESS",
  subtitle = "",
  width = 512,
  height = 128,
  background = "rgba(11, 34, 57, 0.94)",
  foreground = "#ffffff",
  accent = "#c8102e",
  border = "rgba(255,255,255,0.18)",
  align = "center",
  compact = false,
} = {}) {
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = background;
  roundedRect(ctx, 2, 2, width - 4, height - 4, height * 0.18);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(2, height * 0.02);
  ctx.stroke();

  if (accent) {
    ctx.fillStyle = accent;
    if (align === "left") {
      roundedRect(ctx, 14, height * 0.2, Math.max(6, height * 0.07), height * 0.6, 4);
      ctx.fill();
    } else {
      roundedRect(ctx, width * 0.32, height - Math.max(10, height * 0.12), width * 0.36, Math.max(4, height * 0.055), 3);
      ctx.fill();
    }
  }

  const titleSize = compact ? height * 0.48 : subtitle ? height * 0.4 : height * 0.44;
  ctx.fillStyle = foreground;
  ctx.textBaseline = "middle";
  ctx.textAlign = align === "left" ? "left" : "center";
  ctx.font = `800 ${Math.round(titleSize)}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
  const titleX = align === "left" ? height * 0.42 : width / 2;
  const titleY = subtitle ? height * 0.42 : height * 0.5;
  ctx.fillText(title, titleX, titleY, width * 0.88);

  if (subtitle) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = `600 ${Math.round(height * 0.2)}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
    ctx.fillText(subtitle, align === "left" ? height * 0.42 : width / 2, height * 0.7, width * 0.84);
  }

  return finishTexture(canvas, { repeat: [1, 1], srgb: true });
}

/** Etiqueta de número de asiento que flota sobre cada butaca. */
export function drawSeatBadge(canvas, number, state = "available", deckType = "vip") {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const palette = {
    available: { bg: "#ffffff", fg: "#0b2239", border: "#c7d3df", dot: "#1f8a5b" },
    selected: { bg: "#c8102e", fg: "#ffffff", border: "#8b0a1f", dot: "#ffffff" },
    occupied: { bg: "#5c6875", fg: "#e6ecf1", border: "#3e4853", dot: "#c2ccd6" },
    blocked: { bg: "#2d3742", fg: "#c3ccd6", border: "#171e26", dot: "#e0a33a" },
  }[state] || { bg: "#ffffff", fg: "#0b2239", border: "#c7d3df", dot: "#1f8a5b" };

  const pad = 7;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = palette.bg;
  roundedRect(ctx, pad, pad + 4, W - pad * 2, H - pad * 2 - 8, (H - pad * 2 - 8) * 0.42);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  roundedRect(ctx, pad + 1, pad + 5, W - pad * 2 - 2, H - pad * 2 - 10, (H - pad * 2 - 10) * 0.42);
  ctx.stroke();

  // Indicador de estado
  ctx.fillStyle = palette.dot;
  ctx.beginPath();
  ctx.arc(pad + 25, H / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  // Número
  ctx.fillStyle = palette.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '800 42px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(String(number), W / 2 + 10, H / 2 + 1);

  // Pequeño distintivo de servicio
  if (deckType === "vip") {
    ctx.fillStyle = state === "selected" ? "#ffffff" : "#c8102e";
    ctx.font = '800 17px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText("VIP", W - pad - 30, H / 2 + 1);
  }
  return canvas;
}

export function roundedRectPath(ctx, x, y, w, h, r) {
  roundedRect(ctx, x, y, w, h, r);
}
