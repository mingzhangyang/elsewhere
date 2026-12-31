import { forwardRef, lazy, Suspense, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Check, Link2, Sparkles, X } from 'lucide-react';
import type { AppNotice } from '../types';
import type { MomentSnapshot } from '../lib/moment';
import type { SkyCapture, SkyCaptureOptions } from '../renderer/createSkyRenderer';
import { cityLevel, explorationUrl, type Exploration } from '../lib/persistence';
import { isDeviceLocation, isSharedDeviceLocation } from '../lib/locations';
import type { ExplorerMomentHandoff } from '../lib/skyCreatorDraft';
import { useI18n, useI18nNamespace } from '../i18n';
import { objectName } from '../i18n/names';

// Load the image drawing code when the share dialog opens, not on the main exploration screen.
// An interrupted chunk download still leaves the dialog usable.
const MomentImage = lazy(() => import('./MomentImage').catch(() => ({ default: MomentUnavailable })));
export function MomentUnavailable() {
  const { m } = useI18n();
  const { messages: moment } = useI18nNamespace('moment');
  return (
    <div className="moment-preview-slot" aria-busy="false">
      <div className="moment-preview-transition" role="status">
        {moment?.postcard.failed ?? m.notices['language-unavailable']}
      </div>
    </div>
  );
}

export interface ShareRequest {
  /** The exploration as it is on screen, with the place's exact coordinates. */
  exploration: Exploration;
  /** What the keepsake image is drawn from; its subject is the object or pattern the link turns to. */
  snapshot: MomentSnapshot;
  initialStyle?: 'moon';
}
export interface ShareDialogHandle {
  open: (request: ShareRequest) => void;
}

interface Props {
  includesCustomWeather: boolean;
  onNotice: (notice: AppNotice) => void;
  capture: (options: SkyCaptureOptions) => SkyCapture | null;
  /** Opens #create prefilled with the frozen moment shown in this share dialog. */
  onCreateStarMap?: (moment: ExplorerMomentHandoff) => void;
}

