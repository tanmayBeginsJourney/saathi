import { useEffect, useRef, useState } from 'react';
import type { CardOf, Profile } from '../../../shared/types.js';
import { money } from '../../../shared/strings.js';
import { drawPoster } from '../poster';
import { Slip, type Ctx } from './parts';

const NO_PROFILE: Profile = { name: '', town: '', work: '', kind: 'goods' };
const FILE_NAME = 'saathi-poster.png';

export function PosterSlip({ card, ctx, onUndo }: { card: CardOf<'poster'>; ctx: Ctx; onUndo?: () => void }) {
  const { s, lang, profile } = ctx;
  const [url, setUrl] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const png = useRef<Blob | null>(null);
  const shown = useRef<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // Redraw when the content, her photo, her shop details or the language change.
  useEffect(() => {
    let current = true;
    Promise.resolve()
      .then(() => drawPoster(card, profile ?? NO_PROFILE, lang, photo))
      .then((blob) => {
        if (!current) return;
        const next = URL.createObjectURL(blob);
        if (shown.current) URL.revokeObjectURL(shown.current);
        png.current = blob;
        shown.current = next;
        setUrl(next);
        setFailed(false);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [card, photo, lang, profile?.name, profile?.town, profile?.upi]);

  useEffect(
    () => () => {
      if (shown.current) URL.revokeObjectURL(shown.current);
    },
    [],
  );

  const line = [
    card.title,
    card.price !== undefined ? `${money(card.price)}${card.unit ? ` / ${card.unit}` : ''}` : '',
    profile ? [profile.name, profile.town].filter(Boolean).join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const download = () => {
    if (!shown.current) return;
    const a = document.createElement('a');
    a.href = shown.current;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const share = async () => {
    const blob = png.current;
    if (!blob) return;
    // The share sheet reaches WhatsApp on a phone. On a laptop it rarely does, so save the file and open WhatsApp.
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    if (touch && typeof navigator.share === 'function') {
      const file = new File([blob], FILE_NAME, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: line });
          return;
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return;
        }
      }
    }
    download();
    window.open(`https://wa.me/?text=${encodeURIComponent(line)}`, '_blank', 'noopener');
    ctx.note('posterSaved');
  };

  return (
    <Slip
      kind="poster"
      title={card.title}
      meta={card.price !== undefined ? money(card.price) : undefined}
      onUndo={onUndo}
      undoLabel={s.undo}
      actions={
        <>
          <button type="button" className="btn btn--wa" onClick={() => void share()} disabled={!url}>
            {s.sendWa}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => picker.current?.click()}>
            {s.photo}
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setPhoto(file);
              e.target.value = '';
            }}
          />
        </>
      }
    >
      {url ? (
        <img className="poster-preview" src={url} alt={line} />
      ) : failed ? (
        // The picture could not be drawn; her poster's words are still worth showing.
        <ul className="figure-notes">
          {card.lines.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
          {card.lineEn ? <li lang="en">{card.lineEn}</li> : null}
        </ul>
      ) : (
        <p className="slip-empty">{s.posterWait}</p>
      )}
    </Slip>
  );
}
