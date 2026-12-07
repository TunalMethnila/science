import { useEffect, useRef, useState } from 'react';
import { CLUB_ASSETS } from '../data/seedData';

/**
 * Full-viewport background animation showcasing the club crest screensaver video
 * seamlessly blended onto deep-space obsidian with high text contrast.
 */
export function BackgroundAnimation() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPlayback = () => {
      setPrefersReducedMotion(mediaQuery.matches);
      const video = videoRef.current;
      if (!video) return;

      if (mediaQuery.matches) {
        video.pause();
      } else {
        video.muted = true;
        video.play().catch(() => {});
      }
    };

    syncPlayback();
    mediaQuery.addEventListener('change', syncPlayback);
    return () => mediaQuery.removeEventListener('change', syncPlayback);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden bg-[#070A11] pointer-events-none"
    >
      {/* Subtle deep-space ambient cyan illumination */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_45%,rgba(6,182,212,0.12),rgba(7,10,17,0)_72%)]" />

      {/* Centered uncropped club crest animation blended seamlessly via screen mode */}
      {!videoFailed && (
        <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-10">
          <video
            ref={videoRef}
            src={CLUB_ASSETS.backgroundVideoUrl}
            autoPlay={!prefersReducedMotion}
            loop
            muted
            playsInline
            preload="auto"
            onError={() => setVideoFailed(true)}
            onCanPlay={() => {
              if (!prefersReducedMotion && videoRef.current?.paused) {
                videoRef.current.play().catch(() => {});
              }
            }}
            className="h-full w-full max-w-5xl object-contain mix-blend-screen opacity-40 brightness-110 contrast-110 [mask-image:radial-gradient(ellipse_at_center,black_55%,transparent_92%)]"
          />
        </div>
      )}

      {/* Gentle readability gradient preserving bright hero headline contrast */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#070A11]/55 via-transparent to-[#070A11]/75" />
    </div>
  );
}
