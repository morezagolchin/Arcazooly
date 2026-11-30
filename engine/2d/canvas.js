// arcazooly engine, 2D: Canvas 2D helpers. Classic script: everything here is a global.

// The page's CSS colour variables, so a drawing follows light and dark mode:
// themeColors(['food']).food is the value of --food.
function themeColors(names) {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
}

// Sizes a square board to whole device pixels per cell, so the squares stay sharp.
function fitGridCanvas(canvas, cells) {
  canvas.style.width = canvas.style.height = '';
  const ratio = devicePixelRatio || 1;
  const cell = Math.max(4, Math.floor((canvas.getBoundingClientRect().width * ratio) / cells));
  canvas.width = canvas.height = cell * cells;
  canvas.style.width = canvas.style.height = `${canvas.width / ratio}px`;
}

function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// A filled rectangle with rounded corners, in the current fill colour.
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}
