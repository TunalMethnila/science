import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminSettingsModal } from './components/AdminSettingsModal';
import { BackgroundAnimation } from './components/BackgroundAnimation';
import { DashboardPage, DashboardTab } from './components/DashboardPage';
import { EventsPage } from './components/EventsPage';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { RegisterPage } from './components/RegisterPage';
import { RolePortalPage } from './components/RolePortalPage';
import { Toast, ToastMessage } from './components/Toast';
import { DEFAULT_SITE_CONFIG } from './data/seedData';
import {
  ActivityLog,
  BudgetEntry,
  ClubEvent,
  ClubRole,
  CompletedProject,
  MemberAccount,
  MemberTier,
  PageView,
  PendingProject,
  RegistrationStatus,
  SiteConfig,
  StudentRegistration,
} from './types/club';
import {
  addPhotosToCompletedProject,
  clearAuthToken,
  createBudgetEntry,
  createClubEvent,
  createCompletedProject,
  createMemberWithPassword,
  createPendingProject,
  deleteBudgetEntry,
  deleteClubEvent,
  deleteCompletedProject,
  deleteMemberAndAlias,
  deletePendingProject,
  deleteStudentRegistration,
  fetchDashboardData,
  fetchPublicBootstrap,
  removePhotoFromCompletedProject,
  reviewStudentRegistration,
  rotateMemberPassword,
  saveClubIntroduction,
  savePastEventHighlights,
  savePublicSiteConfig,
  updateBudgetEntry,
  updateClubEvent,
  updateCompletedProject,
  updateMemberProfileAndRole,
  updatePendingProject,
} from './utils/clubService';

const PUBLIC_HASH_PAGES: PageView[] = [
  'home',
  'events',
  'top-board',
  'committee',
  'register',
];

const PAGE_TITLES: Record<PageView, string> = {
  home: 'Sivali Junior Science Club – Student Science Portal',
  events: 'Club Events – Sivali Junior Science Club',
  'top-board': 'Top Board Portal – Sivali Junior Science Club',
  committee: 'Committee Portal – Sivali Junior Science Club',
  register: 'Join Club – Sivali Junior Science Club',
  dashboard: 'Club Dashboard – Sivali Junior Science Club',
};

