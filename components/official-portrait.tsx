'use client';
import { useEffect, useRef, useState } from 'react';
import type { Official } from '@/lib/model';
import { defaultPhotoCrop } from '@/lib/portrait-shape';

export function Portrait({
  official,
  className = '',
}: {
  official: Pick<Official, 'name' | 'photo' | 'photoCrop'> & { vacant?: boolean };
  className?: string;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const failed = failedPhoto === official.photo;
  useEffect(() => {
    // A server-rendered image can fail before React attaches its error handler.
    const image = imageRef.current;
    if (official.photo && image?.complete && !image.naturalWidth)
      setFailedPhoto(official.photo);
  }, [official.photo]);
  const crop = official.photoCrop || defaultPhotoCrop;
  const position = `${crop.x * 100}% ${crop.y * 100}%`;
  return (
    <span
      className={`official-portrait ${className}`}
      style={{
        height: 'auto',
        aspectRatio: 'var(--official-photo-ratio, 0.8)',
      }}
    >
      {official.photo && !failed ? (
        <img
          ref={imageRef}
          src={official.photo}
          alt={official.name || 'Official portrait'}
          onError={() => setFailedPhoto(official.photo)}
          style={{
            objectPosition: position,
            transform: `scale(${crop.zoom})`,
            transformOrigin: position,
          }}
        />
      ) : official.vacant ? (
        <span className="portrait-initials">Vacant seat</span>
      ) : (
        <span
          className="portrait-placeholder"
          role="img"
          aria-label={`We still need a photo for ${official.name || 'this person'}`}
          title={`We still need a photo for ${official.name || 'this person'}`}
        >
          <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <circle cx="50" cy="32" r="19" />
            <path d="M13 96v-8c0-21 16-35 37-35s37 14 37 35v8Z" />
          </svg>
          <span className="portrait-placeholder-label" aria-hidden="true">Photo needed</span>
        </span>
      )}
    </span>
  );
}
