/**
 * Shared PNG encoding, structural validation, Blob/File/URL-lease ownership, download, and
 * Web Share delivery used by both the #create memorial star map and explorer keepsake images.
 * Kept behind on-demand imports: no DOM, clock or resources at module evaluation.
 */

export type ImageDeliveryErrorCode =
  | 'invalid-artwork'
  | 'resources-unavailable'
  | 'layout-failed'
  | 'canvas-unavailable'
  | 'png-encoding-failed'
  | 'aborted'
  | 'file-unsupported'
  | 'download-unavailable'
  | 'download-failed'
  | 'share-unavailable'
  | 'share-rejected';

export class ImageDeliveryError extends Error {
  constructor(
    public readonly code: ImageDeliveryErrorCode,
    message: string,
    public readonly retryable = false,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = 'ImageDeliveryError';
  }
}

export interface PngCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): CanvasRenderingContext2D | null;
  toBlob(callback: BlobCallback, type?: string): void;
}

export interface PngUrlLease {
  readonly url: string;
  release(): void;
}

export interface PngUrlPort {
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
}

export type ImageErrorFactory = (
  code: ImageDeliveryErrorCode,
  message: string,
  retryable?: boolean,
  cause?: unknown,
) => ImageDeliveryError;

const defaultError: ImageErrorFactory = (code, message, retryable = false, cause) =>
  new ImageDeliveryError(code, message, retryable, cause);

/** Setting Canvas dimensions to zero drops its backing store promptly on mobile GPUs. */
export function releaseCanvas(canvas: Partial<Pick<PngCanvas, 'width' | 'height'>> | null | undefined): void {
  if (!canvas || typeof canvas.width !== 'number' || typeof canvas.height !== 'number') return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore read-only or detached test doubles.
  }
}

/** Stop accepting results immediately even when Canvas.toBlob cannot be interrupted natively. */
export function awaitActiveSignal<T>(
  task: Promise<T>,
  signal?: AbortSignal,
  makeError: ImageErrorFactory = defaultError,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(makeError('aborted', 'Image export is no longer current.'));
  if (!signal) return task;
  return new Promise<T>((resolve, reject) => {
    const cancel = () => {
      signal.removeEventListener('abort', cancel);
      reject(makeError('aborted', 'Image export is no longer current.'));
    };
    signal.addEventListener('abort', cancel, { once: true });
    task.then(
      (value) => {
        signal.removeEventListener('abort', cancel);
        if (signal.aborted) reject(makeError('aborted', 'Image export is no longer current.'));
        else resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', cancel);
        reject(signal.aborted ? makeError('aborted', 'Image export is no longer current.') : error);
      },
    );
  });
}

export function encodeCanvasPng(
  canvas: Pick<PngCanvas, 'toBlob'>,
  makeError: ImageErrorFactory = defaultError,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(makeError('png-encoding-failed', 'Canvas returned no PNG.', true)),
        'image/png',
      );
    } catch (error) {
      reject(makeError('png-encoding-failed', 'Canvas PNG encoding threw.', true, error));
    }
  });
}

function bigEndian(bytes: Uint8Array, start: number): number {
  return bytes[start] * 0x1000000 + bytes[start + 1] * 0x10000 + bytes[start + 2] * 0x100 + bytes[start + 3];
}

