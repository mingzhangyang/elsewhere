import { assertDrawableSkyChartSnapshot, type SkyArtwork } from './skyArtwork';
import {
  ExportedPng,
  ImageDeliveryError,
  assertValidPngBlob,
  awaitActiveSignal,
  encodeCanvasPng,
  releaseCanvas,
  type ImageDeliveryErrorCode,
  type PngCanvas,
  type PngUrlLease,
  type PngUrlPort,
} from './imageDelivery';
import {
  SKY_CHART_ARTWORK_SIZE,
  SkyChartLayoutError,
  canvasSkyChartTextMetrics,
  drawSkyChartArtwork,
  layoutSkyChartArtwork,
  prepareSkyChartFonts,
  type SkyChartFonts,
} from '../moment/skyChart';

/** SM3-B lives behind an on-demand import; no DOM, clock or resources at module evaluation. */
export type SkyArtworkExportErrorCode = ImageDeliveryErrorCode;

export class SkyArtworkExportError extends ImageDeliveryError {
  constructor(code: SkyArtworkExportErrorCode, message: string, retryable = false, cause?: unknown) {
    super(code, message, retryable, cause);
    this.name = 'SkyArtworkExportError';
  }
}

export const makeSkyArtworkError = (
  code: SkyArtworkExportErrorCode,
  message: string,
  retryable = false,
  cause?: unknown,
) => new SkyArtworkExportError(code, message, retryable, cause);

export type SkyArtworkCanvas = PngCanvas;

export interface SkyArtworkExportOptions {
  readonly artwork: SkyArtwork;
  readonly signal?: AbortSignal;
  /** Caller-owned artwork revision; the coordinator supplies a monotonic request ID. */
  readonly requestId?: string | number;
  readonly createCanvas?: () => SkyArtworkCanvas;
  readonly prepareFonts?: () => Promise<SkyChartFonts>;
  /** For deterministic unit tests or alternative native Canvas encoders. */
  readonly encodePng?: (canvas: SkyArtworkCanvas) => Promise<Blob>;
}

export const SKY_CHART_PNG_SIZES = Object.freeze([
  Object.freeze({ width: SKY_CHART_ARTWORK_SIZE.width, height: SKY_CHART_ARTWORK_SIZE.height }),
  Object.freeze({ width: 960, height: 1200 }),
] as const);
export const SKY_CHART_PNG_MAX_EDGE = 1500;
export const SKY_CHART_PNG_MAX_PIXELS = 1800000;

function aborted(): SkyArtworkExportError {
  return new SkyArtworkExportError('aborted', 'Sky chart export is no longer current.');
}

function ensureCurrent(signal?: AbortSignal): void {
  if (signal?.aborted) throw aborted();
}

function assertArtwork(artwork: SkyArtwork): string {
  try {
    if (!artwork || artwork.formatVersion !== 1 || !artwork.civilTime) {
      throw new TypeError('A validated SM3-A artwork is required.');
    }
    assertDrawableSkyChartSnapshot(artwork.snapshot);
    const time = artwork.civilTime;
    if (
      !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(time.localDate) ||
      time.utc !== artwork.snapshot.utc ||
      time.kind !== artwork.snapshot.time.kind ||
      time.offset !== artwork.snapshot.time.offset ||
      (time.kind === 'reference' && time.referenceSource !== artwork.snapshot.time.referenceSource)
    ) {
      throw new RangeError('The saved event and snapshot are inconsistent.');
    }
    return 'elsewhere-sky-' + time.localDate + '.png';
  } catch (error) {
    throw new SkyArtworkExportError(
      'invalid-artwork',
      'Invalid or incomplete sky chart artwork.',
      false,
      error,
    );
  }
}

function defaultCanvas(): SkyArtworkCanvas {
  if (typeof document === 'undefined') {
    throw new SkyArtworkExportError('canvas-unavailable', 'A document Canvas is not available.');
  }
  return document.createElement('canvas');
}

/** Catch cleared/transparent/flat Canvas output without constructing a second preview bitmap. */
function assertPaintedCanvas(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  try {
    const samples = [
      [0, 0],
      [Math.floor(width / 2), Math.floor(height / 2)],
      [width - 1, height - 1],
    ];
    let first = '';
    let varied = false;
    for (const [x, y] of samples) {
      const rgba = ctx.getImageData(x, y, 1, 1).data;
      if (rgba.length < 4 || rgba[3] !== 255) {
        throw new Error('Transparent or missing artwork background.');
      }
      const rgb = [rgba[0], rgba[1], rgba[2]].join(',');
      if (first && first !== rgb) varied = true;
      first ||= rgb;
    }
    if (!varied) throw new Error('Artwork appears to be a single blank color.');
  } catch (error) {
    throw new SkyArtworkExportError(
      'png-encoding-failed',
      'Canvas artwork pixels are incomplete.',
      false,
      error,
    );
  }
}

export type SkyArtworkUrlLease = PngUrlLease;
export type SkyArtworkUrlPort = PngUrlPort;

/**
 * A result owns its Blob, optional File and preview URL leases. After release,
 * accessors reject and every outstanding preview lease is invalidated.
 * A browser-initiated download owns a separate, time-delayed URL (delivery module).
 */
export class SkyArtworkPng extends ExportedPng {
  constructor(
    blob: Blob,
    filename: string,
    width: number,
    height: number,
    requestId: string | number,
    artworkVersion: 1 = 1,
  ) {
    super(blob, filename, width, height, requestId, artworkVersion, makeSkyArtworkError);
  }
}

export function createSkyArtworkFile(output: SkyArtworkPng): File {
  return output.file;
}

export function releaseSkyArtworkExport(output: SkyArtworkPng): void {
  output.release();
}

