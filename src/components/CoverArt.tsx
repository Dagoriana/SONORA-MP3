import {Disc3} from 'lucide-react';
import {useState} from 'react';
import {DEFAULT_COVER_URL} from '../utils/format';

interface CoverArtProps {
  src?: string | null;
  alt: string;
  className?: string;
  iconSize?: number;
}

export function CoverArt({
  src,
  alt,
  className = 'w-12 h-12 rounded-none',
  iconSize = 20,
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = !failed && src ? src : DEFAULT_COVER_URL;

  if (failed && resolvedSrc === DEFAULT_COVER_URL) {
    return (
      <div
        className={`flex items-center justify-center bg-[#121212] border border-white/20 text-[#1DB954] shrink-0 overflow-hidden rounded-none ${className}`}
        aria-label={alt}
      >
        <Disc3 size={iconSize} strokeWidth={1.8} />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#121212] shrink-0 rounded-none ${className}`}
    />
  );
}
