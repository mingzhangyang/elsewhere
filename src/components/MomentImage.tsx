import { landscapeSeason } from '@orangely/sky-engine/internal/moment/seasons';
import { loadLandscapeArt } from '../moment/landscapeArt';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { MomentSnapshot } from '../lib/moment';
import { momentImageSnapshot } from '../moment/imageWeather';
import { frameMoment, type MomentFraming } from '@orangely/sky-engine/internal/moment/framing';
import { moonCardWidth } from '../moment/moonCardLayout';
import type { MoonPortraitSettings } from '../moment/moonPortrait';
import type { SkyCapture, SkyCaptureOptions } from '../renderer/createSkyRenderer';
import { useI18n, useI18nNamespace, type MomentMessages } from '../i18n';
import { keepsakePlaceLabel } from '../i18n/names';
import { labelFontReady } from '../renderer/labelFont';
import { drawPostcard, FONT, MOMENT_STYLES, nocturneAvailable, type MomentStyle } from '../moment/postcard';
import {
  HORIZON_VARIANTS,
  type HorizonVariant,
  type IllustrationStyle,
} from '@orangely/sky-engine/internal/moment/scenery';
import { getZonedParts } from '@orangely/sky-engine/internal/domain/time';
import {
  downloadPng,
  exportPaintedCanvasPng,
  pngShareCapability,
  sharePng,
  type ExportedPng,
  type PngShareCapability,
  type PngUrlLease,
} from '../lib/imageDelivery';

type PreviewImage = { output: ExportedPng; lease: PngUrlLease; share: PngShareCapability };
type ImageStyle = MomentStyle | 'moon';
const IMAGE_STYLES: ImageStyle[] = [...MOMENT_STYLES, 'moon'];

/**
 * The keepsake image in the share dialog (ROADMAP phase 3 prototype), loaded only when asked for.
 * Realistic and illustrated postcards offer horizon variants; the Moon has its own portrait settings.
 * The image is worded in the sender's language and redrawn if it changes.
 */
interface MomentImageProps {
  snapshot: MomentSnapshot;
  capture: (options: SkyCaptureOptions) => SkyCapture | null;
  link: string;
  controlsTarget?: HTMLElement | null;
  initialStyle?: 'moon';
}

