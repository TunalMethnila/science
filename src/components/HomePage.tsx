import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarPlus,
  MapPin,
  Megaphone,
} from 'lucide-react';
import { motion } from 'motion/react';
import { CLUB_ASSETS } from '../data/seedData';
import {
  ClubEvent,
  CompletedProject,
  PageView,
  SiteConfig,
} from '../types/club';
import {
  downloadEventIcs,
  formatDisplayDate,
  getRelativeEventHint,
} from '../utils/eventHelpers';
import { EventsSections } from './EventsSections';

interface HomePageProps {
  onNavigate: (page: PageView) => void;
  events: ClubEvent[];
  completedProjects: CompletedProject[];
  siteConfig: SiteConfig;
  onNotify?: (message: string) => void;
}

export function HomePage({
  onNavigate,
  events,
  completedProjects,
  siteConfig,
  onNotify,
}: HomePageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [introImgFailed, setIntroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const upcomingEvents = events.filter(
    (e) => e.category === 'upcoming' && e.status !== 'cancelled',
  );
  const featuredEvent = upcomingEvents[0] ?? null;
  const announcements = events.filter(
    (e) => e.category === 'announcement' && e.status !== 'cancelled',
  );

  const hasHeroPhoto = Boolean(siteConfig.heroImageUrl) && !heroImgFailed;
  const hasIntroPhoto = Boolean(siteConfig.introImageUrl) && !introImgFailed;

  useEffect(() => {
    setHeroImgFailed(false);
  }, [siteConfig.heroImageUrl]);

  useEffect(() => {
    setIntroImgFailed(false);
  }, [siteConfig.introImageUrl]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 space-y-20">
      {/* Editorial Hero */}
      <section aria-labelledby="hero-heading">
        <div
          className={
            hasHeroPhoto
              ? 'grid gap-10 lg:grid-cols-12 lg:items-stretch'
              : 'max-w-3xl'
          }
        >
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className={
              hasHeroPhoto
                ? 'lg:col-span-6 flex flex-col justify-center'
                : 'flex flex-col justify-center'
            }
          >
            <p className="text-xs sm:text-sm font-medium text-cyan-400 mb-3">
              {siteConfig.heroBadge}
            </p>
            <h1
              id="hero-heading"
              className="font-display text-[clamp(2.4rem,4.4vw,3.75rem)] font-semibold leading-[1.06] tracking-tight text-slate-50 text-balance"
            >
              {siteConfig.heroTitle}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-200 leading-relaxed max-w-[54ch]">
              {siteConfig.heroSubtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-2 rounded-md bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-white transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <span>Register for Membership</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-[#101520]/90 px-5 py-2.5 text-sm font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <span>Explore Club Events</span>
              </button>
            </div>

            {featuredEvent && (
              <div className="mt-9 border-t border-slate-800/90 pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-cyan-400">
                    Next Scheduled Event
                    {getRelativeEventHint(featuredEvent.date)
                      ? ` · ${getRelativeEventHint(featuredEvent.date)}`
                      : ''}
                  </p>
                  <p className="font-semibold text-sm sm:text-base text-slate-100">
                    {featuredEvent.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <span>{formatDisplayDate(featuredEvent.date)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-sans">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      <span>{featuredEvent.place}</span>
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const ok = downloadEventIcs(featuredEvent);
                      onNotify?.(
                        ok
                          ? `Calendar invite saved for "${featuredEvent.title}".`
                          : 'Unable to export calendar invite.',
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#101520]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-cyan-300 transition-colors whitespace-nowrap"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Date</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('events')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
                  >
                    <span>Details</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </motion.div>

          {/* Optional Admin-Uploaded Hero Photo */}
          {hasHeroPhoto && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex"
            >
              <figure className="relative flex w-full flex-col overflow-hidden rounded-lg border border-slate-800 bg-[#101520]/90">
                <div className="relative flex-1 min-h-[280px] sm:min-h-[340px] w-full overflow-hidden bg-[#0D111A]">
                  <img
                    src={siteConfig.heroImageUrl}
                    alt={siteConfig.heroTitle}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                </div>
              </figure>
            </motion.div>
          )}
        </div>

        {/* Live Club Announcements (only when published) */}
        {announcements.length > 0 && (
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {announcements.slice(0, 2).map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-800 bg-[#101520]/90 p-5 flex items-start gap-3.5"
              >
                <Megaphone
                  className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-cyan-300">
                      Announcement
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDisplayDate(item.date)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-100">
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Editorial Club Introduction Section with Club Logo on Left */}
      <section
        aria-labelledby="intro-heading"
        className="border-t border-slate-800/80 pt-14"
      >
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-xs font-medium text-cyan-400 mb-1.5">
                Club Overview
              </p>
              <h2
                id="intro-heading"
                className="font-display text-2xl sm:text-3xl font-semibold text-slate-50 text-balance"
              >
                {siteConfig.introHeading || 'Introduction'}
              </h2>
            </div>

            {!logoImgFailed && (
              <div className="relative flex items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-[#0B101A]/90 p-6 sm:p-8">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(34,211,238,0.08),transparent_68%)]"
                />
                <img
                  src={CLUB_ASSETS.logoUrl}
                  alt="Sivali Junior Science Club official crest"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="relative z-10 h-44 w-44 sm:h-52 sm:w-52 object-contain invert mix-blend-screen opacity-95 select-none"
                />
              </div>
            )}

            {hasIntroPhoto && (
              <figure className="overflow-hidden rounded-lg border border-slate-800 bg-[#101520]/90">
                <img
                  src={siteConfig.introImageUrl}
                  alt={siteConfig.introHeading || 'Club Introduction'}
                  referrerPolicy="no-referrer"
                  onError={() => setIntroImgFailed(true)}
                  className="aspect-[16/9] w-full object-cover"
                />
              </figure>
            )}
          </div>

          <div className="lg:col-span-7 lg:pl-6 lg:pt-2">
            {siteConfig.introParagraphs.length > 0 ? (
              <div className="space-y-5 text-base text-slate-200 leading-[1.75] max-w-[66ch]">
                {siteConfig.introParagraphs.map((text, idx) => (
                  <p key={idx}>{text}</p>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400">
                No introduction text added yet.
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-xs text-slate-400 max-w-[66ch]">
              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                <span>
                  {siteConfig.teachersInCharge.length}{' '}
                  <span className="font-sans">
                    {siteConfig.teachersInCharge.length === 1
                      ? 'Teacher-in-Charge'
                      : 'Teachers-in-Charge'}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {siteConfig.officers.filter((o) => o.role !== 'Admin').length}{' '}
                  <span className="font-sans">Student Officers</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('contact-leadership')
                    ?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 font-medium text-cyan-300 hover:text-cyan-200 transition-colors whitespace-nowrap"
              >
                <span>View directory</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Events we have done + What's coming (compact preview on Home) */}
      <EventsSections
        events={events}
        completedProjects={completedProjects}
        pastHighlights={siteConfig.pastHighlights}
        showUploadedCompleted={true}
        compactPreview={true}
        onNavigate={onNavigate}
        onNotify={onNotify}
      />
    </div>
  );
}
