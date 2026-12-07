import { useEffect, useState } from 'react';
import { Menu, Settings, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLUB_ASSETS } from '../data/seedData';
import { MemberAccount, PageView } from '../types/club';

interface HeaderProps {
  currentPage: PageView;
  onNavigate: (page: PageView) => void;
  loggedInMember: MemberAccount | null;
  onOpenSettings: () => void;
}

const NAV_LINKS: { id: PageView; label: string }[] = [
  { id: 'home', label: 'Overview' },
  { id: 'events', label: 'Events' },
  { id: 'top-board', label: 'Top Board' },
  { id: 'committee', label: 'Committee' },
];

export function Header({
  currentPage,
  onNavigate,
  loggedInMember,
  onOpenSettings,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSelect = (page: PageView) => {
    onNavigate(page);
    setMenuOpen(false);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#0A0D14]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand mark & single-line title */}
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="flex min-w-0 items-center gap-3 text-left group whitespace-nowrap shrink-0"
          >
            <img
              src={CLUB_ASSETS.logoUrl}
              alt="Sivali Junior Science Club emblem"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 object-contain invert mix-blend-screen"
            />
            <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-100 group-hover:text-white transition-colors whitespace-nowrap shrink-0">
              Sivali Junior Science Club
            </span>
          </button>

          {/* Zone 2: Clean single-line text navigation (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_LINKS.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    isActive
                      ? 'text-slate-50'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-cyan-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action + Settings Icon, Mobile Drawer Trigger on < md */}
          <div className="flex items-center gap-2.5 shrink-0">
            {loggedInMember ? (
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className={`hidden md:inline-flex items-center rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  currentPage === 'dashboard'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-100 text-slate-950 hover:bg-white'
                }`}
              >
                Dashboard
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSelect('register')}
                className="hidden md:inline-flex items-center rounded-md bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                Join Club
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="inline-flex items-center justify-center rounded-md border border-slate-800 bg-[#101520] text-slate-300 hover:border-slate-600 hover:text-white transition-colors min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:h-[34px] md:w-[34px]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="club-navigation-drawer"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center rounded-md border border-slate-800 bg-[#101520] p-2.5 text-slate-200 hover:border-slate-600 transition-colors min-h-[44px] min-w-[44px]"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <div className="fixed inset-0 z-50 flex justify-end md:hidden">
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-black/75"
            />
            <motion.aside
              id="club-navigation-drawer"
              aria-label="Club navigation menu"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-full max-w-xs flex-col border-l border-slate-800 bg-[#0D111A] p-6"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <span className="font-display text-base font-semibold text-slate-100">
                  Navigation
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-800 text-slate-300 hover:border-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="mt-5 flex flex-col gap-1">
                {[...NAV_LINKS, { id: 'register' as PageView, label: 'Register' }].map(
                  (item) => {
                    const isActive = currentPage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        className={`rounded-md px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-slate-800/80 text-white'
                            : 'text-slate-300 hover:bg-slate-800/40 hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  },
                )}

                {loggedInMember && (
                  <button
                    type="button"
                    onClick={() => handleSelect('dashboard')}
                    className="mt-3 rounded-md bg-slate-100 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-950"
                  >
                    Dashboard
                  </button>
                )}
              </nav>

              {loggedInMember && (
                <div className="mt-auto border-t border-slate-800 pt-4 text-xs text-slate-400">
                  <p className="text-slate-200 font-medium">
                    {loggedInMember.name}
                  </p>
                  <p className="mt-0.5 text-cyan-400">{loggedInMember.role}</p>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