export default function MomentImage(props: MomentImageProps) {
  const { m } = useI18n();
  const { messages: moment, failed, retry } = useI18nNamespace('moment');
  if (!moment) {
    return (
      <section className="moment-image" style={{ fontFamily: FONT }}>
        <div className="moment-preview-slot" aria-busy={!failed}>
          <div className="moment-preview-transition" role="status">
            {!failed && <span className="moment-preview-orbit" aria-hidden="true" />}
            {failed ? m.notices['language-unavailable'] : m.document.loading}
            {failed && (
              <button type="button" className="secondary-button" onClick={retry}>
                {m.objects.tryAgain}
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }
  return <MomentImageContent {...props} moment={moment} />;
}

function MomentImageContent({
  snapshot,
  capture,
  link,
  controlsTarget,
  initialStyle,
  moment,
}: MomentImageProps & { moment: MomentMessages }) {
  const i18n = useI18n();
  const { m } = i18n;
  const copy = moment.postcard;
  const moonCopy = moment.moon;
  const place = keepsakePlaceLabel(snapshot.location, i18n, copy.devicePlace).name;
  const [style, setStyle] = useState<ImageStyle>(initialStyle ?? 'realistic');
  const [moonSettings, setMoonSettings] = useState<MoonPortraitSettings>({
    orientation: 'observer',
    background: 'transparent',
    earthshine: true,
  });
  const [resolution, setResolution] = useState(1024);
  const [renderSize, setRenderSize] = useState(512);
  const [illustrationLabels, setIllustrationLabels] = useState(false);
  const [retry, setRetry] = useState(0);
  const postcard = style === 'realistic' || style === 'illustrated';
  const nocturneOffered = nocturneAvailable(snapshot.sky.sunAltitude);
  const [chosenPainting, setPainting] = useState<IllustrationStyle>('watercolor');
  // The nocturne is only an illustrated scene, and only at twilight and night.
  const painting: IllustrationStyle =
    style === 'illustrated' && nocturneOffered ? chosenPainting : 'watercolor';
  const [horizon, setHorizon] = useState<HorizonVariant>('ridge');
  const [clearSkyImage, setClearSkyImage] = useState(true);
  const [framing, setFraming] = useState<MomentFraming>('auto');
  const imageSnapshot = useMemo(() => {
    const framed = frameMoment(momentImageSnapshot(snapshot, clearSkyImage), framing, {
      land: style === 'illustrated',
      milkyWay: painting !== 'nocturne',
    });
    return style === 'illustrated'
      ? { ...framed, layers: { ...framed.layers, labels: illustrationLabels } }
      : framed;
  }, [snapshot, clearSkyImage, framing, style, painting, illustrationLabels]);
  const [image, setImage] = useState<PreviewImage | null>(null);
  const [pendingImage, setPendingImage] = useState<PreviewImage | null>(null);
  const [status, setStatus] = useState<'drawing' | 'failed' | 'ready'>('drawing');
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);
  const request = useRef(0);
  const pendingPreview = useRef<PreviewImage | null>(null);
  const latest = useRef(capture);
  latest.current = capture;
  // The moment's own civil date, as printed on the image, not the UTC one.
  const date = getZonedParts(snapshot.instant, snapshot.location.timezone).date;
  const filename =
    style === 'moon' ? `elsewhere-moon-${date}-${renderSize}.png` : `elsewhere-sky-${date}.png`;
  const ready = !!image && status === 'ready';
  useEffect(() => {
    // Only the latest request is shown; a slower earlier one is discarded.
    const ticket = ++request.current;
    const controller = new AbortController();
    // A superseded decode must never replace the visible bitmap or leak its object URL.
    pendingPreview.current?.output.release();
    pendingPreview.current = null;
    setPendingImage(null);
    setDeliveryNotice(null);
    // Keep the previous image visible while the selected variant is redrawn.
    setStatus('drawing');
    const artwork =
      // The ridge and the city are painted; the mountains and the cove use artwork.
      style === 'illustrated' && painting === 'watercolor' && (horizon === 'mountains' || horizon === 'sea')
        ? loadLandscapeArt(
            horizon,
            landscapeSeason(imageSnapshot),
            imageSnapshot.sky.sunAltitude,
            imageSnapshot.sky.sun.azimuth,
          )
        : null;
    const draw = async (): Promise<ExportedPng | null> => {
      if (style === 'moon') {
        const { drawMoonCard } = await import('../moment/moonCard');
        if (controller.signal.aborted) return null;
        const canvas = await drawMoonCard({
          snapshot,
          size: renderSize,
          settings: moonSettings,
          i18n,
          moment,
          site: window.location.host,
          signal: controller.signal,
        });
        return exportPaintedCanvasPng(canvas, { filename, requestId: ticket, signal: controller.signal });
      }
      const [, landscapeArt] = await Promise.all([
        labelFontReady(
          place + copy.attribution + copy.clearSkyBadge + m.phases[imageSnapshot.sky.moon.phase],
        ),
        artwork,
      ]);
      if (controller.signal.aborted || ticket !== request.current) return null;
      const frame =
        style === 'realistic'
          ? latest.current({
              ridge: horizon === 'ridge',
              snapshot: imageSnapshot,
              ...(clearSkyImage ? { weather: imageSnapshot.weather } : {}),
            })
          : null;
      if (style === 'realistic' && !frame) return null;
      const canvas = drawPostcard({
        snapshot: imageSnapshot,
        style,
        painting,
        horizon,
        capture: frame,
        landscapeArt,
        i18n,
        moment,
        site: window.location.host,
      });
      return exportPaintedCanvasPng(canvas, { filename, requestId: ticket, signal: controller.signal });
    };
    void draw().then(
      (output) => {
        if (controller.signal.aborted || ticket !== request.current) {
          output?.release();
          return;
        }
        if (!output) return setStatus('failed');
        // Prepare the File before exposing share: navigator.share must run inside a real click.
        const share = pngShareCapability(output);
        const lease = output.objectUrl();
        const candidate: PreviewImage = { output, lease, share };
        pendingPreview.current = candidate;
        // Encoding is not image-ready: the staged <img> must load and decode first.
        setPendingImage(candidate);
      },
      () => {
        if (!controller.signal.aborted && ticket === request.current) setStatus('failed');
      },
    );
    return () => controller.abort();
  }, [
    snapshot,
    imageSnapshot,
    style,
    painting,
    horizon,
    clearSkyImage,
    framing,
    i18n,
    m,
    moment,
    copy,
    place,
    moonSettings,
    renderSize,
    filename,
    retry,
  ]);
  useEffect(
    () => () => {
      request.current++;
      pendingPreview.current?.output.release();
      pendingPreview.current = null;
    },
    [],
  );
  // The previous bitmap and its Blob/URL leases are released after React commits its replacement.
  useEffect(
    () => () => {
      image?.output.release();
    },
    [image],
  );

  const finishPending = (candidate: PreviewImage, ok: boolean) => {
    if (pendingPreview.current !== candidate) return;
    pendingPreview.current = null;
    setPendingImage(null);
    setStatus(ok ? 'ready' : 'failed');
    if (ok) setImage(candidate);
    else candidate.output.release();
  };
  const showPending = (candidate: PreviewImage, element: HTMLImageElement) => {
    void Promise.resolve()
      .then(() => element.decode?.())
      .then(
        () => finishPending(candidate, true),
        () => finishPending(candidate, false),
      );
  };

  const exportable = ready && image && (style !== 'moon' || renderSize === resolution) ? image : null;
  const canSend = exportable?.share === 'files';
  const save = () => {
    if (!exportable) return;
    try {
      const result = downloadPng(exportable.output);
      setDeliveryNotice(result.status === 'download-requested' ? copy.downloadRequested : copy.imageOpened);
    } catch {
      setDeliveryNotice(copy.downloadError);
    }
  };
  const send = () => {
    if (!exportable || exportable.share !== 'files') return;
    const ticket = request.current;
    setDeliveryNotice(null);
    try {
      void sharePng(exportable.output, { text: link }).then(
        (result) => {
          if (ticket === request.current && result === 'shared') setDeliveryNotice(copy.shareCompleted);
        },
        () => {
          if (ticket === request.current) setDeliveryNotice(copy.shareError);
        },
      );
    } catch {
      if (ticket === request.current) setDeliveryNotice(copy.shareError);
    }
  };
  const changeMoon = (settings: Partial<MoonPortraitSettings>) => {
    request.current++;
    setStatus('drawing');
    setRenderSize(512);
    setMoonSettings((previous) => ({ ...previous, ...settings }));
  };
  const controls = (
    <div className="moment-image-controls" style={{ fontFamily: FONT }}>
      <h3 id="moment-title">{copy.section}</h3>
      {postcard && (
        <label className="moment-clear-sky">
          <input
            type="checkbox"
            checked={clearSkyImage}
            onChange={(event) => {
              setStatus('drawing');
              setClearSkyImage(event.target.checked);
            }}
          />
          {copy.clearSkyImage}
        </label>
      )}
      <div className="moment-options">
        <div role="group" aria-label={copy.style} className="segmented moment-types">
          {IMAGE_STYLES.map((value) => (
            <button
              key={value}
              aria-pressed={style === value}
              onClick={() => {
                if (style === value) return;
                request.current++;
                setStatus('drawing');
                setRenderSize(512);
                setStyle(value);
              }}
            >
              {value === 'moon' ? moonCopy.moonStyle : copy.styles[value]}
            </button>
          ))}
        </div>
        {postcard && (
          <div role="group" aria-label={copy.framing} className="segmented">
            {(['auto', 'current'] as const).map((value) => (
              <button
                key={value}
                aria-pressed={framing === value}
                onClick={() => {
                  if (framing !== value) setStatus('drawing');
                  setFraming(value);
                }}
              >
                {value === 'auto' ? copy.autoFraming : copy.currentFraming}
              </button>
            ))}
          </div>
        )}
        {postcard && (
          // The illustrated scenes: the four watercolour horizons, and the nocturne's lamplit town.
          <div
            role="group"
            aria-label={copy.horizon}
            className={style === 'illustrated' ? 'segmented five' : 'segmented four'}
          >
            {HORIZON_VARIANTS.map((value) => (
              <button
                key={value}
                aria-pressed={horizon === value && painting === 'watercolor'}
                onClick={() => {
                  if (horizon !== value || painting !== 'watercolor') setStatus('drawing');
                  setHorizon(value);
                  setPainting('watercolor');
                }}
              >
                {copy.horizons[value]}
              </button>
            ))}
            {style === 'illustrated' && (
              <button
                aria-pressed={painting === 'nocturne'}
                disabled={!nocturneOffered}
                onClick={() => {
                  if (painting !== 'nocturne') setStatus('drawing');
                  setPainting('nocturne');
                }}
              >
                {copy.nocturne}
              </button>
            )}
          </div>
        )}
        {style === 'illustrated' && !nocturneOffered && (
          <p className="moment-style-note">{copy.nocturneDaylight}</p>
        )}
        {style === 'illustrated' && (
          <label className="moment-field">
            <input
              type="checkbox"
              checked={illustrationLabels}
              onChange={(event) => {
                request.current++;
                setStatus('drawing');
                setIllustrationLabels(event.target.checked);
              }}
            />
            {m.settings.layerNames.labels}
          </label>
        )}
        {style === 'moon' && (
          <>
            <label className="moment-field">
              {moonCopy.orientation}
              <select
                value={moonSettings.orientation}
                onChange={(event) =>
                  changeMoon({ orientation: event.target.value as MoonPortraitSettings['orientation'] })
                }
              >
                <option value="observer">{moonCopy.observer}</option>
                <option value="north-up">{moonCopy.northUp}</option>
              </select>
            </label>
            <label className="moment-field">
              {moonCopy.background}
              <select
                value={moonSettings.background}
                onChange={(event) =>
                  changeMoon({ background: event.target.value as MoonPortraitSettings['background'] })
                }
              >
                <option value="transparent">{moonCopy.transparent}</option>
                <option value="dark">{moonCopy.dark}</option>
                <option value="light">{moonCopy.light}</option>
              </select>
            </label>
            <label className="moment-field">
              <input
                type="checkbox"
                checked={moonSettings.earthshine}
                onChange={(event) => changeMoon({ earthshine: event.target.checked })}
              />
              {moonCopy.earthshine}
            </label>
            <label className="moment-field">
              {moonCopy.resolution}
              <select
                value={resolution}
                onChange={(event) => {
                  if (renderSize !== 512) {
                    request.current++;
                    setStatus('drawing');
                    setRenderSize(512);
                  }
                  setResolution(Number(event.target.value));
                }}
              >
                {[1024, 2048, 4096].map((size) => (
                  <option key={size} value={size}>
                    {moonCardWidth(size)} × {size}
                  </option>
                ))}
              </select>
            </label>
            <small className="muted moment-types">{moonCopy.credit}</small>
          </>
        )}
      </div>
      <div className="moment-actions">
        {status === 'failed' && (
          <button className="secondary-button" onClick={() => setRetry((value) => value + 1)}>
            {moonCopy.retry}
          </button>
        )}
        {style === 'moon' && !exportable && status !== 'failed' && (
          <button
            className="secondary-button"
            disabled={!ready}
            onClick={() => {
              request.current++;
              setStatus('drawing');
              setRenderSize(resolution);
            }}
          >
            {moonCopy.prepare}
          </button>
        )}
        {exportable && (
          <a
            className="secondary-button"
            href={exportable.lease.url}
            download={exportable.output.filename}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
                return;
              }
              event.preventDefault();
              save();
            }}
          >
            <span className="moment-download-icon" aria-hidden="true" />
            {copy.save}
          </a>
        )}
        {canSend && (
          <button className="secondary-button" onClick={send}>
            <Share2 size={17} />
            {copy.send}
          </button>
        )}
      </div>
      {deliveryNotice && (
        <p className="moment-delivery-status" role="status" aria-live="polite">
          {deliveryNotice}
        </p>
      )}
    </div>
  );
  return (
    <section className="moment-image" aria-labelledby="moment-title" style={{ fontFamily: FONT }}>
      {controlsTarget ? createPortal(controls, controlsTarget) : controls}
      <div className="moment-preview-slot" aria-busy={status === 'drawing'}>
        {image && (
          <img
            className="moment-preview"
            src={image.lease.url}
            alt={
              style === 'moon'
                ? moonCopy.moon + ' · ' + m.phases[snapshot.sky.moon.phase] + ' · ' + place
                : copy.alt({ place })
            }
            aria-hidden={!ready}
          />
        )}
        {pendingImage && (
          <img
            className="moment-preview-staged"
            src={pendingImage.lease.url}
            alt=""
            aria-hidden="true"
            onLoad={(event) => showPending(pendingImage, event.currentTarget)}
            onError={() => finishPending(pendingImage, false)}
          />
        )}
        {!ready && (
          <div className="moment-preview-transition" role="status">
            <span className="moment-preview-orbit" aria-hidden="true" />
            {status === 'failed' ? copy.failed : copy.drawing}
          </div>
        )}
      </div>
    </section>
  );
}
