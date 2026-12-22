import {
  downloadPng,
  pngShareCapability,
  sharePng,
  type PngDownloadPort,
  type PngDownloadResult,
  type PngShareCapability,
  type PngSharePort,
  type PngShareResult,
} from './imageDelivery';
import { makeSkyArtworkError, type SkyArtworkPng } from './skyArtworkExport';

/** These actions must be initiated by a direct user gesture in SM3-C. */
export type SkyArtworkShareCapability = PngShareCapability;
export type SkyArtworkSharePort = PngSharePort;
export type SkyArtworkShareResult = PngShareResult;
export type SkyArtworkDownloadPort = Omit<PngDownloadPort, 'makeError'>;
export type SkyArtworkDownloadResult = PngDownloadResult;

export function skyArtworkShareCapability(
  output: SkyArtworkPng,
  port?: SkyArtworkSharePort,
): SkyArtworkShareCapability {
  return pngShareCapability(output, port);
}

/**
 * Synchronous up to navigator.share(). The caller MUST call from a real click/tap,
 * after preparing the File in advance; do not await PNG creation inside the gesture.
 * Resolved share promises mean the browser reported success, not target app delivery.
 */
export function shareSkyArtwork(
  output: SkyArtworkPng,
  port?: SkyArtworkSharePort,
): Promise<SkyArtworkShareResult> {
  return sharePng(output, { port, makeError: makeSkyArtworkError });
}

/**
 * The browser download gets a separate Blob URL, independent of the output's
 * preview leases. Replacing the artwork must not revoke a pending OS download.
 * Do not revoke synchronously after .click(): mobile handlers may consume it later.
 */
export function downloadSkyArtwork(
  output: SkyArtworkPng,
  port: SkyArtworkDownloadPort = {},
): SkyArtworkDownloadResult {
  return downloadPng(output, { ...port, makeError: makeSkyArtworkError });
}
