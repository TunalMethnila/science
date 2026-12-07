import { PageView, PublicOfficer, TeacherInCharge } from '../types/club';

interface FooterProps {
  teachersInCharge: TeacherInCharge[];
  officers: PublicOfficer[];
  onNavigate: (page: PageView) => void;
}

export function Footer({ teachersInCharge, officers, onNavigate }: FooterProps) {
  return (
    <footer
      id="contact-leadership"
      className="mt-20 border-t border-slate-800 bg-[#080B10]"
    >
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-50">
              Contact &amp; Leadership
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Sivali Junior Science Club faculty supervision and student officer directory.
            </p>
          </div>

          <nav
            aria-label="Footer quick links"
            className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-400"
          >
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Events
            </button>
            <button
              type="button"
              onClick={() => onNavigate('top-board')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Top Board
            </button>
            <button
              type="button"
              onClick={() => onNavigate('committee')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Committee
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              Register
            </button>
          </nav>
        </div>

        <div className="grid gap-10 lg:grid-cols-12">
          {/* Teachers-in-Charge */}
          <div className="lg:col-span-4">
            <h3 className="text-sm font-semibold text-slate-200">
              Teachers-in-Charge
            </h3>
            {teachersInCharge.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No Teachers-in-Charge listed yet.
              </p>
            ) : (
              <dl className="mt-4 divide-y divide-slate-800 border-t border-b border-slate-800">
                {teachersInCharge.map((teacher) => (
                  <div key={teacher.id} className="py-3 space-y-0.5">
                    <dt className="text-xs text-slate-400">{teacher.label}</dt>
                    <dd className="text-sm font-medium text-slate-100">
                      {teacher.name}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* Public Club Officers Roster */}
          <div className="lg:col-span-8">
            <h3 className="text-sm font-semibold text-slate-200">
              Club Officers
            </h3>
            <dl className="mt-4 grid grid-cols-1 gap-x-10 sm:grid-cols-2 border-t border-slate-800">
              {officers
                .filter((item) => item.role !== 'Admin')
                .map((item) => (
                <div
                  key={item.role}
                  className="flex items-baseline justify-between gap-3 border-b border-slate-800 py-3"
                >
                  <dt className="text-xs text-slate-400 shrink-0">
                    {item.role}
                  </dt>
                  <dd className="text-sm font-medium text-slate-100 text-right truncate">
                    {item.name}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-t border-slate-800/80 pt-6 text-xs text-slate-500">
          <span>Sivali Junior Science Club · Sivali Central College</span>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-slate-400 hover:text-slate-100 transition-colors"
          >
            Back to top ↑
          </button>
        </div>
      </div>
    </footer>
  );
}