/** Only allocation/encoding capacity failures are eligible for one smaller vector repaint. */
async function attempt(
  artwork: SkyArtwork,
  size: (typeof SKY_CHART_PNG_SIZES)[number],
  fonts: SkyChartFonts,
  options: SkyArtworkExportOptions,
): Promise<Blob> {
  const { width, height } = size;
  if (
    width > SKY_CHART_PNG_MAX_EDGE ||
    height > SKY_CHART_PNG_MAX_EDGE ||
    width * height > SKY_CHART_PNG_MAX_PIXELS
  ) {
    throw new SkyArtworkExportError('resources-unavailable', 'Canvas dimensions exceed the export budget.');
  }
  let canvas: SkyArtworkCanvas | null = null;
  try {
    ensureCurrent(options.signal);
    try {
      canvas = (options.createCanvas ?? defaultCanvas)();
      canvas.width = width;
      canvas.height = height;
      if (canvas.width !== width || canvas.height !== height) throw new Error('Canvas allocation truncated.');
    } catch (error) {
      throw new SkyArtworkExportError('canvas-unavailable', 'Cannot allocate sky chart Canvas.', true, error);
    }
    let ctx: CanvasRenderingContext2D | null;
    try {
      ctx = canvas.getContext('2d');
    } catch (error) {
      throw new SkyArtworkExportError('canvas-unavailable', 'Cannot create Canvas 2D context.', true, error);
    }
    if (!ctx) {
      throw new SkyArtworkExportError('canvas-unavailable', 'Canvas 2D context is unavailable.', true);
    }
    try {
      const layout = layoutSkyChartArtwork(artwork, canvasSkyChartTextMetrics(ctx), fonts);
      drawSkyChartArtwork(ctx, layout, fonts);
    } catch (error) {
      if (error instanceof SkyChartLayoutError) {
        throw new SkyArtworkExportError('layout-failed', error.message, false, error);
      }
      throw new SkyArtworkExportError('layout-failed', 'Sky chart vector drawing failed.', false, error);
    }
    assertPaintedCanvas(ctx, width, height);
    ensureCurrent(options.signal);
    let blob: Blob;
    try {
      const encode =
        options.encodePng ?? ((target: SkyArtworkCanvas) => encodeCanvasPng(target, makeSkyArtworkError));
      blob = await awaitActiveSignal(encode(canvas), options.signal, makeSkyArtworkError);
    } catch (error) {
      if (error instanceof SkyArtworkExportError) throw error;
      throw new SkyArtworkExportError('png-encoding-failed', 'Canvas PNG encoding failed.', true, error);
    }
    ensureCurrent(options.signal);
    await awaitActiveSignal(
      assertValidPngBlob(blob, width, height, makeSkyArtworkError),
      options.signal,
      makeSkyArtworkError,
    );
    ensureCurrent(options.signal);
    return blob;
  } finally {
    // Setting Canvas size to zero drops the backing store on success, failure and abort.
    releaseCanvas(canvas);
  }
}

/**
 * One ready SM3-A artwork -> one validated PNG, with exactly one bounded fallback.
 * The artwork's local civil date is used verbatim; no DST, celestial or clock recalculation.
 */
export async function exportSkyChartPng(options: SkyArtworkExportOptions): Promise<SkyArtworkPng> {
  ensureCurrent(options.signal);
  const filename = assertArtwork(options.artwork);
  let fonts: SkyChartFonts;
  try {
    fonts = await awaitActiveSignal(
      (options.prepareFonts ?? prepareSkyChartFonts)(),
      options.signal,
      makeSkyArtworkError,
    );
  } catch (error) {
    if (options.signal?.aborted) throw aborted();
    // An explicit fallback requires a brand-new layout measured in the fallback fonts.
    fonts = Object.freeze({ status: 'fallback', family: 'sans-serif' });
    void error;
  }
  ensureCurrent(options.signal);
  for (const [index, size] of SKY_CHART_PNG_SIZES.entries()) {
    try {
      const blob = await attempt(options.artwork, size, fonts, options);
      ensureCurrent(options.signal);
      return new SkyArtworkPng(blob, filename, size.width, size.height, options.requestId ?? 0);
    } catch (error) {
      if (options.signal?.aborted) throw aborted();
      if (
        index === 0 &&
        error instanceof SkyArtworkExportError &&
        error.retryable &&
        (error.code === 'canvas-unavailable' || error.code === 'png-encoding-failed')
      ) {
        continue;
      }
      throw error;
    }
  }
  throw new SkyArtworkExportError('resources-unavailable', 'Neither PNG output size was supported.');
}

export interface SkyArtworkExportCoordinator {
  export(
    artwork: SkyArtwork,
    options?: Omit<SkyArtworkExportOptions, 'artwork' | 'signal' | 'requestId'>,
  ): Promise<SkyArtworkPng>;
  cancel(): void;
  dispose(): void;
}

/**
 * Each new request invalidates the previous one. Native toBlob may still run,
 * but stale completions cannot publish a File or object URL.
 */
export function createSkyArtworkExportCoordinator(): SkyArtworkExportCoordinator {
  let revision = 0;
  let active: AbortController | null = null;
  let current: SkyArtworkPng | null = null;
  const cancel = () => {
    revision++;
    active?.abort();
    active = null;
    current?.release();
    current = null;
  };
  return {
    async export(artwork, options = {}) {
      cancel();
      const id = revision;
      const controller = new AbortController();
      active = controller;
      try {
        const output = await exportSkyChartPng({
          ...options,
          artwork,
          signal: controller.signal,
          requestId: id,
        });
        if (id !== revision || controller.signal.aborted) {
          output.release();
          throw aborted();
        }
        current = output;
        return output;
      } finally {
        if (active === controller) active = null;
      }
    },
    cancel,
    dispose: cancel,
  };
}
