// Turns a small worked-out picture into brushwork. Pixels are red, green and blue in turn.

/**
 * Gathers a picture into strokes: every point takes the mean of the calmest of the four squares it
 * is a corner of (Kuwahara's filter), so flats grow flatter and borders firmer.
 */
export function gather(pixels: Float32Array, w: number, h: number, reach: number) {
  const W = w + 1;
  const sums = [0, 1, 2, 3].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0; y < h; y++) {
    const run = [0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      const l = r * 0.3 + g * 0.55 + b * 0.15;
      run[0] += r;
      run[1] += g;
      run[2] += b;
      run[3] += l * l;
      const at = (y + 1) * W + x + 1;
      for (let c = 0; c < 4; c++) sums[c][at] = sums[c][at - W] + run[c];
    }
  }
  const [red, green, blue, square] = sums;
  const out = new Float32Array(pixels.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let calmest = Infinity;
      const i = (y * w + x) * 3;
      for (let k = 0; k < 4; k++) {
        const x0 = k & 1 ? x : Math.max(0, x - reach),
          x1 = k & 1 ? Math.min(w, x + reach + 1) : x + 1,
          y0 = k & 2 ? y : Math.max(0, y - reach),
          y1 = k & 2 ? Math.min(h, y + reach + 1) : y + 1;
        const a = y0 * W + x0,
          b = y0 * W + x1,
          c = y1 * W + x0,
          d = y1 * W + x1;
        const n = 1 / ((x1 - x0) * (y1 - y0));
        const r = (red[d] - red[b] - red[c] + red[a]) * n,
          g = (green[d] - green[b] - green[c] + green[a]) * n,
          bl = (blue[d] - blue[b] - blue[c] + blue[a]) * n;
        const l = r * 0.3 + g * 0.55 + bl * 0.15;
        const unrest = (square[d] - square[b] - square[c] + square[a]) * n - l * l;
        if (unrest < calmest) {
          calmest = unrest;
          out[i] = r;
          out[i + 1] = g;
          out[i + 2] = bl;
        }
      }
    }
  return out;
}

/** Rounds off the corners the strokes leave: a small, centre-weighted mean along both directions. */
export function soften(pixels: Float32Array, w: number, h: number) {
  const out = new Float32Array(pixels.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const left = x > 0 ? i - 3 : i,
        right = x < w - 1 ? i + 3 : i,
        above = y > 0 ? i - w * 3 : i,
        below = y < h - 1 ? i + w * 3 : i;
      for (let j = 0; j < 3; j++)
        out[i + j] =
          pixels[i + j] * 0.4 +
          (pixels[left + j] + pixels[right + j] + pixels[above + j] + pixels[below + j]) * 0.15;
    }
  return out;
}