/** Inspect PNG signature, IHDR, dimensions and the final IEND, not merely Blob.type. */
export async function assertValidPngBlob(
  blob: Blob,
  width: number,
  height: number,
  makeError: ImageErrorFactory = defaultError,
): Promise<void> {
  if (!(blob instanceof Blob) || blob.type !== 'image/png' || blob.size < 57) {
    throw makeError('png-encoding-failed', 'Encoder returned an empty or non-PNG Blob.');
  }
  const header = new Uint8Array(await blob.slice(0, 33).arrayBuffer());
  const end = new Uint8Array(await blob.slice(-12).arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (
    !signature.every((byte, index) => header[index] === byte) ||
    bigEndian(header, 8) !== 13 ||
    String.fromCharCode(...header.slice(12, 16)) !== 'IHDR' ||
    bigEndian(header, 16) !== width ||
    bigEndian(header, 20) !== height ||
    ![1, 2, 4, 8, 16].includes(header[24]) ||
    ![0, 2, 3, 4, 6].includes(header[25]) ||
    header[26] !== 0 ||
    header[27] !== 0 ||
    (header[28] !== 0 && header[28] !== 1) ||
    bigEndian(end, 0) !== 0 ||
    String.fromCharCode(...end.slice(4, 8)) !== 'IEND' ||
    ![174, 66, 96, 130].every((byte, index) => end[index + 8] === byte)
  ) {
    throw makeError('png-encoding-failed', 'Encoded PNG has an invalid header, dimensions, or ending.');
  }
}

/**
 * Owns one encoded PNG Blob, its lazy File, and every preview Object URL lease.
 * After release, accessors reject and every outstanding preview lease is revoked.
 * Browser downloads get a separate, time-delayed URL through `downloadPng()`.
 */
export class ExportedPng {
  private payload: Blob | null;
  private cachedFile: File | null = null;
  private readonly urlReleases = new Set<() => void>();

  constructor(
    blob: Blob,
    public readonly filename: string,
    public readonly width: number,
    public readonly height: number,
    public readonly requestId: string | number = 0,
    public readonly artworkVersion: 1 = 1,
    protected readonly makeError: ImageErrorFactory = defaultError,
  ) {
    this.payload = blob;
  }

  get released(): boolean {
    return this.payload === null;
  }

  get blob(): Blob {
    if (!this.payload) throw this.makeError('aborted', 'Exported PNG is no longer current.');
    return this.payload;
  }

  get file(): File {
    if (!this.payload) throw this.makeError('aborted', 'Exported PNG is no longer current.');
    if (!this.cachedFile) {
      if (typeof File === 'undefined') {
        throw this.makeError('file-unsupported', 'This browser cannot construct image Files.');
      }
      try {
        this.cachedFile = new File([this.payload], this.filename, { type: 'image/png' });
      } catch (error) {
        throw this.makeError('file-unsupported', 'Cannot construct an image File.', false, error);
      }
    }
    return this.cachedFile;
  }

  objectUrl(port?: PngUrlPort): PngUrlLease {
    const adapter = port ?? (typeof URL === 'undefined' ? undefined : URL);
    if (!adapter || typeof adapter.createObjectURL !== 'function') {
      throw this.makeError('resources-unavailable', 'Blob URLs are unavailable.');
    }
    const url = adapter.createObjectURL(this.blob);
    let active = true;
    const release = () => {
      if (!active) return;
      active = false;
      this.urlReleases.delete(release);
      adapter.revokeObjectURL(url);
    };
    this.urlReleases.add(release);
    return { url, release };
  }

  release(): void {
    for (const release of [...this.urlReleases]) release();
    this.payload = null;
    this.cachedFile = null;
  }
}

/**
 * Encodes an already-painted canvas into an owned `ExportedPng`, structurally validates real
 * sized canvases, honors `AbortSignal`, and drops the canvas backing store in `finally`.
 */
export async function exportPaintedCanvasPng(
  canvas: Pick<PngCanvas, 'toBlob'> & Partial<Pick<PngCanvas, 'width' | 'height'>>,
  options: {
    readonly filename: string;
    readonly requestId?: string | number;
    readonly signal?: AbortSignal;
    readonly releaseBackingStore?: boolean;
  },
): Promise<ExportedPng> {
  const width = typeof canvas.width === 'number' && canvas.width > 0 ? canvas.width : 0;
  const height = typeof canvas.height === 'number' && canvas.height > 0 ? canvas.height : 0;
  try {
    if (options.signal?.aborted) {
      throw defaultError('aborted', 'Image export is no longer current.');
    }
    const blob = await awaitActiveSignal(encodeCanvasPng(canvas), options.signal);
    if (width > 0 && height > 0) {
      await awaitActiveSignal(assertValidPngBlob(blob, width, height), options.signal);
    }
    if (options.signal?.aborted) {
      throw defaultError('aborted', 'Image export is no longer current.');
    }
    return new ExportedPng(blob, options.filename, width, height, options.requestId ?? 0);
  } finally {
    if (options.releaseBackingStore !== false) releaseCanvas(canvas);
  }
}

/** These actions must be initiated by a direct user gesture. */
export type PngShareCapability = 'files' | 'text-only' | 'unavailable' | 'file-unsupported';

export interface PngSharePort {
  share?(data: ShareData): Promise<void>;
  canShare?(data: ShareData): boolean;
}

export function pngShareCapability(
  output: ExportedPng,
  port: PngSharePort | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): PngShareCapability {
  if (!port || typeof port.share !== 'function') return 'unavailable';
  let file: File;
  try {
    file = output.file;
  } catch (error) {
    if (error instanceof ImageDeliveryError && error.code === 'file-unsupported') {
      return 'file-unsupported';
    }
    throw error;
  }
  if (typeof port.canShare !== 'function') return 'text-only';
  try {
    return port.canShare({ files: [file] }) ? 'files' : 'text-only';
  } catch {
    return 'text-only';
  }
}

export type PngShareResult = 'shared' | 'cancelled';

export interface PngShareOptions {
  readonly text?: string;
  readonly port?: PngSharePort;
  readonly makeError?: ImageErrorFactory;
}

/**
 * Synchronous up to navigator.share(). The caller MUST call from a real click/tap,
 * after preparing the File in advance; do not await PNG creation inside the gesture.
 * Resolved share promises mean the browser reported success, not target app delivery.
 */
export function sharePng(output: ExportedPng, options: PngShareOptions = {}): Promise<PngShareResult> {
  const port = options.port ?? (typeof navigator === 'undefined' ? undefined : navigator);
  const makeError = options.makeError ?? defaultError;
  if (pngShareCapability(output, port) !== 'files') {
    throw makeError('share-unavailable', 'This browser cannot share PNG files.');
  }
  const payload: ShareData = options.text
    ? { files: [output.file], text: options.text }
    : { files: [output.file] };
  let operation: Promise<void>;
  try {
    operation = port!.share!(payload);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return Promise.resolve('cancelled');
    }
    throw makeError('share-rejected', 'Browser refused to open the share sheet.', false, error);
  }
  return operation.then(
    () => 'shared' as const,
    (error: unknown) => {
      if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') {
        return 'cancelled' as const;
      }
      throw makeError('share-rejected', 'System image sharing failed or was denied.', false, error);
    },
  );
}