function readPageFromHash(): PageView {
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (PUBLIC_HASH_PAGES.includes(raw as PageView)) {
    return raw as PageView;
  }
  return 'home';
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageView>(() =>
    readPageFromHash(),
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [dashboardTabRequest, setDashboardTabRequest] = useState<{
    tab: DashboardTab;
    key: number;
  } | null>(null);

  // Authenticated member session (Bearer token held strictly in memory)
  const [loggedInMember, setLoggedInMember] = useState<MemberAccount | null>(null);

  // Public server state
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [completedProjects, setCompletedProjects] = useState<CompletedProject[]>([]);

  // Authenticated Dashboard server state
  const [budgetEntries, setBudgetEntries] = useState<BudgetEntry[]>([]);
  const [pendingProjects, setPendingProjects] = useState<PendingProject[]>([]);
  const [members, setMembers] = useState<MemberAccount[]>([]);
  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const showToast = (text: string) => {
    setToast({ id: `toast-${Date.now()}`, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshPublicData = useCallback(async () => {
    try {
      const data = await fetchPublicBootstrap();
      setSiteConfig(data.siteConfig);
      setEvents(data.events);
      setCompletedProjects(data.completedProjects);
    } catch {
      // Keep existing state if transient network error occurs
    }
  }, []);

  const refreshDashboardData = useCallback(async () => {
    try {
      const data = await fetchDashboardData();
      setBudgetEntries(data.budgetEntries);
      setPendingProjects(data.pendingProjects);
      setActivityLogs(data.activityLogs);
      setMembers(data.members);
      setRegistrations(data.registrations);
    } catch {
      // Ignored if logged out
    }
  }, []);

  useEffect(() => {
    void refreshPublicData();
  }, [refreshPublicData]);

  useEffect(() => {
    if (!loggedInMember) {
      setBudgetEntries([]);
      setPendingProjects([]);
      setMembers([]);
      setRegistrations([]);
      setActivityLogs([]);
      return;
    }
    void refreshDashboardData();
  }, [loggedInMember, refreshDashboardData]);

  useEffect(() => {
    if (currentPage === 'dashboard' && !loggedInMember) {
      setCurrentPage('home');
    }
  }, [currentPage, loggedInMember]);

  useEffect(() => {
    document.title = PAGE_TITLES[currentPage];
    const desiredHash = currentPage === 'home' ? '' : `#${currentPage}`;
    if (
      currentPage !== 'dashboard' &&
      window.location.hash !== desiredHash &&
      window.location.hash !== '#contact-leadership'
    ) {
      window.history.replaceState(
        null,
        '',
        desiredHash || `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [currentPage]);

  useEffect(() => {
    const onHashChange = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
      if (raw === 'contact-leadership') return;
      if (raw === 'dashboard') {
        setCurrentPage(loggedInMember ? 'dashboard' : 'top-board');
        return;
      }
      setCurrentPage(readPageFromHash());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [loggedInMember]);

  const handleCloseSettings = useCallback(() => {
    setSettingsModalOpen(false);
  }, []);

  const handleNavigate = (page: PageView) => {
    const target: PageView =
      page === 'dashboard' && !loggedInMember ? 'top-board' : page;
    setCurrentPage(target);
    if (target !== 'dashboard') {
      const nextHash = target === 'home' ? '' : `#${target}`;
      const nextUrl =
        nextHash || `${window.location.pathname}${window.location.search}`;
      if (`${window.location.hash}` !== nextHash) {
        window.history.pushState(null, '', nextUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthComplete = (member: MemberAccount) => {
    setLoggedInMember(member);
    setDashboardTabRequest({ tab: 'operations', key: Date.now() });
    setCurrentPage('dashboard');
    showToast(`Signed in as ${member.name} (${member.role}).`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdminSettingsAuthenticated = (member: MemberAccount) => {
    setLoggedInMember(member);
    setDashboardTabRequest({ tab: 'admin', key: Date.now() });
    setCurrentPage('dashboard');
    showToast(`Signed in as ${member.name} (${member.role}).`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdminSettingsDirect = () => {
    setDashboardTabRequest({ tab: 'admin', key: Date.now() });
    setCurrentPage('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    clearAuthToken();
    setLoggedInMember(null);
    setDashboardTabRequest(null);
    setCurrentPage('home');
    showToast('Signed out.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen flex flex-col text-slate-100">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-slate-100 focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-slate-950"
        >
          Skip to content
        </a>
        <BackgroundAnimation />

        <div className="relative z-10 flex min-h-screen flex-col">
          <Header
            currentPage={currentPage}
            onNavigate={handleNavigate}
            loggedInMember={loggedInMember}
            onOpenSettings={() => setSettingsModalOpen(true)}
          />

          <main id="main-content" className="flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentPage}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                {currentPage === 'home' && (
                  <HomePage
                    onNavigate={handleNavigate}
                    events={events}
                    completedProjects={completedProjects}
                    siteConfig={siteConfig}
                    onNotify={showToast}
                  />
                )}

                {currentPage === 'events' && (
                  <EventsPage
                    onNavigate={handleNavigate}
                    events={events}
                    completedProjects={completedProjects}
                    pastHighlights={siteConfig.pastHighlights}
                    onNotify={showToast}
                  />
                )}

                {currentPage === 'top-board' && (
                  <RolePortalPage
                    portal="top-board"
                    officers={siteConfig.officers}
                    loggedInMember={loggedInMember}
                    onNavigate={handleNavigate}
                    onAuthComplete={handleAuthComplete}
                  />
                )}

                {currentPage === 'committee' && (
                  <RolePortalPage
                    portal="committee"
                    officers={siteConfig.officers}
                    loggedInMember={loggedInMember}
                    onNavigate={handleNavigate}
                    onAuthComplete={handleAuthComplete}
                  />
                )}

                {currentPage === 'register' && (
                  <RegisterPage
                    onNavigate={handleNavigate}
                    onNotify={showToast}
                  />
                )}

                {currentPage === 'dashboard' && loggedInMember && (
                  <DashboardPage
                    currentMember={loggedInMember}
                    currentUid={loggedInMember.id}
                    onLogout={handleLogout}
                    budgetEntries={budgetEntries}
                    onAddBudgetEntry={async (entry) => {
                      await createBudgetEntry(entry);
                      await refreshDashboardData();
                    }}
                    onUpdateBudgetEntry={async (entry) => {
                      await updateBudgetEntry(entry);
                      await refreshDashboardData();
                    }}
                    onDeleteBudgetEntry={async (entry) => {
                      await deleteBudgetEntry(entry.id);
                      await refreshDashboardData();
                    }}
                    pendingProjects={pendingProjects}
                    onAddPendingProject={async (project) => {
                      await createPendingProject(project);
                      await refreshDashboardData();
                    }}
                    onUpdatePendingProject={async (project) => {
                      await updatePendingProject(project);
                      await refreshDashboardData();
                    }}
                    onDeletePendingProject={async (project) => {
                      await deletePendingProject(project.id);
                      await refreshDashboardData();
                    }}
                    onMarkProjectDone={async (project) => {
                      await createCompletedProject({
                        name: project.name,
                        date: project.date,
                      });
                      await deletePendingProject(project.id);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    completedProjects={completedProjects}
                    onAddCompletedProject={async (project) => {
                      await createCompletedProject(project);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onUpdateCompletedProject={async (project) => {
                      await updateCompletedProject(project);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onAddPhotosToCompletedProject={async (project, dataUrls) => {
                      await addPhotosToCompletedProject(
                        project.id,
                        project.name,
                        dataUrls,
                      );
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onRemovePhotoFromCompletedProject={async (
                      projectId,
                      photoId,
                    ) => {
                      await removePhotoFromCompletedProject(projectId, photoId);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onDeleteCompletedProject={async (project) => {
                      await deleteCompletedProject(project.id);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    events={events}
                    onCreateEvent={async (ev) => {
                      await createClubEvent(ev);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onUpdateEvent={async (ev) => {
                      await updateClubEvent(ev);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onDeleteEvent={async (ev) => {
                      await deleteClubEvent(ev.id);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    members={members}
                    onCreateMemberAccount={async (member: {
                      name: string;
                      password: string;
                      role: ClubRole;
                      tier: MemberTier;
                    }) => {
                      await createMemberWithPassword(member);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onUpdateMemberProfile={async (
                      member: MemberAccount,
                      updates: { name: string; role: ClubRole; tier: MemberTier },
                    ) => {
                      await updateMemberProfileAndRole(member, updates);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    onChangeMemberPassword={async (
                      member: MemberAccount,
                      newPassword: string,
                    ) => {
                      await rotateMemberPassword(member, newPassword);
                      await refreshDashboardData();
                    }}
                    onDeleteMember={async (member) => {
                      await deleteMemberAndAlias(member);
                      await Promise.all([
                        refreshPublicData(),
                        refreshDashboardData(),
                      ]);
                    }}
                    siteConfig={siteConfig}
                    onSaveSiteConfig={async (config, summary) => {
                      const updated = await savePublicSiteConfig(config, summary);
                      setSiteConfig(updated);
                      await refreshDashboardData();
                    }}
                    onSaveIntroduction={async (heading, paragraphs) => {
                      const updated = await saveClubIntroduction(
                        heading,
                        paragraphs,
                      );
                      setSiteConfig(updated);
                      await refreshDashboardData();
                    }}
                    onSavePastHighlights={async (pastHighlights, summary) => {
                      const updated = await savePastEventHighlights(
                        pastHighlights,
                        summary,
                      );
                      setSiteConfig(updated);
                      await refreshDashboardData();
                    }}
                    registrations={registrations}
                    onReviewRegistration={async (
                      reg: StudentRegistration,
                      status: RegistrationStatus,
                      reviewNote: string,
                    ) => {
                      await reviewStudentRegistration(reg, status, reviewNote);
                      await refreshDashboardData();
                    }}
                    onDeleteRegistration={async (reg) => {
                      await deleteStudentRegistration(reg);
                      await refreshDashboardData();
                    }}
                    activityLogs={activityLogs}
                    requestedTab={dashboardTabRequest}
                    onNotify={showToast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          <Footer
            teachersInCharge={siteConfig.teachersInCharge}
            officers={siteConfig.officers}
            onNavigate={handleNavigate}
          />
        </div>

        <AdminSettingsModal
          open={settingsModalOpen}
          loggedInMember={loggedInMember}
          onClose={handleCloseSettings}
          onOpenAdminSettings={handleOpenAdminSettingsDirect}
          onAdminAuthenticated={handleAdminSettingsAuthenticated}
        />

        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </div>
    </MotionConfig>
  );
}
