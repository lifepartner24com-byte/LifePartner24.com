"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export interface LightboxImage {
  src: string;
  alt?: string;
  caption?: string;
}

function PhotoLightboxModal({
  images,
  startIndex,
  onClose,
}: {
  images: LightboxImage[];
  startIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, startIndex), Math.max(0, images.length - 1)),
  );

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight" && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
      } else if (e.key === "ArrowLeft" && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [images.length, onClose]);

  const current = images[index] ?? images[0];
  if (!current || typeof document === "undefined") return null;

  const hasMultiple = images.length > 1;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.alt || "Image preview"}
      onClick={onClose}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm sm:p-10"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close image preview"
        className="fixed top-5 right-5 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white shadow-lg transition hover:border-white/60 hover:bg-black/90"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>

      {hasMultiple ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIndex((i) => (i - 1 + images.length) % images.length);
          }}
          aria-label="Previous photo"
          className="fixed top-1/2 left-4 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white shadow-lg transition hover:border-white/60 hover:bg-black/90 sm:left-6"
        >
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
      ) : null}

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[85vh] max-w-[min(680px,88vw)] flex-col items-center justify-center gap-3"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={current.src}
          alt={current.alt || "Enlarged photo"}
          className="max-h-[74vh] max-w-[min(640px,85vw)] rounded-2xl border border-white/15 bg-black/40 object-contain shadow-2xl"
        />

        {(current.caption || hasMultiple) ? (
          <div className="flex items-center gap-3 rounded-full border border-white/15 bg-black/70 px-4 py-1.5 text-xs text-white/95 backdrop-blur-md">
            {current.caption ? <span>{current.caption}</span> : null}
            {hasMultiple ? (
              <span className="font-mono text-[11px] text-[#ded1a3]">
                {index + 1} / {images.length}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {hasMultiple ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIndex((i) => (i + 1) % images.length);
          }}
          aria-label="Next photo"
          className="fixed top-1/2 right-4 z-20 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/70 text-white shadow-lg transition hover:border-white/60 hover:bg-black/90 sm:right-6"
        >
          <ChevronRight className="h-6 w-6" aria-hidden="true" />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}

export function PhotoLightbox({
  images,
  initialIndex,
  onClose,
}: {
  images: LightboxImage[];
  initialIndex: number | null;
  onClose: () => void;
}) {
  if (initialIndex === null || images.length === 0) return null;
  return (
    <PhotoLightboxModal
      key={`${initialIndex}-${images[0]?.src ?? ""}`}
      images={images}
      startIndex={initialIndex}
      onClose={onClose}
    />
  );
}