const ShareDialog = forwardRef<ShareDialogHandle, Props>(function ShareDialog(
  { includesCustomWeather, onNotice, capture, onCreateStarMap },
  ref,
) {
  const i18n = useI18n();
  const { m } = i18n;
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Codes and objects, not text, so everything follows a language change while the dialog is open.
  const [request, setRequest] = useState<ShareRequest | null>(null);
  const [precise, setPrecise] = useState(false);
  // The link last written to the clipboard: "Copied" shows only while it is the link on screen, so
  // unticking "exact location" after copying never leaves a precise link looking like the rounded one.
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [controlsTarget, setControlsTarget] = useState<HTMLDivElement | null>(null);
  // Load the moment/share copy chunk only when the user actually opens the dialog.
  const {
    messages: moment,
    failed: copyFailed,
    retry: retryCopy,
  } = useI18nNamespace('moment', request !== null);
  useImperativeHandle(
    ref,
    () => ({
      open: (next) => {
        setRequest(next);
        setPrecise(false);
        setCopiedLink(null);
        dialog.current?.showModal();
      },
    }),
    [],
  );
  const location = request?.exploration.location;
  const device = !!location && isDeviceLocation(location);
  const received = !!location && isSharedDeviceLocation(location);
  // A device location is shared at city level unless the person ticks the box (principle 4).
  const shared = useMemo(
    () =>
      request && {
        ...request.exploration,
        location: precise ? request.exploration.location : cityLevel(request.exploration.location),
      },
    [request, precise],
  );
  const link = shared ? explorationUrl(shared) : '';
  const subject = request?.snapshot.subject;
  const subjectName =
    subject?.kind === 'object'
      ? objectName(subject.object, i18n)
      : subject
        ? m.patterns[subject.id]
        : undefined;
  const copied = !!link && copiedLink === link;
  const copy = async () => {
    const text = link;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(text);
    } catch {
      input.current?.select();
      onNotice({ code: 'copy-manually' });
    }
  };
  return (
    <dialog
      ref={dialog}
      className="share-dialog"
      aria-labelledby={request ? 'share-title' : undefined}
      onClose={() => setRequest(null)}
    >
      {request && !moment && (
        <>
          <div className="dialog-heading">
            <div>
              <h2 id="share-title">{m.controls.share}</h2>
            </div>
            <button
              className="icon-button"
              aria-label={m.inspector.close}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <div className="moment-preview-slot" aria-busy={!copyFailed}>
            <div className="moment-preview-transition" role="status">
              {!copyFailed && <span className="moment-preview-orbit" aria-hidden="true" />}
              {copyFailed ? m.notices['language-unavailable'] : m.document.loading}
              {copyFailed && (
                <button type="button" className="secondary-button" onClick={retryCopy}>
                  {m.objects.tryAgain}
                </button>
              )}
            </div>
          </div>
        </>
      )}
      {request && moment && (
        <>
          <div className="dialog-heading">
            <div>
              <p className="eyebrow">{moment.share.eyebrow}</p>
              <h2 id="share-title">{moment.share.title}</h2>
            </div>
            <button
              className="icon-button"
              aria-label={moment.share.close}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <div className="share-layout">
            <section className="share-link-panel" aria-label={moment.share.field}>
              <div ref={setControlsTarget} className="share-image-controls" />
              <div className="share-link-block">
                <div className="share-link-row">
                  <label className="share-field">
                    <span>{moment.share.field}</span>
                    <input ref={input} readOnly value={link} onFocus={(e) => e.target.select()} />
                  </label>
                  <button className="secondary-button" onClick={copy}>
                    {copied ? <Check size={17} /> : <Link2 size={17} />}
                    {copied ? moment.share.copied : moment.share.copy}
                  </button>
                </div>
                <p className="share-description">
                  {moment.postcard.sentences([
                    moment.share.includes({ focus: subjectName, customWeather: includesCustomWeather }),
                    ...(subjectName ? [moment.share.arrival({ subject: subjectName })] : []),
                  ])}
                </p>
                {device && shared && (
                  <div className="share-location-settings">
                    <p className="privacy-note">
                      {precise
                        ? moment.share.device({
                            latitude: shared.location.latitude,
                            longitude: shared.location.longitude,
                            received,
                          })
                        : moment.share.deviceRounded({
                            latitude: shared.location.latitude,
                            longitude: shared.location.longitude,
                            received,
                          })}
                    </p>
                    <label className="share-precise">
                      <input
                        type="checkbox"
                        checked={precise}
                        onChange={(event) => setPrecise(event.target.checked)}
                      />
                      {received ? moment.share.preciseReceived : moment.share.precise}
                    </label>
                  </div>
                )}
              </div>
              {onCreateStarMap && (
                <div className="share-creator-handoff">
                  <p className="muted">{moment.share.starMapNote}</p>
                  <button
                    type="button"
                    className="secondary-button full"
                    onClick={() => {
                      const handoff: ExplorerMomentHandoff = {
                        location: request.exploration.location,
                        instant: new Date(request.exploration.instant),
                      };
                      dialog.current?.close();
                      onCreateStarMap(handoff);
                    }}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    {moment.share.starMapAction}
                  </button>
                </div>
              )}
            </section>
            <section className="share-image-panel">
              <Suspense
                fallback={
                  <div className="moment-preview-slot" aria-busy="true">
                    <div className="moment-preview-transition" role="status">
                      <span className="moment-preview-orbit" aria-hidden="true" />
                      {moment.postcard.drawing}
                    </div>
                  </div>
                }
              >
                <MomentImage
                  snapshot={request.snapshot}
                  initialStyle={request.initialStyle}
                  capture={capture}
                  link={link}
                  controlsTarget={controlsTarget}
                />
              </Suspense>
            </section>
          </div>
        </>
      )}
    </dialog>
  );
});
export default ShareDialog;
