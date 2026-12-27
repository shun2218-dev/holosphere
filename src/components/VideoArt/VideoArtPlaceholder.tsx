import { Icon } from '@/components/ui/Icon';

/** The site accent, or the talent's on their page. */
const DEFAULT_ACCENT = 'var(--hs-accent)';

/** What {@link VideoArt} shows when no picture can be loaded: a music note on a gradient. */
export function VideoArtPlaceholder({ accentColor = DEFAULT_ACCENT }: { accentColor?: string }) {
  return (
    <span
      data-testid="video-art-placeholder"
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-center"
      style={{
        background: `linear-gradient(135deg, color-mix(in srgb, ${accentColor} 25%, transparent) 0%, var(--hs-page) 80%)`,
      }}
    >
      <Icon name="music-note" size="xl" className="text-muted" />
    </span>
  );
}