export interface PngDownloadPort {
  /** A DOM anchor adapter is injectable so tests never trigger a real download. */
  readonly createAnchor?: () => HTMLAnchorElement;
  readonly append?: (anchor: HTMLAnchorElement) => void;
  readonly openImage?: (url: string) => boolean;
  readonly urls?: PngUrlPort;
  readonly deferRelease?: (release: () => void) => void;
  readonly makeError?: ImageErrorFactory;
}

export interface PngDownloadResult {
  /** Download requested != saved to Files or Photos. */
  readonly status: 'download-requested' | 'open-requested';
  readonly url: string;
  /** Explicit early cleanup for abandoned navigation or a disposed test host. */
  release(): void;
}

/**
 * The browser download gets a separate Blob URL, independent of the output's
 * preview leases. Replacing the image must not revoke a pending OS download.
 * Do not revoke synchronously after .click(): mobile handlers may consume it later.
 */
export function downloadPng(output: ExportedPng, port: PngDownloadPort = {}): PngDownloadResult {
  const makeError = port.makeError ?? defaultError;
  if (typeof document === 'undefined' && !port.createAnchor) {
    throw makeError('download-unavailable', 'No browser download environment.');
  }
  const urls = port.urls ?? (typeof URL === 'undefined' ? undefined : URL);
  if (!urls || typeof urls.createObjectURL !== 'function' || typeof urls.revokeObjectURL !== 'function') {
    throw makeError('download-unavailable', 'Blob URL download is unavailable.');
  }
  let cleanup: (() => void) | undefined;
  let anchor: HTMLAnchorElement | null = null;
  try {
    const url = urls.createObjectURL(output.blob);
    let active = true;
    const release = () => {
      if (!active) return;
      active = false;
      urls.revokeObjectURL(url);
    };
    cleanup = release;
    anchor = port.createAnchor?.() ?? document.createElement('a');
    const supportsDownload = 'download' in anchor;
    let status: PngDownloadResult['status'];
    if (supportsDownload) {
      anchor.href = url;
      anchor.download = output.filename;
      anchor.rel = 'noopener';
      if (port.append) port.append(anchor);
      else document.body.append(anchor);
      anchor.click();
      status = 'download-requested';
    } else {
      // A noopener window can open successfully while window.open() returns null.
      // Use an anchor and report the request, not unobservable navigation success.
      anchor.href = url;
      anchor.target = '_blank';
      anchor.rel = 'noopener';
      if (port.openImage) {
        if (!port.openImage(url)) {
          throw makeError('download-unavailable', 'Image download and opening are unavailable.');
        }
      } else {
        if (port.append) port.append(anchor);
        else document.body.append(anchor);
        anchor.click();
      }
      status = 'open-requested';
    }
    const deferRelease =
      port.deferRelease ??
      ((callback: () => void) => {
        // A bounded handoff is not an OS Files or Photos save receipt.
        const timer = setTimeout(callback, 60_000);
        if (typeof timer === 'object' && timer !== null && 'unref' in timer) {
          (timer as { unref: () => void }).unref();
        }
      });
    deferRelease(release);
    return { status, url, release };
  } catch (error) {
    cleanup?.();
    if (error instanceof ImageDeliveryError) throw error;
    throw makeError('download-failed', 'The browser refused the PNG download.', false, error);
  } finally {
    anchor?.remove();
  }
}
