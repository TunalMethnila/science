import { TouchEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  MapPin,
  Maximize2,
  Megaphone,
  Share2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ClubEvent,
  CompletedProject,
  PageView,
  PastEventHighlight,
} from '../types/club';
import {
  copyTextToClipboard,
  downloadEventIcs,
  formatDisplayDate,
  getRelativeEventHint,
} from '../utils/eventHelpers';

export type EventsFilterMode = 'all' | 'upcoming' | 'past' | 'announcement';

interface EventsSectionsProps {
  events?: ClubEvent[];
  completedProjects?: CompletedProject[];
  pastHighlights?: PastEventHighlight[];
  showUploadedCompleted?: boolean;
  showAnnouncements?: boolean;
  filterMode?: EventsFilterMode;
  searchQuery?: string;
  compactPreview?: boolean;
  onNavigate?: (page: PageView) => void;
  onNotify?: (message: string) => void;
}

interface LightboxPhoto {
  url: string;
  caption?: string;
}

interface LightboxItem {
  title: string;
  subtitle: string;
  photos: LightboxPhoto[];
  index: number;
}

function matchesSearch(query: string, ...fields: (string | undefined)[]): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return fields.some((f) => (f ? f.toLowerCase().includes(q) : false));
}

export function EventsSections({
  events = [],
  completedProjects = [],
  pastHighlights = [],
  showUploadedCompleted = false,
  showAnnouncements = false,
  filterMode = 'all',
  searchQuery = '',
  compactPreview = false,
  onNavigate,
  onNotify,
}: EventsSectionsProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const touchStartX = useRef<number | null>(null);

  const normalizedQuery = searchQuery.trim();
  const isFiltering = Boolean(normalizedQuery) || filterMode !== 'all';

  const allUpcoming = events.filter(
    (e) =>
      e.category === 'upcoming' &&
      matchesSearch(normalizedQuery, e.title, e.place, e.description, e.date),
  );
  const allPastEvents = events.filter(
    (e) =>
      e.category === 'past' &&
      matchesSearch(normalizedQuery, e.title, e.place, e.description, e.date),
  );
  const allHighlights = pastHighlights.filter((item) =>
    matchesSearch(
      normalizedQuery,
      item.title,
      item.place,
      item.description,
      item.date,
      item.slotLabel,
    ),
  );
  const allGalleries = completedProjects.filter(
    (p) =>
      p.photos.length > 0 &&
      matchesSearch(normalizedQuery, p.name, p.summary, p.date),
  );
  const allAnnouncements = events.filter(
    (e) =>
      e.category === 'announcement' &&
      e.status !== 'cancelled' &&
      matchesSearch(normalizedQuery, e.title, e.place, e.description, e.date),
  );

  const displayHighlights = compactPreview
    ? allHighlights.slice(0, 3)
    : allHighlights;
  const displayPastEvents = compactPreview
    ? allPastEvents.slice(0, 2)
    : allPastEvents;
  const displayGalleries = compactPreview
    ? allGalleries.slice(0, 3)
    : allGalleries;
  const displayUpcoming = compactPreview ? allUpcoming.slice(0, 4) : allUpcoming;

  const hasMorePast =
    compactPreview &&
    (allHighlights.length > 3 ||
      allPastEvents.length > 2 ||
      allGalleries.length > 3);
  const hasMoreUpcoming = compactPreview && allUpcoming.length > 4;

  const showPastSection = filterMode === 'all' || filterMode === 'past';
  const showUpcomingSection = filterMode === 'all' || filterMode === 'upcoming';
  const showAnnouncementsSection =
    showAnnouncements &&
    (filterMode === 'announcement' ||
      (filterMode === 'all' && allAnnouncements.length > 0));

  useEffect(() => {
    if (!lightbox) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
      } else if (e.key === 'ArrowRight' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index + 1) % prev.photos.length }
            : null,
        );
      } else if (e.key === 'ArrowLeft' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index:
                  (prev.index - 1 + prev.photos.length) % prev.photos.length,
              }
            : null,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightbox]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || !lightbox || lightbox.photos.length < 2) {
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 42) return;
    setLightbox((prev) => {
      if (!prev) return null;
      const nextIndex =
        delta < 0
          ? (prev.index + 1) % prev.photos.length
          : (prev.index - 1 + prev.photos.length) % prev.photos.length;
      return { ...prev, index: nextIndex };
    });
  };

  const handleAddCalendar = (ev: ClubEvent) => {
    const ok = downloadEventIcs(ev);
    if (ok) {
      onNotify?.(`Calendar invite saved for "${ev.title}".`);
    } else {
      onNotify?.('Unable to export calendar invite for this date.');
    }
  };

  const handleShareEvent = async (ev: ClubEvent) => {
    const summary = `${ev.title} — ${formatDisplayDate(ev.date)}${ev.place ? ` · ${ev.place}` : ''}`;
    const shareUrl = `${window.location.origin}${window.location.pathname}#events`;
    const copied = await copyTextToClipboard(`${summary}\n${shareUrl}`);
    onNotify?.(
      copied
        ? 'Event details copied to clipboard.'
        : 'Could not copy event details.',
    );
  };

  const currentLightboxPhoto = lightbox
    ? lightbox.photos[lightbox.index]
    : null;

  return (
    <div className="space-y-16">
      {/* Section: Announcements (Events page) */}
      {showAnnouncementsSection && (
        <section aria-labelledby="events-announcements-heading">
          <div className="mb-5">
            <h2
              id="events-announcements-heading"
              className="font-display text-2xl font-semibold text-slate-50"
            >
              Announcements
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Latest notices and updates from club leadership.
            </p>
          </div>

          {allAnnouncements.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-[#101520] px-6 py-8 text-sm text-slate-400">
              {normalizedQuery
                ? 'No announcements match your search.'
                : 'No active announcements right now.'}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {allAnnouncements.map((item) => (
                <article
                  key={item.id}
                  className="rounded-lg border border-slate-800 bg-[#101520] p-5 flex items-start gap-3.5"
                >
                  <Megaphone
                    className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-medium text-cyan-300">Notice</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDisplayDate(item.date)}
                      </span>
                      {item.place && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.place}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Section: Events we have done */}
      {showPastSection && (
        <section
          aria-labelledby="events-done-heading"
          className={
            compactPreview || showAnnouncementsSection
              ? 'border-t border-slate-800/80 pt-14'
              : ''
          }
        >
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2
                id="events-done-heading"
                className="font-display text-2xl sm:text-3xl font-semibold text-slate-50"
              >
                Events we have done
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Highlights and photo archives from past club activities.
              </p>
            </div>
            {hasMorePast && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <span>View full archive</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {displayHighlights.length > 0 && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {displayHighlights.map((item) => {
                const allPhotos = [
                  ...(item.imageUrl ? [item.imageUrl] : []),
                  ...(item.galleryImages ?? []),
                ].filter(Boolean);
                const coverPhoto = allPhotos[0] || '';
                const hasImage = Boolean(coverPhoto) && !failedImages[item.id];
                return (
                  <article
                    key={item.id}
                    className="group flex flex-col overflow-hidden rounded-lg border border-slate-800 bg-[#101520] transition-colors duration-150 hover:border-slate-700"
                  >
                    <button
                      type="button"
                      disabled={!hasImage}
                      onClick={() =>
                        hasImage &&
                        setLightbox({
                          title: item.title,
                          subtitle: `${item.slotLabel} · ${formatDisplayDate(item.date)}`,
                          photos: allPhotos.map((url) => ({ url })),
                          index: 0,
                        })
                      }
                      className="relative aspect-[4/3] w-full overflow-hidden border-b border-slate-800 bg-[#0C1019] text-left disabled:cursor-default"
                    >
                      {hasImage ? (
                        <>
                          <img
                            src={coverPhoto}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [item.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute right-2.5 bottom-2.5 flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-black/60 text-slate-200 opacity-0 transition-opacity group-hover:opacity-100"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </span>
                        </>
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
                          <ImageIcon
                            className="h-6 w-6 text-slate-500"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-medium text-slate-400">
                            {item.slotLabel}
                          </span>
                        </div>
                      )}
                    </button>

                    <div className="p-5 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                        <span className="text-cyan-400 font-sans font-medium">
                          {item.slotLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDisplayDate(item.date)}</span>
                        {item.place && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans truncate">
                              {item.place}
                            </span>
                          </>
                        )}
                        {allPhotos.length > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans text-slate-300">
                              {allPhotos.length} photos
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-100 group-hover:text-white transition-colors">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Additional Published Past Events */}
          {displayPastEvents.length > 0 && (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
              {displayPastEvents.map((ev) => (
                <article
                  key={ev.id}
                  className="rounded-lg border border-slate-800 bg-[#101520] overflow-hidden"
                >
                  {ev.imageUrl && !failedImages[ev.id] && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          title: ev.title,
                          subtitle: `${formatDisplayDate(ev.date)} · ${ev.place}`,
                          photos: [{ url: ev.imageUrl! }],
                          index: 0,
                        })
                      }
                      className="relative aspect-[16/9] w-full overflow-hidden border-b border-slate-800 bg-[#0C1019]"
                    >
                      <img
                        src={ev.imageUrl}
                        alt={ev.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [ev.id]: true,
                          }))
                        }
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )}
                  <div className="p-5 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
                      <span className="text-cyan-400">
                        {formatDisplayDate(ev.date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">{ev.place}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans text-emerald-400 capitalize">
                        {ev.status}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-100">
                      {ev.title}
                    </h3>
                    {ev.description && (
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {ev.description}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {displayHighlights.length === 0 &&
            displayPastEvents.length === 0 &&
            !(showUploadedCompleted && displayGalleries.length > 0) && (
              <div className="rounded-lg border border-slate-800 bg-[#101520] px-6 py-8 text-sm text-slate-400">
                {isFiltering && normalizedQuery
                  ? 'No past events or galleries match your search.'
                  : 'Past event highlights will appear here once published by club leadership.'}
              </div>
            )}

          {/* Uploaded Completed Project Galleries from Internal Dashboard */}
          {showUploadedCompleted && displayGalleries.length > 0 && (
            <div className="mt-10 border-t border-slate-800/80 pt-8">
              <h3 className="text-lg font-semibold text-slate-100 mb-5">
                Project Galleries
              </h3>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {displayGalleries.map((project) => (
                  <article
                    key={project.id}
                    className="group overflow-hidden rounded-lg border border-slate-800 bg-[#101520] transition-colors duration-150 hover:border-slate-700"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          title: project.name,
                          subtitle: formatDisplayDate(project.date),
                          photos: project.photos.map((p) => ({
                            url: p.dataUrl,
                            caption: p.caption,
                          })),
                          index: 0,
                        })
                      }
                      className="relative aspect-[4/3] w-full overflow-hidden border-b border-slate-800 bg-[#0C1019]"
                    >
                      <img
                        src={project.photos[0].dataUrl}
                        alt={project.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-2.5 bottom-2.5 flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-black/60 text-slate-200 opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </span>
                    </button>
                    <div className="p-4 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs text-slate-400">
                        <span className="font-mono tabular-nums text-cyan-400">
                          {formatDisplayDate(project.date)}
                        </span>
                        <span className="tabular-nums">
                          {project.photos.length}{' '}
                          {project.photos.length === 1 ? 'photo' : 'photos'}
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-slate-100 truncate">
                        {project.name}
                      </h4>
                      {project.summary && (
                        <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                          {project.summary}
                        </p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section: What's coming */}
      {showUpcomingSection && (
        <section
          aria-labelledby="what-coming-heading"
          className={
            compactPreview || showPastSection || showAnnouncementsSection
              ? 'border-t border-slate-800/80 pt-14'
              : ''
          }
        >
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <h2
                id="what-coming-heading"
                className="font-display text-2xl sm:text-3xl font-semibold text-slate-50"
              >
                What&apos;s coming
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Upcoming workshops, exhibitions, and club sessions.
              </p>
            </div>
            {onNavigate && (
              <div className="flex items-center gap-5 self-start sm:self-auto">
                {hasMoreUpcoming && (
                  <button
                    type="button"
                    onClick={() => onNavigate('events')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>All {allUpcoming.length} upcoming</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Register for Sessions</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#101520]">
            {displayUpcoming.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-400">
                {isFiltering && normalizedQuery
                  ? 'No upcoming events match your search.'
                  : 'No upcoming events scheduled right now. Check back soon.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {displayUpcoming.map((ev) => {
                  const countdown =
                    ev.status === 'scheduled'
                      ? getRelativeEventHint(ev.date)
                      : null;
                  return (
                    <div
                      key={ev.id}
                      className="grid grid-cols-1 gap-3 px-6 py-5 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-3 space-y-0.5 text-xs font-mono tabular-nums">
                        <div className="flex items-center gap-2 text-cyan-400">
                          <Calendar
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{formatDisplayDate(ev.date)}</span>
                        </div>
                        {countdown && (
                          <p className="pl-5.5 font-sans text-[11px] text-slate-400">
                            {countdown}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-6 space-y-1 min-w-0">
                        <h3 className="text-base font-semibold text-slate-100">
                          {ev.title}
                        </h3>
                        {ev.description && (
                          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                            {ev.description}
                          </p>
                        )}
                        <p className="inline-flex items-center gap-1.5 text-xs text-slate-400 pt-0.5">
                          <MapPin
                            className="h-3.5 w-3.5 text-slate-500"
                            aria-hidden="true"
                          />
                          <span>{ev.place}</span>
                        </p>
                      </div>

                      <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-2">
                        <span
                          className={`text-xs font-medium capitalize ${
                            ev.status === 'cancelled'
                              ? 'text-rose-400'
                              : ev.status === 'completed'
                                ? 'text-emerald-400'
                                : 'text-slate-300'
                          }`}
                        >
                          {ev.status}
                        </span>
                        {ev.status === 'scheduled' && (
                          <div className="flex items-center gap-1.5 ml-2">
                            <button
                              type="button"
                              onClick={() => handleAddCalendar(ev)}
                              title="Add to calendar (.ics)"
                              aria-label={`Add ${ev.title} to calendar`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-800 bg-[#0A0D14] text-slate-300 hover:border-slate-600 hover:text-cyan-300 transition-colors"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleShareEvent(ev)}
                              title="Copy event details"
                              aria-label={`Copy details for ${ev.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-800 bg-[#0A0D14] text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Photo Lightbox Modal */}
      <AnimatePresence>
        {lightbox && currentLightboxPhoto && (
          <motion.div
            key="event-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              aria-hidden="true"
              onClick={() => setLightbox(null)}
              className="fixed inset-0 bg-black/85 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-3xl overflow-hidden rounded-lg border border-slate-700 bg-[#101520] p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-mono text-xs tabular-nums text-cyan-400">
                    {lightbox.subtitle}
                    {lightbox.photos.length > 1
                      ? ` · Photo ${lightbox.index + 1} of ${lightbox.photos.length}`
                      : ''}
                  </p>
                  <h3 className="text-lg font-semibold text-slate-100 truncate">
                    {lightbox.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={currentLightboxPhoto.url}
                    download={`${lightbox.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'photo'}-${lightbox.index + 1}.jpg`}
                    aria-label="Download photo"
                    title="Download photo"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white transition-colors"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightbox(null)}
                    aria-label="Close photo preview"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="relative overflow-hidden rounded-md border border-slate-800 bg-[#0A0D14] select-none"
              >
                <img
                  src={currentLightboxPhoto.url}
                  alt={
                    currentLightboxPhoto.caption ||
                    `${lightbox.title} (${lightbox.index + 1})`
                  }
                  referrerPolicy="no-referrer"
                  className="max-h-[62vh] w-full object-contain"
                />
                {lightbox.photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) =>
                          prev
                            ? {
                                ...prev,
                                index:
                                  (prev.index - 1 + prev.photos.length) %
                                  prev.photos.length,
                              }
                            : null,
                        )
                      }
                      aria-label="Previous photo"
                      className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-black/70 text-slate-100 hover:bg-black/90"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox((prev) =>
                          prev
                            ? {
                                ...prev,
                                index: (prev.index + 1) % prev.photos.length,
                              }
                            : null,
                        )
                      }
                      aria-label="Next photo"
                      className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-black/70 text-slate-100 hover:bg-black/90"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>

              {currentLightboxPhoto.caption && (
                <p className="text-xs text-slate-300 leading-relaxed">
                  {currentLightboxPhoto.caption}
                </p>
              )}

              {lightbox.photos.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
                  {lightbox.photos.map((ph, idx) => (
                    <button
                      key={`${ph.url.slice(0, 24)}-${idx}`}
                      type="button"
                      onClick={() =>
                        setLightbox((prev) =>
                          prev ? { ...prev, index: idx } : null,
                        )
                      }
                      aria-label={`View photo ${idx + 1}`}
                      className={`h-12 w-16 shrink-0 overflow-hidden rounded border transition-opacity ${
                        idx === lightbox.index
                          ? 'border-cyan-400 opacity-100'
                          : 'border-slate-800 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <img
                        src={ph.url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
