import { useEffect, useRef, useState } from "react";
import { Leaf } from "lucide-react";

interface ProductImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  /** Hide the name inside the fallback tile (e.g. category tiles and
   *  gallery thumbs, where the name is already shown next to the tile). */
  showName?: boolean;
}

/**
 * Product photo with a designed fallback AND a loading placeholder. While
 * the photo loads, a pulsing cream tile (with the leaf mark) sits in its
 * place — the page never renders a blank coloured rectangle while an
 * image is in flight (v7: the hero used to flash solid dark green).
 * When there is no image URL, or the image fails to load, the same tile
 * stays as the fallback — an intentional placeholder, never a flat grey
 * box and never an emoji or gradient. The mark scales with the tile
 * (capped), so the same fallback works from a 64px cart thumb up to the
 * full-width detail photo.
 *
 * Default loading is eager, not lazy: the whole catalogue is 10 local
 * photos (~880KB total), and lazy below-fold images stayed on their leaf
 * skeleton in full-page captures — and for a fast-scrolling user — because
 * the browser defers them until scroll proximity. Eager costs one small
 * upfront fetch and guarantees every product photo is really there.
 */
export function ProductImage({ src, alt, className = "", loading = "eager", showName = true }: ProductImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    // Reset for the new src — then immediately honour an image that is
    // ALREADY complete (cached, or localhost-fast): its load event can
    // fire before React attaches onLoad, or before this effect flushes,
    // and the old reset-only effect then clobbered the loaded=true from
    // that early onLoad — leaving a fully-downloaded photo stuck at
    // opacity-0 behind its leaf skeleton forever. That is the v7.7
    // "photos don't load on navigation" bug: SPA navigation reuses
    // cached photos (instant load, race lost), a refresh re-fetches
    // (slow load, race won). complete + naturalWidth > 0 = really
    // loaded; complete + 0 width = broken (a fast 404 beats onError
    // the same way). Without this check there is no second load event
    // to recover from — the photo can never become visible.
    const img = imgRef.current;
    if (img && img.complete) {
      if (img.naturalWidth > 0) {
        setFailed(false);
        setLoaded(true);
      } else {
        setFailed(true);
        setLoaded(false);
      }
    } else {
      setFailed(false);
      setLoaded(false);
    }
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 overflow-hidden bg-cream px-2 py-2 dark:bg-nightcard ${className}`}
      >
        <span className="grid h-[min(38%,3.5rem)] w-[min(38%,3.5rem)] shrink-0 place-items-center rounded-full bg-ghorange/10 text-ghorange">
          <Leaf className="h-1/2 w-1/2" />
        </span>
        {showName && (
          <span className="line-clamp-2 text-center text-xs font-bold leading-snug text-ink/70 dark:text-paper/70">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex animate-pulse items-center justify-center bg-cream dark:bg-nightcard"
        >
          <span className="grid h-[min(38%,3.5rem)] w-[min(38%,3.5rem)] place-items-center rounded-full bg-ghorange/10 text-ghorange">
            <Leaf className="h-1/2 w-1/2" />
          </span>
        </div>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={loading}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
