import { useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import {
  ClubEvent,
  CompletedProject,
  PageView,
  PastEventHighlight,
} from '../types/club';
import { EventsFilterMode, EventsSections } from './EventsSections';

interface EventsPageProps {
  onNavigate: (page: PageView) => void;
  events: ClubEvent[];
  completedProjects: CompletedProject[];
  pastHighlights: PastEventHighlight[];
  onNotify?: (message: string) => void;
}

export function EventsPage({
  onNavigate,
  events,
  completedProjects,
  pastHighlights,
  onNotify,
}: EventsPageProps) {
  const [filterMode, setFilterMode] = useState<EventsFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const upcomingCount = events.filter((e) => e.category === 'upcoming').length;
  const pastCount =
    pastHighlights.length +
    events.filter((e) => e.category === 'past').length +
    completedProjects.filter((p) => p.photos.length > 0).length;
  const announcementCount = events.filter(
    (e) => e.category === 'announcement' && e.status !== 'cancelled',
  ).length;
  const totalCount = upcomingCount + pastCount + announcementCount;

  const tabs: { id: EventsFilterMode; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: totalCount },
    { id: 'upcoming', label: 'Upcoming', count: upcomingCount },
    { id: 'past', label: 'Past', count: pastCount },
    ...(announcementCount > 0
      ? [
          {
            id: 'announcement' as const,
            label: 'Notices',
            count: announcementCount,
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
      <div className="mb-8 border-b border-slate-800/80 pb-6 space-y-5">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-400 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-50 text-balance">
            Club Events
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-400">
            Past highlights, uploaded project galleries, and upcoming science club initiatives.
          </p>
        </div>

        {/* Compact Filter + Search Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter club events"
            className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border border-slate-800 bg-[#0D111A] p-1 gap-1"
          >
            {tabs.map((tab) => {
              const active = filterMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-slate-100 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-slate-700' : 'text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events or places..."
              aria-label="Search events"
              className="w-full rounded-md border border-slate-800 bg-[#0D111A] py-2 pl-8.5 pr-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <EventsSections
        events={events}
        completedProjects={completedProjects}
        pastHighlights={pastHighlights}
        showUploadedCompleted={true}
        showAnnouncements={true}
        filterMode={filterMode}
        searchQuery={searchQuery}
        onNavigate={onNavigate}
        onNotify={onNotify}
      />
    </div>
  );
}
