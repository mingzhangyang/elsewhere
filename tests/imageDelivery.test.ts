import { describe, expect, it, vi } from 'vitest';
import {
  ExportedPng,
  ImageDeliveryError,
  downloadPng,
  exportPaintedCanvasPng,
  pngShareCapability,
  sharePng,
} from '../src/lib/imageDelivery';

function validPngBlob(width: number, height: number, type = 'image/png'): Blob {
  const bytes = new Uint8Array(65);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  bytes.set([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130], 53);
  return new Blob([bytes], { type });
}

describe('shared PNG export and delivery infrastructure', () => {
  it('validates real-sized canvas PNGs and drops the backing store after encoding', async () => {
    const canvas = {
      width: 1200,
      height: 1500,
      toBlob: (cb: BlobCallback) => cb(validPngBlob(1200, 1500)),
    };
    const output = await exportPaintedCanvasPng(canvas, {
      filename: 'elsewhere-sky-2026-06-21.png',
      requestId: 3,
    });
    expect([output.width, output.height, output.filename, output.requestId]).toEqual([
      1200,
      1500,
      'elsewhere-sky-2026-06-21.png',
      3,
    ]);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    output.release();
    expect(output.released).toBe(true);
  });

  it('rejects corrupt or dimension-mismatched PNG blobs from sized canvases', async () => {
    const canvas = {
      width: 1200,
      height: 1500,
      toBlob: (cb: BlobCallback) => cb(validPngBlob(800, 1000)),
    };
    await expect(
      exportPaintedCanvasPng(canvas, { filename: 'elsewhere-sky-2026-06-21.png' }),
    ).rejects.toMatchObject({ name: 'ImageDeliveryError', code: 'png-encoding-failed' });
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('passes optional share text alongside the PNG File and handles cancellation cleanly', async () => {
    const output = new ExportedPng(validPngBlob(400, 500), 'elsewhere-sky-2026-06-21.png', 400, 500);
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn(() => true);
    expect(pngShareCapability(output, { share, canShare })).toBe('files');
    expect(
      await sharePng(output, { text: 'https://elsewhere.orangely.xyz/#sky=2.x', port: { share, canShare } }),
    ).toBe('shared');
    expect(share).toHaveBeenCalledWith({
      files: [output.file],
      text: 'https://elsewhere.orangely.xyz/#sky=2.x',
    });

    const cancelled = await sharePng(output, {
      port: { canShare: () => true, share: () => Promise.reject(new DOMException('cancel', 'AbortError')) },
    });
    expect(cancelled).toBe('cancelled');
    await expect(
      sharePng(output, {
        port: {
          canShare: () => true,
          share: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
        },
      }),
    ).rejects.toBeInstanceOf(ImageDeliveryError);
    output.release();
  });

  it('uses an independent deferred-release URL for download so preview release never breaks saves', () => {
    const output = new ExportedPng(validPngBlob(400, 500), 'elsewhere-sky-2026-06-21.png', 400, 500);
    const created: string[] = [];
    const revoked: string[] = [];
    const urls = {
      createObjectURL: () => {
        const next = `blob:delivery-${created.length + 1}`;
        created.push(next);
        return next;
      },
      revokeObjectURL: (url: string) => revoked.push(url),
    };
    const preview = output.objectUrl(urls);
    const deferred: (() => void)[] = [];
    const anchor = { href: '', download: '', rel: '', click: vi.fn(), remove: vi.fn() };
    const result = downloadPng(output, {
      createAnchor: () => anchor as unknown as HTMLAnchorElement,
      append: vi.fn(),
      urls,
      deferRelease: (cb) => deferred.push(cb),
    });
    expect(preview.url).toBe('blob:delivery-1');
    expect(result.url).toBe('blob:delivery-2');
    expect(result.status).toBe('download-requested');
    output.release();
    expect(revoked).toEqual(['blob:delivery-1']);
    deferred[0]();
    expect(revoked).toEqual(['blob:delivery-1', 'blob:delivery-2']);
  });
});
