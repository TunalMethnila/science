import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarPlus,
  Check,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImagePlus,
  KeyRound,
  LogOut,
  Minus,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CLUB_PILLARS,
  DEFAULT_HERO,
  DEFAULT_OFFICERS,
  PUBLIC_INTRODUCTION,
} from '../data/seedData';
import {
  ActivityLog,
  BudgetEntry,
  CLUB_ROLES,
  ClubEvent,
  ClubEventCategory,
  ClubEventStatus,
  ClubRole,
  CompletedProject,
  MemberAccount,
  MemberTier,
  PastEventHighlight,
  PendingProject,
  ProjectPermission,
  PublicOfficer,
  RegistrationStatus,
  SiteConfig,
  StudentRegistration,
  getMemberPermissions,
} from '../types/club';
import {
  changeCurrentUserPassword,
  compressImageFile,
  computeBudgetTimeline,
  computeMonthlyAndAnnualReports,
  createClientId,
  downloadStaticSiteZip,
} from '../utils/clubService';
import { escapeCsvCell } from '../utils/eventHelpers';
import { BudgetChart } from './BudgetChart';

interface DashboardPageProps {
  currentMember: MemberAccount;
  currentUid: string;
  onLogout: () => void;
  // Budget
  budgetEntries: BudgetEntry[];
  onAddBudgetEntry: (entry: Omit<BudgetEntry, 'id' | 'updatedByUid'>) => Promise<void>;
  onUpdateBudgetEntry: (entry: Omit<BudgetEntry, 'updatedByUid'>) => Promise<void>;
  onDeleteBudgetEntry: (entry: BudgetEntry) => Promise<void>;
  // Pending projects
  pendingProjects: PendingProject[];
  onAddPendingProject: (project: Omit<PendingProject, 'id' | 'ownerUid'>) => Promise<void>;
  onUpdatePendingProject: (project: PendingProject) => Promise<void>;
  onDeletePendingProject: (project: PendingProject) => Promise<void>;
  onMarkProjectDone: (project: PendingProject) => Promise<void>;
  // Completed projects
  completedProjects: CompletedProject[];
  onAddCompletedProject: (project: { name: string; date: string; summary?: string }) => Promise<void>;
  onUpdateCompletedProject: (project: { id: string; name: string; date: string; summary?: string }) => Promise<void>;
  onAddPhotosToCompletedProject: (project: CompletedProject, dataUrls: string[]) => Promise<void>;
  onRemovePhotoFromCompletedProject: (projectId: string, photoId: string) => Promise<void>;
  onDeleteCompletedProject: (project: CompletedProject) => Promise<void>;
  // Events & Announcements
  events: ClubEvent[];
  onCreateEvent: (ev: Omit<ClubEvent, 'id' | 'createdByUid'>) => Promise<void>;
  onUpdateEvent: (ev: ClubEvent) => Promise<void>;
  onDeleteEvent: (ev: ClubEvent) => Promise<void>;
  // Admin member management, site config, registrations, logs
  members: MemberAccount[];
  onCreateMemberAccount: (member: {
    name: string;
    password: string;
    role: ClubRole;
    tier: MemberTier;
  }) => Promise<void>;
  onUpdateMemberProfile: (
    member: MemberAccount,
    updates: { name: string; role: ClubRole; tier: MemberTier },
  ) => Promise<void>;
  onChangeMemberPassword: (
    member: MemberAccount,
    newPassword: string,
  ) => Promise<void>;
  onDeleteMember: (member: MemberAccount) => Promise<void>;
  siteConfig: SiteConfig;
  onSaveSiteConfig: (config: SiteConfig, summary: string) => Promise<void>;
  onSaveIntroduction: (
    introHeading: string,
    introParagraphs: string[],
  ) => Promise<void>;
  onSavePastHighlights: (
    pastHighlights: PastEventHighlight[],
    summary: string,
  ) => Promise<void>;
  registrations: StudentRegistration[];
  onReviewRegistration: (
    reg: StudentRegistration,
    status: RegistrationStatus,
    reviewNote: string,
  ) => Promise<void>;
  onDeleteRegistration: (reg: StudentRegistration) => Promise<void>;
  activityLogs: ActivityLog[];
  requestedTab?: { tab: DashboardTab; key: number } | null;
  onNotify?: (message: string) => void;
}

export type DashboardTab = 'operations' | 'events' | 'reports' | 'admin';

export function DashboardPage({
  currentMember,
  onLogout,
  budgetEntries,
  onAddBudgetEntry,
  onUpdateBudgetEntry,
  onDeleteBudgetEntry,
  pendingProjects,
  onAddPendingProject,
  onUpdatePendingProject,
  onDeletePendingProject,
  onMarkProjectDone,
  completedProjects,
  onAddCompletedProject,
  onUpdateCompletedProject,
  onAddPhotosToCompletedProject,
  onRemovePhotoFromCompletedProject,
  onDeleteCompletedProject,
  events,
  onCreateEvent,
  onUpdateEvent,
  onDeleteEvent,
  members,
  onCreateMemberAccount,
  onUpdateMemberProfile,
  onChangeMemberPassword,
  onDeleteMember,
  siteConfig,
  onSaveSiteConfig,
  onSaveIntroduction,
  onSavePastHighlights,
  registrations,
  onReviewRegistration,
  onDeleteRegistration,
  activityLogs,
  requestedTab,
  onNotify,
}: DashboardPageProps) {
  const perms = getMemberPermissions(currentMember);
  const timeline = useMemo(
    () => computeBudgetTimeline(budgetEntries),
    [budgetEntries],
  );
  const currentBalance =
    timeline.length > 0 ? timeline[timeline.length - 1].runningBalance : 0;
  const { monthly, annual } = useMemo(
    () => computeMonthlyAndAnnualReports(budgetEntries),
    [budgetEntries],
  );

  const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
    if (requestedTab?.tab === 'admin' && perms.canManageUsers) return 'admin';
    if (requestedTab?.tab === 'events' && perms.canEditProjects) return 'events';
    if (requestedTab?.tab === 'reports') return 'reports';
    return 'operations';
  });

  useEffect(() => {
    if (!requestedTab) return;
    if (requestedTab.tab === 'admin' && !perms.canManageUsers) return;
    if (requestedTab.tab === 'events' && !perms.canEditProjects) return;
    setActiveTab(requestedTab.tab);
  }, [requestedTab, perms.canManageUsers, perms.canEditProjects]);
  const [projectSearch, setProjectSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState<'all' | ProjectPermission>('all');
  const [logSearch, setLogSearch] = useState('');
  const [regFilter, setRegFilter] = useState<'all' | RegistrationStatus>('all');
  const [regSearch, setRegSearch] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Budget form & edit state
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetDate, setBudgetDate] = useState(new Date().toISOString().slice(0, 10));
  const [budgetCategory, setBudgetCategory] = useState('Events');
  const [budgetDesc, setBudgetDesc] = useState('');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editBudgetDate, setEditBudgetDate] = useState('');
  const [editBudgetType, setEditBudgetType] = useState<'add' | 'remove'>('add');
  const [editBudgetAmount, setEditBudgetAmount] = useState('');
  const [editBudgetCategory, setEditBudgetCategory] = useState('Events');
  const [editBudgetDesc, setEditBudgetDesc] = useState('');

  // Pending project form & edit state
  const [projName, setProjName] = useState('');
  const [projDate, setProjDate] = useState(new Date().toISOString().slice(0, 10));
  const [projPlace, setProjPlace] = useState('');
  const [projPermission, setProjPermission] = useState<ProjectPermission>('pending');
  const [editingPendingId, setEditingPendingId] = useState<string | null>(null);
  const [editPendingName, setEditPendingName] = useState('');
  const [editPendingDate, setEditPendingDate] = useState('');
  const [editPendingPlace, setEditPendingPlace] = useState('');
  const [editPendingPerm, setEditPendingPerm] = useState<ProjectPermission>('pending');

  // Completed project form & edit state
  const [doneName, setDoneName] = useState('');
  const [doneDate, setDoneDate] = useState(new Date().toISOString().slice(0, 10));
  const [doneSummary, setDoneSummary] = useState('');
  const [editingDoneId, setEditingDoneId] = useState<string | null>(null);
  const [editDoneName, setEditDoneName] = useState('');
  const [editDoneDate, setEditDoneDate] = useState('');
  const [editDoneSummary, setEditDoneSummary] = useState('');
  const [uploadError, setUploadError] = useState('');

  // Event & Announcement form & edit state
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDate, setEvtDate] = useState(new Date().toISOString().slice(0, 10));
  const [evtCategory, setEvtCategory] = useState<ClubEventCategory>('upcoming');
  const [evtStatus, setEvtStatus] = useState<ClubEventStatus>('scheduled');
  const [evtPlace, setEvtPlace] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtImageUrl, setEvtImageUrl] = useState('');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editEvtTitle, setEditEvtTitle] = useState('');
  const [editEvtDate, setEditEvtDate] = useState('');
  const [editEvtCategory, setEditEvtCategory] = useState<ClubEventCategory>('upcoming');
  const [editEvtStatus, setEditEvtStatus] = useState<ClubEventStatus>('scheduled');
  const [editEvtPlace, setEditEvtPlace] = useState('');
  const [editEvtDesc, setEditEvtDesc] = useState('');
  const [editEvtImageUrl, setEditEvtImageUrl] = useState('');

  // Highlight Showcase Cards ("Events we have done") edit state
  const [highlightsDraft, setHighlightsDraft] = useState<PastEventHighlight[]>(
    siteConfig.pastHighlights,
  );
  const [newHighlightTitle, setNewHighlightTitle] = useState('');
  const [newHighlightSlot, setNewHighlightSlot] = useState('');
  const [newHighlightDate, setNewHighlightDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [newHighlightPlace, setNewHighlightPlace] = useState('');
  const [newHighlightDesc, setNewHighlightDesc] = useState('');
  const [newHighlightImage, setNewHighlightImage] = useState('');
  const [newHighlightGallery, setNewHighlightGallery] = useState<string[]>([]);

  // Admin member management form state
  const [memberGroupFilter, setMemberGroupFilter] = useState<
    'all' | 'top-board' | 'committee' | 'admin'
  >('all');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [showNewMemberPassword, setShowNewMemberPassword] = useState(false);
  const [creatingMember, setCreatingMember] = useState(false);
  const [memberActionError, setMemberActionError] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<ClubRole>('Committee Member');
  const [newMemberTier, setNewMemberTier] = useState<MemberTier>('committee');
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberRole, setEditMemberRole] = useState<ClubRole>('President');
  const [editMemberTier, setEditMemberTier] = useState<MemberTier>('top-board');
  const [passwordEditMemberId, setPasswordEditMemberId] = useState<string | null>(null);
  const [memberNewPassword, setMemberNewPassword] = useState('');
  const [savingMemberPassword, setSavingMemberPassword] = useState(false);

  // Own password update panel state
  const [showPasswordPanel, setShowPasswordPanel] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Admin Teachers, Officers, Hero, Pillars & Intro editor state synced from Firestore siteConfig
  const [newTeacherLabel, setNewTeacherLabel] = useState('');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [heroBadge, setHeroBadge] = useState(siteConfig.heroBadge);
  const [heroTitle, setHeroTitle] = useState(siteConfig.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(siteConfig.heroSubtitle);
  const [heroImageUrl, setHeroImageUrl] = useState(siteConfig.heroImageUrl ?? '');
  const [introHeading, setIntroHeading] = useState(siteConfig.introHeading);
  const [introText, setIntroText] = useState(siteConfig.introParagraphs.join('\n\n'));
  const [introImageUrl, setIntroImageUrl] = useState(siteConfig.introImageUrl ?? '');
  const [officersDraft, setOfficersDraft] = useState<PublicOfficer[]>(siteConfig.officers);
  const [newOfficerRole, setNewOfficerRole] = useState<ClubRole>('Coordinator');
  const [newOfficerName, setNewOfficerName] = useState('');

  useEffect(() => {
    setHeroBadge(siteConfig.heroBadge);
    setHeroTitle(siteConfig.heroTitle);
    setHeroSubtitle(siteConfig.heroSubtitle);
    setHeroImageUrl(siteConfig.heroImageUrl ?? '');
    setIntroHeading(siteConfig.introHeading);
    setIntroText(siteConfig.introParagraphs.join('\n\n'));
    setIntroImageUrl(siteConfig.introImageUrl ?? '');
    setHighlightsDraft(siteConfig.pastHighlights);
    setOfficersDraft(siteConfig.officers);
  }, [siteConfig]);

  const handleBudgetAction = async (type: 'add' | 'remove') => {
    if (!perms.canEditBudget) return;
    const numeric = Number(budgetAmount);
    if (!numeric || numeric <= 0 || !budgetDate) return;

    const desc =
      budgetDesc.trim() ||
      (type === 'add' ? 'Funds Added' : 'Funds Removed');

    try {
      await onAddBudgetEntry({
        date: budgetDate,
        type,
        amount: numeric,
        description: desc,
        category: budgetCategory,
        updatedBy: currentMember.name,
      });

      onNotify?.(
        `${type === 'add' ? 'Added' : 'Removed'} LKR ${numeric.toLocaleString()} (${desc}).`,
      );
      setBudgetAmount('');
      setBudgetDesc('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to save budget entry.',
      );
    }
  };

  const handleExportBudgetCsv = () => {
    if (timeline.length === 0) return;
    const header = [
      'Date',
      'Category',
      'Type',
      'Amount',
      'Description',
      'Updated By',
      'Running Balance',
    ].join(',');
    const rows = timeline.map((row) =>
      [
        escapeCsvCell(row.date),
        escapeCsvCell(row.category || 'General'),
        escapeCsvCell(row.type),
        row.amount,
        escapeCsvCell(row.description),
        escapeCsvCell(row.updatedBy),
        row.runningBalance,
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sivali-science-club-budget-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.('Budget ledger exported to CSV.');
  };

  const handleExportRegistrationsCsv = () => {
    if (filteredRegistrations.length === 0) return;
    const header = [
      'Reference',
      'Full Name',
      'Grade / Class',
      'Contact',
      'Interest Area',
      'Status',
      'Submitted Date',
      'Motivation',
      'Review Note',
      'Reviewed By',
    ].join(',');
    const rows = filteredRegistrations.map((r) =>
      [
        escapeCsvCell(r.refNumber),
        escapeCsvCell(r.fullName),
        escapeCsvCell(r.grade),
        escapeCsvCell(r.contact),
        escapeCsvCell(r.interest),
        escapeCsvCell(r.status),
        escapeCsvCell(r.submittedAt),
        escapeCsvCell(r.motivation),
        escapeCsvCell(r.reviewNote ?? ''),
        escapeCsvCell(r.reviewedBy ?? ''),
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sivali-science-club-registrations-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.(
      `Exported ${filteredRegistrations.length} registration${filteredRegistrations.length === 1 ? '' : 's'} to CSV.`,
    );
  };

  const handleDownloadJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: `${currentMember.name} (${currentMember.role})`,
      siteConfig,
      events,
      budgetEntries,
      pendingProjects,
      completedProjects: completedProjects.map((p) => ({
        ...p,
        photoCount: p.photos.length,
        photos: undefined,
      })),
      members,
      registrations,
      activityLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sjsc-database-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.('Full club database backup downloaded.');
  };

  const [exportingStaticZip, setExportingStaticZip] = useState(false);

  const handleDownloadStaticSiteZip = async () => {
    setExportingStaticZip(true);
    try {
      const blob = await downloadStaticSiteZip();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sivali-science-club-static.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onNotify?.(
        'Static hosting ZIP downloaded. Upload it directly to Rehost.it or Tiiny Host.',
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : 'Unable to export static hosting package.',
      );
    } finally {
      setExportingStaticZip(false);
    }
  };

  const handlePrintPdfReport = () => {
    setActiveTab('reports');
    window.setTimeout(() => window.print(), 120);
  };

  const handleAddPending = async (e: FormEvent) => {
    e.preventDefault();
    if (!perms.canEditProjects || !projName.trim() || !projDate) return;
    const cleanName = projName.trim();
    try {
      await onAddPendingProject({
        name: cleanName,
        date: projDate,
        place: projPlace.trim() || 'TBD',
        permission: projPermission,
      });
      onNotify?.(`Added pending project "${cleanName}".`);
      setProjName('');
      setProjPlace('');
      setProjPermission('pending');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to add pending project.',
      );
    }
  };

  const handleAddDoneProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!perms.canEditProjects || !doneName.trim() || !doneDate) return;
    const cleanName = doneName.trim();
    try {
      await onAddCompletedProject({
        name: cleanName,
        date: doneDate,
        summary: doneSummary.trim() || undefined,
      });
      onNotify?.(`Logged completed project "${cleanName}".`);
      setDoneName('');
      setDoneSummary('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to log completed project.',
      );
    }
  };

  const handlePhotoUpload = async (
    project: CompletedProject,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    if (!perms.canEditProjects) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploadError('');
    try {
      const compressedList: string[] = [];
      for (const file of Array.from(files)) {
        const dataUrl = await compressImageFile(file);
        compressedList.push(dataUrl);
      }
      await onAddPhotosToCompletedProject(project, compressedList);
      onNotify?.(
        `Uploaded ${compressedList.length} ${compressedList.length === 1 ? 'photo' : 'photos'}.`,
      );
    } catch {
      setUploadError('Could not process one or more selected images.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSingleImagePick = async (
    e: ChangeEvent<HTMLInputElement>,
    onDone: (dataUrl: string) => void,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 640, 0.65);
      onDone(dataUrl);
    } catch {
      onNotify?.('Could not read selected image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleMultiImagePick = async (
    e: ChangeEvent<HTMLInputElement>,
    onDone: (dataUrls: string[]) => void,
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const compressed: string[] = [];
      for (const file of Array.from(files).slice(0, 10)) {
        const dataUrl = await compressImageFile(file, 680, 0.65);
        compressed.push(dataUrl);
      }
      if (compressed.length > 0) {
        onDone(compressed);
      }
    } catch {
      onNotify?.('Could not read one or more selected images.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateEventSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!perms.canEditProjects || !evtTitle.trim() || !evtDate) return;
    const cleanTitle = evtTitle.trim();
    try {
      await onCreateEvent({
        title: cleanTitle,
        date: evtDate,
        category: evtCategory,
        status: evtStatus,
        place: evtPlace.trim() || 'School Grounds',
        description: evtDesc.trim(),
        imageUrl: evtImageUrl.trim() || undefined,
      });
      onNotify?.(`Published "${cleanTitle}".`);
      setEvtTitle('');
      setEvtPlace('');
      setEvtDesc('');
      setEvtImageUrl('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Unable to publish event.',
      );
    }
  };

  const generateRandomPassword = () => {
    const chars =
      'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let generated = '';
    for (let i = 0; i < bytes.length; i += 1) {
      generated += chars[bytes[i] % chars.length];
    }
    setNewMemberPassword(generated);
    setShowNewMemberPassword(true);
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassInput.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassInput !== confirmPassInput) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await changeCurrentUserPassword(
        newPassInput,
        currentPassInput.trim() || undefined,
      );
      setCurrentPassInput('');
      setNewPassInput('');
      setConfirmPassInput('');
      setShowPasswordPanel(false);
      onNotify?.('Your password has been updated.');
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to update password.',
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    setMemberActionError('');
    if (!perms.canManageUsers || !newMemberName.trim()) {
      return;
    }
    if (newMemberPassword.length < 6) {
      setMemberActionError('Password must be at least 6 characters long.');
      return;
    }
    const cleanName = newMemberName.trim();
    setCreatingMember(true);
    try {
      await onCreateMemberAccount({
        name: cleanName,
        password: newMemberPassword,
        role: newMemberTier === 'admin' ? 'Admin' : newMemberRole,
        tier: newMemberTier,
      });
      onNotify?.(`Created account for ${cleanName}.`);
      setNewMemberName('');
      setNewMemberPassword('');
      setShowNewMemberPassword(false);
    } catch (err) {
      setMemberActionError(
        err instanceof Error ? err.message : 'Could not create member account.',
      );
    } finally {
      setCreatingMember(false);
    }
  };

  const startEditMember = (member: MemberAccount) => {
    setPasswordEditMemberId(null);
    setMemberActionError('');
    setEditingMemberId(member.id);
    setEditMemberName(member.name);
    setEditMemberRole(member.role);
    setEditMemberTier(member.tier);
  };

  const handleSaveMemberEdit = async (member: MemberAccount) => {
    if (!perms.canManageUsers || !editMemberName.trim()) return;
    setMemberActionError('');
    const cleanName = editMemberName.trim();
    try {
      await onUpdateMemberProfile(member, {
        name: cleanName,
        role: editMemberTier === 'admin' ? 'Admin' : editMemberRole,
        tier: editMemberTier,
      });
      setEditingMemberId(null);
      onNotify?.(`Updated role assignment for ${cleanName}.`);
    } catch (err) {
      setMemberActionError(
        err instanceof Error ? err.message : 'Could not update member.',
      );
    }
  };

  const handleSaveMemberPassword = async (member: MemberAccount) => {
    setMemberActionError('');
    if (memberNewPassword.length < 6) {
      setMemberActionError('New password must be at least 6 characters long.');
      return;
    }
    setSavingMemberPassword(true);
    try {
      await onChangeMemberPassword(member, memberNewPassword);
      setPasswordEditMemberId(null);
      setMemberNewPassword('');
      onNotify?.(`Password updated for ${member.name}.`);
    } catch (err) {
      setMemberActionError(
        err instanceof Error ? err.message : 'Could not change password.',
      );
    } finally {
      setSavingMemberPassword(false);
    }
  };

  const filteredPendingProjects = useMemo(() => {
    const query = projectSearch.trim().toLowerCase();
    return pendingProjects.filter((p) => {
      const matchesPerm =
        projectFilter === 'all' || p.permission === projectFilter;
      const matchesQuery =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.place.toLowerCase().includes(query) ||
        p.date.includes(query);
      return matchesPerm && matchesQuery;
    });
  }, [pendingProjects, projectFilter, projectSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return activityLogs;
    return activityLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.targetSummary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q),
    );
  }, [activityLogs, logSearch]);

  const filteredRegistrations = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return registrations.filter((r) => {
      if (regFilter !== 'all' && r.status !== regFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.grade.toLowerCase().includes(q) ||
        r.refNumber.toLowerCase().includes(q) ||
        r.interest.toLowerCase().includes(q) ||
        r.contact.toLowerCase().includes(q)
      );
    });
  }, [registrations, regFilter, regSearch]);

  const filteredMembers = useMemo(() => {
    if (memberGroupFilter === 'all') return members;
    return members.filter((m) => m.tier === memberGroupFilter);
  }, [members, memberGroupFilter]);

  const pendingRegCount = registrations.filter((r) => r.status === 'pending').length;
  const approvedRegCount = registrations.filter((r) => r.status === 'approved').length;
  const adminCount = members.filter((m) => m.tier === 'admin').length;
  const topBoardCount = members.filter((m) => m.tier === 'top-board').length;
  const committeeCount = members.filter((m) => m.tier === 'committee').length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-8">
      {/* Top Session & Permissions Header */}
      <div className="glass-panel no-print flex flex-col gap-4 rounded-lg p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-cyan-400">{perms.label}</p>
          <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-slate-50 truncate">
            {currentMember.name}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400 truncate">
            Role: <span className="text-slate-200">{currentMember.role}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowPasswordPanel((prev) => !prev);
              setPasswordError('');
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs sm:text-sm font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>Change Password</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#07090E] px-4 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:border-rose-500/60 hover:text-rose-300 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Inline Change My Password Panel */}
      {showPasswordPanel && (
        <form
          onSubmit={handleChangeOwnPassword}
          className="glass-panel no-print rounded-lg p-5 space-y-4 border-cyan-500/35"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Change Your Account Password
              </h2>
              <p className="text-xs text-slate-400">
                Update the login password for{' '}
                <span className="font-semibold text-cyan-300">
                  {currentMember.name}
                </span>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordPanel(false)}
              aria-label="Close password form"
              className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {passwordError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
            >
              {passwordError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="own-current-password"
                className="block text-xs text-slate-400 mb-1"
              >
                Current Password (optional)
              </label>
              <input
                id="own-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassInput}
                onChange={(e) => setCurrentPassInput(e.target.value)}
                placeholder="Enter current password"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="own-new-password"
                className="block text-xs text-slate-400 mb-1"
              >
                New Password (min. 6 chars)
              </label>
              <input
                id="own-new-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassInput}
                onChange={(e) => setNewPassInput(e.target.value)}
                placeholder="Enter new password"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="own-confirm-password"
                className="block text-xs text-slate-400 mb-1"
              >
                Confirm New Password
              </label>
              <input
                id="own-confirm-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassInput}
                onChange={(e) => setConfirmPassInput(e.target.value)}
                placeholder="Repeat new password"
                className="w-full rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPasswordPanel(false)}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white disabled:opacity-60"
            >
              {savingPassword ? 'Updating...' : 'Save New Password'}
            </button>
          </div>
        </form>
      )}

      {/* Analytics Summary Strip */}
      <div className="glass-panel no-print grid grid-cols-2 divide-y divide-slate-800/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0 rounded-lg overflow-hidden">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-400">Club Balance</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-cyan-300">
            LKR {currentBalance.toLocaleString()}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-400">Pending Projects</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {pendingProjects.length}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-400">Completed Projects</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {completedProjects.length}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-slate-400">
            {perms.canManageUsers
              ? 'Registrations (Pending / Total)'
              : 'Published Events'}
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {perms.canManageUsers
              ? `${pendingRegCount} / ${registrations.length}`
              : events.length}
          </p>
        </div>
      </div>

      {/* Explicit Read-Only Notice for Committee Members */}
      {!perms.canEditProjects && !perms.canEditBudget && (
        <div className="no-print flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 text-sm text-amber-200">
          <ShieldAlert
            className="h-5 w-5 text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium text-amber-100">
              Committee Read-Only Mode
            </p>
            <p className="mt-0.5 text-xs text-amber-200/80">
              You can inspect club budget records, financial reports, pending and completed projects, and activity logs. Creating, updating, or deleting records is restricted to Top Board, Treasurer, and Admin.
            </p>
          </div>
        </div>
      )}

      {/* Mobile-Friendly Scrollable Segmented Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="no-print glass-panel-subtle flex w-full overflow-x-auto rounded-xl p-1 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'operations'}
          onClick={() => setActiveTab('operations')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'operations'
              ? 'bg-slate-100 text-slate-950'
              : 'text-slate-300 hover:text-cyan-200'
          }`}
        >
          Club Operations
        </button>

        {perms.canEditProjects && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'events'}
            onClick={() => setActiveTab('events')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              activeTab === 'events'
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-300 hover:text-cyan-200'
            }`}
          >
            Events &amp; Club Intro
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reports'}
          onClick={() => setActiveTab('reports')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
            activeTab === 'reports'
              ? 'bg-slate-100 text-slate-950'
              : 'text-slate-300 hover:text-cyan-200'
          }`}
        >
          Reports &amp; Activity Logs
        </button>

        {perms.canManageUsers && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'admin'}
            onClick={() => setActiveTab('admin')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              activeTab === 'admin'
                ? 'bg-slate-100 text-slate-950'
                : 'text-slate-300 hover:text-cyan-200'
            }`}
          >
            Admin &amp; Site Settings
            {pendingRegCount > 0 ? ` (${pendingRegCount})` : ''}
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: CLUB OPERATIONS (Budget, Pending Projects, Completed)      */}
      {/* ================================================================= */}
      {activeTab === 'operations' && (
        <div className="space-y-8">
          {/* BUDGET */}
          <section
            aria-labelledby="budget-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="budget-heading"
                  className="font-display text-2xl font-semibold text-slate-100"
                >
                  Budget
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {perms.canEditBudget
                    ? 'Track club balance over time and log additions or expenses.'
                    : 'Read-only budget trajectory (only Admin and Treasurer can modify funds).'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                {timeline.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportBudgetCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#070B14]/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200 transition-colors whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintPdfReport}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#070B14]/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200 transition-colors whitespace-nowrap"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>PDF Report</span>
                    </button>
                  </>
                )}
                <div className="text-left sm:text-right pl-2">
                  <span className="block text-xs text-slate-400">
                    Current Balance
                  </span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-cyan-300">
                    LKR {currentBalance.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <BudgetChart points={timeline} />

            {perms.canEditBudget && (
              <div className="rounded-lg border border-slate-800 bg-[#07090E] p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="budget-amount"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Amount (LKR)
                    </label>
                    <input
                      id="budget-amount"
                      type="number"
                      min="1"
                      step="any"
                      value={budgetAmount}
                      onChange={(e) => setBudgetAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="budget-date"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Date
                    </label>
                    <input
                      id="budget-date"
                      type="date"
                      value={budgetDate}
                      onChange={(e) => setBudgetDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="budget-category"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Category
                    </label>
                    <select
                      id="budget-category"
                      value={budgetCategory}
                      onChange={(e) => setBudgetCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="Events">Events</option>
                      <option value="Equipment">Equipment</option>
                      <option value="Lab Supplies">Lab Supplies</option>
                      <option value="Grants">Grants</option>
                      <option value="Fundraising">Fundraising</option>
                      <option value="General">General</option>
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="budget-desc"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Note / Reason
                    </label>
                    <input
                      id="budget-desc"
                      type="text"
                      value={budgetDesc}
                      onChange={(e) => setBudgetDesc(e.target.value)}
                      placeholder="Event or item note"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleBudgetAction('add')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/90 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Money</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBudgetAction('remove')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/90 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-rose-400 transition-colors whitespace-nowrap"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {timeline.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Date</th>
                      <th className="py-2.5 pr-4 font-medium">Category</th>
                      <th className="py-2.5 pr-4 font-medium">Description</th>
                      <th className="py-2.5 pr-4 font-medium">Updated By</th>
                      <th className="py-2.5 pr-4 font-medium text-right">Change</th>
                      <th className="py-2.5 font-medium text-right">Balance</th>
                      {perms.canEditBudget && (
                        <th className="py-2.5 pl-4 font-medium text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {[...timeline].reverse().map((row) => {
                      const isEditing = editingBudgetId === row.id;
                      return (
                        <tr key={row.id} className="hover:bg-slate-800/30">
                          <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="date"
                                value={editBudgetDate}
                                onChange={(e) => setEditBudgetDate(e.target.value)}
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              row.date
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-400 whitespace-nowrap">
                            {isEditing ? (
                              <select
                                value={editBudgetCategory}
                                onChange={(e) => setEditBudgetCategory(e.target.value)}
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              >
                                <option value="Events">Events</option>
                                <option value="Equipment">Equipment</option>
                                <option value="Lab Supplies">Lab Supplies</option>
                                <option value="Grants">Grants</option>
                                <option value="Fundraising">Fundraising</option>
                                <option value="General">General</option>
                              </select>
                            ) : (
                              row.category || 'General'
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-200">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editBudgetDesc}
                                onChange={(e) => setEditBudgetDesc(e.target.value)}
                                className="w-full min-w-[140px] rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              row.description
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-400">
                            {row.updatedBy}
                          </td>
                          <td
                            className={`py-2.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap ${
                              row.type === 'add' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <select
                                  value={editBudgetType}
                                  onChange={(e) =>
                                    setEditBudgetType(e.target.value as 'add' | 'remove')
                                  }
                                  className="rounded border border-slate-600 bg-[#07090E] px-1.5 py-1 text-xs text-slate-100"
                                >
                                  <option value="add">+</option>
                                  <option value="remove">-</option>
                                </select>
                                <input
                                  type="number"
                                  min="1"
                                  step="any"
                                  value={editBudgetAmount}
                                  onChange={(e) => setEditBudgetAmount(e.target.value)}
                                  className="w-24 rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-right text-xs text-slate-100"
                                />
                              </div>
                            ) : (
                              <>
                                {row.type === 'add' ? '+' : '-'}
                                {row.amount.toLocaleString()}
                              </>
                            )}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                            {row.runningBalance.toLocaleString()}
                          </td>
                          {perms.canEditBudget && (
                            <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const numeric = Number(editBudgetAmount);
                                        if (!numeric || numeric <= 0 || !editBudgetDate) return;
                                        await onUpdateBudgetEntry({
                                          id: row.id,
                                          date: editBudgetDate,
                                          type: editBudgetType,
                                          amount: numeric,
                                          description:
                                            editBudgetDesc.trim() || 'Budget Adjustment',
                                          category: editBudgetCategory,
                                          updatedBy: currentMember.name,
                                        });
                                        setEditingBudgetId(null);
                                        onNotify?.('Budget entry updated.');
                                      }}
                                      className="rounded bg-cyan-500 px-2 py-1 text-[11px] font-semibold text-slate-950"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBudgetId(null)}
                                      className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingBudgetId(row.id);
                                        setEditBudgetDate(row.date);
                                        setEditBudgetType(row.type);
                                        setEditBudgetAmount(String(row.amount));
                                        setEditBudgetCategory(row.category || 'General');
                                        setEditBudgetDesc(row.description);
                                      }}
                                      aria-label={`Edit budget entry ${row.description}`}
                                      className="inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-300"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onDeleteBudgetEntry(row);
                                        onNotify?.(
                                          `Removed budget entry "${row.description}".`,
                                        );
                                      }}
                                      aria-label={`Delete budget entry ${row.description}`}
                                      className="inline-flex items-center justify-center rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* PENDING PROJECTS */}
          <section
            aria-labelledby="pending-projects-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2
                  id="pending-projects-heading"
                  className="font-display text-2xl font-semibold text-slate-100"
                >
                  Pending projects
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Upcoming planned projects, approval status, and scheduled venue.
                </p>
              </div>

              {pendingProjects.length > 0 && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder="Search projects..."
                      aria-label="Search pending projects"
                      className="w-44 rounded-lg border border-slate-700/80 bg-[#070B14]/80 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-700/80 bg-[#070B14]/80 p-0.5 text-[11px]">
                    {(['all', 'approved', 'pending', 'denied'] as const).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setProjectFilter(status)}
                          className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors whitespace-nowrap ${
                            projectFilter === status
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {status}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>

            {pendingProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-8 text-center text-sm text-slate-500">
                No pending projects scheduled yet.
              </div>
            ) : filteredPendingProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-8 text-center text-sm text-slate-400">
                No projects match the current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Date</th>
                      <th className="py-2.5 pr-4 font-medium">Name</th>
                      <th className="py-2.5 pr-4 font-medium">Permission</th>
                      <th className="py-2.5 pr-4 font-medium">Place</th>
                      {perms.canEditProjects && (
                        <th className="py-2.5 font-medium text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredPendingProjects.map((project) => {
                      const isEditing = editingPendingId === project.id;
                      return (
                        <tr key={project.id} className="hover:bg-slate-800/30">
                          <td className="py-3 pr-4 font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap">
                            {isEditing ? (
                              <input
                                type="date"
                                value={editPendingDate}
                                onChange={(e) => setEditPendingDate(e.target.value)}
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              project.date
                            )}
                          </td>
                          <td className="py-3 pr-4 font-medium text-slate-100">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editPendingName}
                                onChange={(e) => setEditPendingName(e.target.value)}
                                className="w-full min-w-[150px] rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              project.name
                            )}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap">
                            {isEditing ? (
                              <select
                                value={editPendingPerm}
                                onChange={(e) =>
                                  setEditPendingPerm(e.target.value as ProjectPermission)
                                }
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              >
                                <option value="pending">Pending</option>
                                <option value="approved">Approved</option>
                                <option value="denied">Denied</option>
                              </select>
                            ) : perms.canEditProjects ? (
                              <div className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#07090E] p-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePendingProject({
                                      ...project,
                                      permission: 'approved',
                                    })
                                  }
                                  aria-label="Mark permission approved"
                                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                                    project.permission === 'approved'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  ✓
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePendingProject({
                                      ...project,
                                      permission: 'pending',
                                    })
                                  }
                                  aria-label="Mark permission pending"
                                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                                    project.permission === 'pending'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  •
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePendingProject({
                                      ...project,
                                      permission: 'denied',
                                    })
                                  }
                                  aria-label="Mark permission denied"
                                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                                    project.permission === 'denied'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                  project.permission === 'approved'
                                    ? 'text-emerald-400'
                                    : project.permission === 'denied'
                                      ? 'text-rose-400'
                                      : 'text-amber-400'
                                }`}
                              >
                                {project.permission === 'approved' && (
                                  <>
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Approved</span>
                                  </>
                                )}
                                {project.permission === 'denied' && (
                                  <>
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Not Approved</span>
                                  </>
                                )}
                                {project.permission === 'pending' && (
                                  <span>Pending</span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-300">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editPendingPlace}
                                onChange={(e) => setEditPendingPlace(e.target.value)}
                                className="w-full min-w-[130px] rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              project.place
                            )}
                          </td>
                          {perms.canEditProjects && (
                            <td className="py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!editPendingName.trim() || !editPendingDate) return;
                                        await onUpdatePendingProject({
                                          ...project,
                                          name: editPendingName.trim(),
                                          date: editPendingDate,
                                          place: editPendingPlace.trim() || 'TBD',
                                          permission: editPendingPerm,
                                        });
                                        setEditingPendingId(null);
                                        onNotify?.(`Updated project "${editPendingName.trim()}".`);
                                      }}
                                      className="rounded bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingPendingId(null)}
                                      className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingPendingId(project.id);
                                        setEditPendingName(project.name);
                                        setEditPendingDate(project.date);
                                        setEditPendingPlace(project.place);
                                        setEditPendingPerm(project.permission);
                                      }}
                                      aria-label={`Edit ${project.name}`}
                                      className="rounded p-1.5 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-300"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onMarkProjectDone(project);
                                        onNotify?.(
                                          `Marked "${project.name}" as completed.`,
                                        );
                                      }}
                                      className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                                    >
                                      Mark Done
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onDeletePendingProject(project);
                                        onNotify?.(
                                          `Removed pending project "${project.name}".`,
                                        );
                                      }}
                                      aria-label={`Delete ${project.name}`}
                                      className="rounded p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {perms.canEditProjects && (
              <form
                onSubmit={handleAddPending}
                className="rounded-lg border border-slate-800 bg-[#07090E] p-4"
              >
                <p className="mb-3 text-xs font-medium text-slate-300">
                  Add Pending Project
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="pend-name"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Project Name
                    </label>
                    <input
                      id="pend-name"
                      type="text"
                      required
                      value={projName}
                      onChange={(e) => setProjName(e.target.value)}
                      placeholder="Project name"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="pend-date"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Date
                    </label>
                    <input
                      id="pend-date"
                      type="date"
                      required
                      value={projDate}
                      onChange={(e) => setProjDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="pend-place"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Place
                    </label>
                    <input
                      id="pend-place"
                      type="text"
                      value={projPlace}
                      onChange={(e) => setProjPlace(e.target.value)}
                      placeholder="Venue / Lab"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="pend-perm"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Permission
                    </label>
                    <select
                      id="pend-perm"
                      value={projPermission}
                      onChange={(e) =>
                        setProjPermission(e.target.value as ProjectPermission)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">✓ Approved</option>
                      <option value="denied">✕ Denied</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1">
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          {/* COMPLETED PROJECTS & PHOTOS */}
          <section
            aria-labelledby="done-projects-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="border-b border-slate-800 pb-4">
              <h2
                id="done-projects-heading"
                className="font-display text-2xl font-semibold text-slate-100"
              >
                Projects that have done
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Completed projects archive and uploaded event photography (synced across devices).
              </p>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
              >
                {uploadError}
              </div>
            )}

            {completedProjects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-8 text-center text-sm text-slate-500">
                No completed projects logged yet.
              </div>
            ) : (
              <div className="space-y-4">
                {completedProjects.map((project) => {
                  const isEditingDone = editingDoneId === project.id;
                  return (
                    <article
                      key={project.id}
                      className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-4"
                    >
                      {isEditingDone ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end border-b border-slate-800 pb-4">
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Project Name
                            </label>
                            <input
                              type="text"
                              value={editDoneName}
                              onChange={(e) => setEditDoneName(e.target.value)}
                              className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              value={editDoneDate}
                              onChange={(e) => setEditDoneDate(e.target.value)}
                              className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-1.5 text-xs font-mono text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-4 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!editDoneName.trim() || !editDoneDate) return;
                                await onUpdateCompletedProject({
                                  id: project.id,
                                  name: editDoneName.trim(),
                                  date: editDoneDate,
                                  summary: editDoneSummary.trim() || undefined,
                                });
                                setEditingDoneId(null);
                                onNotify?.(`Updated "${editDoneName.trim()}".`);
                              }}
                              className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                            >
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDoneId(null)}
                              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                          <div className="sm:col-span-12">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Summary (optional)
                            </label>
                            <input
                              type="text"
                              value={editDoneSummary}
                              onChange={(e) => setEditDoneSummary(e.target.value)}
                              placeholder="Brief description shown in the public gallery"
                              className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-base font-semibold text-slate-100">
                              {project.name}
                            </h3>
                            <p className="text-xs font-mono tabular-nums text-slate-400">
                              {project.date}
                            </p>
                            {project.summary && (
                              <p className="mt-1 text-xs text-slate-300">
                                {project.summary}
                              </p>
                            )}
                          </div>

                          {perms.canEditProjects && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDoneId(project.id);
                                  setEditDoneName(project.name);
                                  setEditDoneDate(project.date);
                                  setEditDoneSummary(project.summary ?? '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors">
                                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>+ Add Photos</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  onChange={(e) => handlePhotoUpload(project, e)}
                                  className="sr-only"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteCompletedProject(project);
                                  onNotify?.(
                                    `Removed completed project "${project.name}".`,
                                  );
                                }}
                                aria-label={`Remove ${project.name}`}
                                className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {project.photos.length > 0 ? (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {project.photos.map((photo) => (
                            <div
                              key={photo.id}
                              className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-slate-800 bg-[#0F141F]"
                            >
                              <img
                                src={photo.dataUrl}
                                alt={photo.caption || project.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                              {perms.canEditProjects && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRemovePhotoFromCompletedProject(
                                      project.id,
                                      photo.id,
                                    )
                                  }
                                  aria-label="Remove photo"
                                  className="absolute right-1.5 top-1.5 rounded bg-black/75 p-1.5 text-slate-200 sm:opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:text-rose-300"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          No photos uploaded for this project yet.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {perms.canEditProjects && (
              <form
                onSubmit={handleAddDoneProject}
                className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-3"
              >
                <p className="text-xs font-medium text-slate-300">
                  Log Completed Project
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="done-name"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Project Name
                    </label>
                    <input
                      id="done-name"
                      type="text"
                      required
                      value={doneName}
                      onChange={(e) => setDoneName(e.target.value)}
                      placeholder="Completed project name"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="done-date"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Date
                    </label>
                    <input
                      id="done-date"
                      type="date"
                      required
                      value={doneDate}
                      onChange={(e) => setDoneDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="done-summary"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Summary (Optional)
                    </label>
                    <input
                      id="done-summary"
                      type="text"
                      value={doneSummary}
                      onChange={(e) => setDoneSummary(e.target.value)}
                      placeholder="Short highlight summary"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                    >
                      Add Project
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: EVENTS, HIGHLIGHTS & ANNOUNCEMENTS (Top Board & Admin)     */}
      {/* ================================================================= */}
      {activeTab === 'events' && perms.canEditProjects && (
        <div className="space-y-8">
          <section
            aria-labelledby="events-mgmt-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="events-mgmt-heading"
                  className="font-display text-2xl font-semibold text-slate-100"
                >
                  Event &amp; Announcement Publishing
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Publish, edit, or remove upcoming events, past events, and live homepage announcements.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleCreateEventSubmit}
              className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-4"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <CalendarPlus className="h-3.5 w-3.5 text-cyan-400" />
                <span>Publish New Event or Announcement</span>
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="evt-title"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Title
                  </label>
                  <input
                    id="evt-title"
                    type="text"
                    required
                    value={evtTitle}
                    onChange={(e) => setEvtTitle(e.target.value)}
                    placeholder="Event or announcement title"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="evt-date"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Date
                  </label>
                  <input
                    id="evt-date"
                    type="date"
                    required
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="evt-cat"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Type
                  </label>
                  <select
                    id="evt-cat"
                    value={evtCategory}
                    onChange={(e) =>
                      setEvtCategory(e.target.value as ClubEventCategory)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="upcoming">Upcoming Event</option>
                    <option value="announcement">Announcement</option>
                    <option value="past">Past Event</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="evt-place"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Venue / Location
                  </label>
                  <input
                    id="evt-place"
                    type="text"
                    value={evtPlace}
                    onChange={(e) => setEvtPlace(e.target.value)}
                    placeholder="Main Auditorium / Science Lab"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label
                    htmlFor="evt-desc"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Description
                  </label>
                  <input
                    id="evt-desc"
                    type="text"
                    value={evtDesc}
                    onChange={(e) => setEvtDesc(e.target.value)}
                    placeholder="Brief event summary or instructions for students"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="evt-status"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="evt-status"
                    value={evtStatus}
                    onChange={(e) =>
                      setEvtStatus(e.target.value as ClubEventStatus)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <label className="w-full inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/60">
                    <ImagePlus className="h-3.5 w-3.5 text-cyan-400" />
                    <span>{evtImageUrl ? 'Photo Added' : 'Photo (Opt.)'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) =>
                        handleSingleImagePick(e, (url) => setEvtImageUrl(url))
                      }
                    />
                  </label>
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                  >
                    Publish
                  </button>
                </div>
              </div>
            </form>

            {events.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-8 text-center text-sm text-slate-500">
                No custom events or announcements published yet.
              </div>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => {
                  const isEditingEvt = editingEventId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-slate-800 bg-[#07090E] p-4 text-xs"
                    >
                      {isEditingEvt ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Title
                            </label>
                            <input
                              type="text"
                              value={editEvtTitle}
                              onChange={(e) => setEditEvtTitle(e.target.value)}
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              value={editEvtDate}
                              onChange={(e) => setEditEvtDate(e.target.value)}
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs font-mono text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Type
                            </label>
                            <select
                              value={editEvtCategory}
                              onChange={(e) =>
                                setEditEvtCategory(e.target.value as ClubEventCategory)
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2 py-1.5 text-xs text-slate-100"
                            >
                              <option value="upcoming">Upcoming</option>
                              <option value="announcement">Announcement</option>
                              <option value="past">Past</option>
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Venue / Place
                            </label>
                            <input
                              type="text"
                              value={editEvtPlace}
                              onChange={(e) => setEditEvtPlace(e.target.value)}
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-6">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Description
                            </label>
                            <input
                              type="text"
                              value={editEvtDesc}
                              onChange={(e) => setEditEvtDesc(e.target.value)}
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Status
                            </label>
                            <select
                              value={editEvtStatus}
                              onChange={(e) =>
                                setEditEvtStatus(e.target.value as ClubEventStatus)
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2 py-1.5 text-xs text-slate-100"
                            >
                              <option value="scheduled">Scheduled</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </div>
                          <div className="sm:col-span-4 flex flex-wrap items-end justify-end gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/60">
                              <ImagePlus className="h-3 w-3 text-cyan-400" />
                              <span>{editEvtImageUrl ? 'Change Photo' : 'Add Photo'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) =>
                                  handleSingleImagePick(e, (url) =>
                                    setEditEvtImageUrl(url),
                                  )
                                }
                              />
                            </label>
                            {editEvtImageUrl && (
                              <button
                                type="button"
                                onClick={() => setEditEvtImageUrl('')}
                                className="rounded border border-slate-700 px-2 py-1.5 text-[11px] text-rose-300"
                              >
                                Clear Photo
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                if (!editEvtTitle.trim() || !editEvtDate) return;
                                await onUpdateEvent({
                                  ...ev,
                                  title: editEvtTitle.trim(),
                                  date: editEvtDate,
                                  category: editEvtCategory,
                                  status: editEvtStatus,
                                  place: editEvtPlace.trim() || 'School Grounds',
                                  description: editEvtDesc.trim(),
                                  imageUrl: editEvtImageUrl.trim() || undefined,
                                });
                                setEditingEventId(null);
                                onNotify?.(`Updated "${editEvtTitle.trim()}".`);
                              }}
                              className="rounded bg-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEventId(null)}
                              className="rounded border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {ev.imageUrl && (
                              <img
                                src={ev.imageUrl}
                                alt={ev.title}
                                className="h-12 w-16 rounded object-cover border border-slate-700 shrink-0"
                              />
                            )}
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-slate-400">
                                <span className="text-cyan-400 capitalize font-sans font-semibold">
                                  {ev.category}
                                </span>
                                <span>·</span>
                                <span>{ev.date}</span>
                                <span>·</span>
                                <span className="font-sans text-slate-300">{ev.place}</span>
                              </div>
                              <p className="text-sm font-semibold text-slate-100">
                                {ev.title}
                              </p>
                              {ev.description && (
                                <p className="text-slate-400">{ev.description}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEventId(ev.id);
                                setEditEvtTitle(ev.title);
                                setEditEvtDate(ev.date);
                                setEditEvtCategory(ev.category);
                                setEditEvtStatus(ev.status);
                                setEditEvtPlace(ev.place);
                                setEditEvtDesc(ev.description);
                                setEditEvtImageUrl(ev.imageUrl ?? '');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-400/60 hover:text-cyan-200"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                            <select
                              aria-label={`Status for ${ev.title}`}
                              value={ev.status}
                              onChange={(e) =>
                                onUpdateEvent({
                                  ...ev,
                                  status: e.target.value as ClubEventStatus,
                                })
                              }
                              className="rounded border border-slate-700 bg-[#0F141F] px-2 py-1 text-xs text-slate-200"
                            >
                              <option value="scheduled">Scheduled</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteEvent(ev);
                                onNotify?.(`Removed "${ev.title}".`);
                              }}
                              aria-label={`Delete ${ev.title}`}
                              className="rounded border border-slate-800 p-1.5 text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Featured "Events we have done" Cards & Photos (Every Top Board Officer & Admin) */}
          {perms.canEditProjects && (
            <section
              aria-labelledby="past-highlights-mgmt-heading"
              className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h2
                    id="past-highlights-mgmt-heading"
                    className="font-display text-2xl font-semibold text-slate-100"
                  >
                    Events We Have Done (Photos &amp; Showcase Cards)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Every Top Board member and Admin can add event photos, edit cards, or publish new highlights shown under &ldquo;Events we have done&rdquo; on the Home &amp; Events pages.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onSavePastHighlights(
                        highlightsDraft,
                        'Saved Events We Have Done showcase cards & photos',
                      );
                      onNotify?.('Saved "Events we have done" photos and cards.');
                    }}
                    className="rounded-lg bg-slate-100 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                  >
                    Save All Event Photos &amp; Cards
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {highlightsDraft.length === 0 && (
                  <div className="rounded-lg border border-dashed border-slate-700/80 bg-[#07090E]/70 p-6 text-center text-xs text-slate-400">
                    No &ldquo;Events we have done&rdquo; photo cards yet. Use the form below to publish a past event with photos.
                  </div>
                )}
                {highlightsDraft.map((card, idx) => {
                  const extraPhotos = card.galleryImages ?? [];
                  return (
                    <div
                      key={card.id}
                      className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-4"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                        <div className="sm:col-span-3 space-y-2">
                          <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-slate-700 bg-[#0F141F]">
                            {card.imageUrl ? (
                              <img
                                src={card.imageUrl}
                                alt={card.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[11px] text-slate-500">
                                No Cover Photo
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <label className="flex-1 cursor-pointer rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1.5 text-center text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20">
                              {card.imageUrl ? 'Replace Cover' : 'Add Cover'}
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) =>
                                  handleSingleImagePick(e, async (url) => {
                                    const nextList = highlightsDraft.map((c, i) =>
                                      i === idx ? { ...c, imageUrl: url } : c,
                                    );
                                    setHighlightsDraft(nextList);
                                    await onSavePastHighlights(
                                      nextList,
                                      `Updated cover photo for "${card.title}"`,
                                    );
                                    onNotify?.(`Updated photo for "${card.title}".`);
                                  })
                                }
                              />
                            </label>
                            <label className="flex-1 cursor-pointer rounded border border-slate-700 bg-[#0F141F] px-2 py-1.5 text-center text-[11px] font-medium text-slate-200 hover:border-cyan-400/60">
                              + Add Photos
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="sr-only"
                                onChange={(e) =>
                                  handleMultiImagePick(e, async (urls) => {
                                    const nextList = highlightsDraft.map((c, i) => {
                                      if (i !== idx) return c;
                                      const existingCover = c.imageUrl || urls[0] || '';
                                      const extras = c.imageUrl ? urls : urls.slice(1);
                                      const mergedGallery = [
                                        ...(c.galleryImages ?? []),
                                        ...extras,
                                      ].slice(0, 12);
                                      return {
                                        ...c,
                                        imageUrl: existingCover,
                                        galleryImages: mergedGallery,
                                      };
                                    });
                                    setHighlightsDraft(nextList);
                                    await onSavePastHighlights(
                                      nextList,
                                      `Added ${urls.length} photo(s) to "${card.title}"`,
                                    );
                                    onNotify?.(
                                      `Added ${urls.length} ${urls.length === 1 ? 'photo' : 'photos'} to "${card.title}".`,
                                    );
                                  })
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div className="sm:col-span-9 grid grid-cols-1 gap-3 sm:grid-cols-12">
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Category Label
                            </label>
                            <input
                              type="text"
                              value={card.slotLabel}
                              onChange={(e) =>
                                setHighlightsDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, slotLabel: e.target.value } : c,
                                  ),
                                )
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Event Title
                            </label>
                            <input
                              type="text"
                              value={card.title}
                              onChange={(e) =>
                                setHighlightsDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, title: e.target.value } : c,
                                  ),
                                )
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Date
                            </label>
                            <input
                              type="date"
                              value={card.date}
                              onChange={(e) =>
                                setHighlightsDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, date: e.target.value } : c,
                                  ),
                                )
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2 py-1.5 text-xs font-mono text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Place
                            </label>
                            <input
                              type="text"
                              value={card.place}
                              onChange={(e) =>
                                setHighlightsDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx ? { ...c, place: e.target.value } : c,
                                  ),
                                )
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-10">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Description
                            </label>
                            <textarea
                              rows={2}
                              value={card.description}
                              onChange={(e) =>
                                setHighlightsDraft((prev) =>
                                  prev.map((c, i) =>
                                    i === idx
                                      ? { ...c, description: e.target.value }
                                      : c,
                                  ),
                                )
                              }
                              className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-2 flex items-end justify-end">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextList = highlightsDraft.filter(
                                  (_, i) => i !== idx,
                                );
                                setHighlightsDraft(nextList);
                                await onSavePastHighlights(
                                  nextList,
                                  `Removed past event card "${card.title}"`,
                                );
                                onNotify?.(`Removed "${card.title}".`);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-800 px-3 py-1.5 text-xs text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {extraPhotos.length > 0 && (
                        <div className="border-t border-slate-800/80 pt-3">
                          <p className="text-[11px] text-slate-400 mb-2">
                            Additional Event Photos ({extraPhotos.length})
                          </p>
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                            {extraPhotos.map((photoUrl, pIdx) => (
                              <div
                                key={`${card.id}-extra-${pIdx}`}
                                className="group relative aspect-[4/3] overflow-hidden rounded border border-slate-800 bg-[#0F141F]"
                              >
                                <img
                                  src={photoUrl}
                                  alt={`${card.title} photo ${pIdx + 2}`}
                                  className="h-full w-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextList = highlightsDraft.map((c, i) =>
                                      i === idx
                                        ? {
                                            ...c,
                                            galleryImages: (c.galleryImages ?? []).filter(
                                              (_, j) => j !== pIdx,
                                            ),
                                          }
                                        : c,
                                    );
                                    setHighlightsDraft(nextList);
                                    await onSavePastHighlights(
                                      nextList,
                                      `Removed extra photo from "${card.title}"`,
                                    );
                                  }}
                                  aria-label="Remove event photo"
                                  className="absolute right-1 top-1 rounded bg-black/75 p-1 text-slate-200 hover:text-rose-300"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add New Showcase Card */}
              <form
                onSubmit={async (e: FormEvent) => {
                  e.preventDefault();
                  if (!newHighlightTitle.trim()) return;
                  const coverUrl =
                    newHighlightImage || newHighlightGallery[0] || '';
                  const extras = newHighlightImage
                    ? newHighlightGallery
                    : newHighlightGallery.slice(1);
                  const nextCard: PastEventHighlight = {
                    id: createClientId('past'),
                    slotLabel: newHighlightSlot.trim() || 'Science',
                    title: newHighlightTitle.trim(),
                    date: newHighlightDate,
                    place: newHighlightPlace.trim() || 'School Grounds',
                    description: newHighlightDesc.trim(),
                    imageUrl: coverUrl,
                    ...(extras.length > 0 ? { galleryImages: extras } : {}),
                  };
                  const nextList = [...highlightsDraft, nextCard].slice(0, 15);
                  setHighlightsDraft(nextList);
                  await onSavePastHighlights(
                    nextList,
                    `Added past showcase "${nextCard.title}"`,
                  );
                  onNotify?.(`Added "${nextCard.title}" to Events we have done.`);
                  setNewHighlightTitle('');
                  setNewHighlightSlot('');
                  setNewHighlightPlace('');
                  setNewHighlightDesc('');
                  setNewHighlightImage('');
                  setNewHighlightGallery([]);
                }}
                className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-3"
              >
                <p className="text-xs font-medium text-slate-300">
                  Add New &ldquo;Events we have done&rdquo; Card &amp; Photos
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={newHighlightSlot}
                      onChange={(e) => setNewHighlightSlot(e.target.value)}
                      placeholder="Label (e.g. Biology)"
                      className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      required
                      value={newHighlightTitle}
                      onChange={(e) => setNewHighlightTitle(e.target.value)}
                      placeholder="Event title"
                      className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="date"
                      value={newHighlightDate}
                      onChange={(e) => setNewHighlightDate(e.target.value)}
                      className="w-full rounded border border-slate-700 bg-[#0F141F] px-2 py-2 text-xs font-mono text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={newHighlightPlace}
                      onChange={(e) => setNewHighlightPlace(e.target.value)}
                      placeholder="Venue"
                      className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="w-full inline-flex cursor-pointer items-center justify-center gap-1 rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-200 hover:border-cyan-400/60">
                      <ImagePlus className="h-3.5 w-3.5 text-cyan-400" />
                      <span>
                        {newHighlightImage || newHighlightGallery.length > 0
                          ? `${(newHighlightImage ? 1 : 0) + newHighlightGallery.length} Photo(s)`
                          : 'Add Photos'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={(e) =>
                          handleMultiImagePick(e, (urls) => {
                            if (!newHighlightImage && urls.length > 0) {
                              setNewHighlightImage(urls[0]);
                              setNewHighlightGallery((prev) => [
                                ...prev,
                                ...urls.slice(1),
                              ]);
                            } else {
                              setNewHighlightGallery((prev) => [
                                ...prev,
                                ...urls,
                              ]);
                            }
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="sm:col-span-10">
                    <input
                      type="text"
                      value={newHighlightDesc}
                      onChange={(e) => setNewHighlightDesc(e.target.value)}
                      placeholder="Description of what students accomplished"
                      className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
                    >
                      Add Card
                    </button>
                  </div>
                </div>
              </form>
            </section>
          )}

          {/* Club Introduction Editor (Admin & Top Board) */}
          <section
            aria-labelledby="board-intro-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="border-b border-slate-800 pb-4">
              <h2
                id="board-intro-heading"
                className="font-display text-2xl font-semibold text-slate-100"
              >
                Club Introduction (Homepage)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Admin and Top Board officers can update the public club introduction shown on the homepage (separate paragraphs with a blank line).
              </p>
            </div>

            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                const paragraphs = introText
                  .split(/\n\s*\n/)
                  .map((p) => p.trim())
                  .filter(Boolean);
                await onSaveIntroduction(
                  introHeading.trim() || 'Introduction',
                  paragraphs,
                );
                onNotify?.('Club introduction updated.');
              }}
              className="space-y-4 rounded-lg border border-slate-800 bg-[#07090E] p-4"
            >
              <div>
                <label
                  htmlFor="board-intro-title"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Introduction Heading
                </label>
                <input
                  id="board-intro-title"
                  type="text"
                  value={introHeading}
                  onChange={(e) => setIntroHeading(e.target.value)}
                  placeholder="Introduction"
                  className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="board-intro-body"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Introduction Paragraphs
                </label>
                <textarea
                  id="board-intro-body"
                  rows={5}
                  value={introText}
                  onChange={(e) => setIntroText(e.target.value)}
                  placeholder="Write the club introduction..."
                  className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none leading-relaxed"
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setIntroHeading(PUBLIC_INTRODUCTION.heading);
                    setIntroText(PUBLIC_INTRODUCTION.paragraphs.join('\n\n'));
                    await onSaveIntroduction(
                      PUBLIC_INTRODUCTION.heading,
                      PUBLIC_INTRODUCTION.paragraphs,
                    );
                    onNotify?.('Club introduction reset to default.');
                  }}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-slate-100"
                >
                  Reset Introduction
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  Save Introduction
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: FINANCIAL REPORTS & ACTIVITY AUDIT LOGS                    */}
      {/* ================================================================= */}
      {activeTab === 'reports' && (
        <div className="space-y-8">
          <section
            aria-labelledby="financial-reports-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="financial-reports-heading"
                  className="font-display text-2xl font-semibold text-slate-100 print-dark-text"
                >
                  Monthly &amp; Annual Financial Reports
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Sivali Junior Science Club · Generated {new Date().toISOString().slice(0, 10)} · Current Balance: LKR{' '}
                  {currentBalance.toLocaleString()}
                </p>
              </div>
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportBudgetCsv}
                  disabled={timeline.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B14] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/60 disabled:opacity-40"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </div>

            {budgetEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-8 text-center text-sm text-slate-500">
                No budget transactions recorded yet.
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-3">
                  <h3 className="font-display text-sm font-semibold text-cyan-300 print-dark-text">
                    Monthly Breakdown
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Month</th>
                          <th className="py-2 pr-3 font-medium text-right">Inflow</th>
                          <th className="py-2 pr-3 font-medium text-right">Outflow</th>
                          <th className="py-2 font-medium text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                        {monthly.map((row) => (
                          <tr key={row.period}>
                            <td className="py-2 pr-3 text-slate-200 print-dark-text">
                              {row.period}
                            </td>
                            <td className="py-2 pr-3 text-right text-emerald-400">
                              +{row.inflow.toLocaleString()}
                            </td>
                            <td className="py-2 pr-3 text-right text-rose-400">
                              -{row.outflow.toLocaleString()}
                            </td>
                            <td className="py-2 text-right text-slate-100 print-dark-text">
                              {row.net >= 0 ? '+' : ''}
                              {row.net.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="font-display text-sm font-semibold text-cyan-300 print-dark-text">
                    Annual Summary
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Year</th>
                          <th className="py-2 pr-3 font-medium text-right">Inflow</th>
                          <th className="py-2 pr-3 font-medium text-right">Outflow</th>
                          <th className="py-2 font-medium text-right">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                        {annual.map((row) => (
                          <tr key={row.period}>
                            <td className="py-2 pr-3 text-slate-200 print-dark-text">
                              {row.period}
                            </td>
                            <td className="py-2 pr-3 text-right text-emerald-400">
                              +{row.inflow.toLocaleString()}
                            </td>
                            <td className="py-2 pr-3 text-right text-rose-400">
                              -{row.outflow.toLocaleString()}
                            </td>
                            <td className="py-2 text-right text-slate-100 print-dark-text">
                              {row.net >= 0 ? '+' : ''}
                              {row.net.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Activity Audit Logs */}
          <section
            aria-labelledby="activity-logs-heading"
            className="glass-panel no-print rounded-lg p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="activity-logs-heading"
                  className="font-display text-xl font-semibold text-slate-100 flex items-center gap-2"
                >
                  <Activity className="h-4 w-4 text-cyan-400" />
                  <span>Activity Audit History</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Immutable log of operational, financial, and administrative updates.
                </p>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search audit logs..."
                  aria-label="Search activity logs"
                  className="w-52 rounded-lg border border-slate-700/80 bg-[#070B14]/80 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-6 text-center text-xs text-slate-500">
                No activity logs recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70 max-h-96 overflow-y-auto pr-1">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-cyan-300">
                        {log.action}
                      </span>
                      <span className="mx-2 text-slate-500">·</span>
                      <span className="text-slate-200">{log.targetSummary}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px] shrink-0">
                      <span className="font-sans text-slate-300">
                        {log.actorName} ({log.actorRole})
                      </span>
                      <span>·</span>
                      <span>{log.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: ADMIN & SITE SETTINGS                                      */}
      {/* ================================================================= */}
      {activeTab === 'admin' && perms.canManageUsers && (
        <div className="space-y-8">
          {/* Student Registrations Approval Inbox */}
          <section
            aria-labelledby="registrations-inbox-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="registrations-inbox-heading"
                  className="font-display text-xl font-semibold text-slate-100"
                >
                  Student Registrations
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {pendingRegCount} pending · {approvedRegCount} approved ·{' '}
                  {registrations.length} total applications
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Search student or ref..."
                    aria-label="Search student registrations"
                    className="w-44 rounded-md border border-slate-700/80 bg-[#070B14]/80 py-1 pl-8 pr-2.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="inline-flex rounded-lg border border-slate-700/80 bg-[#070B14]/80 p-0.5 text-[11px]">
                  {(['all', 'pending', 'approved', 'rejected'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setRegFilter(st)}
                        className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                          regFilter === st
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ),
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleExportRegistrationsCsv}
                  disabled={filteredRegistrations.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#070B14]/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {filteredRegistrations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-6 text-center text-xs text-slate-500">
                No student registrations match the selected filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRegistrations.map((reg) => (
                  <div
                    key={reg.id}
                    className="rounded-lg border border-slate-800 bg-[#07090E] p-4 text-xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-cyan-300 font-semibold">
                            {reg.refNumber}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-sm font-semibold text-slate-100">
                            {reg.fullName}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-300">{reg.grade}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-cyan-400">{reg.interest}</span>
                        </div>
                        <p className="font-mono text-slate-400">
                          Contact: {reg.contact} · Submitted {reg.submittedAt} ·
                          Guardian Consent: {reg.guardianConsent ? 'Yes' : 'No'}
                        </p>
                        {reg.motivation && (
                          <p className="pt-1 text-slate-300 leading-relaxed">
                            {reg.motivation}
                          </p>
                        )}
                      </div>

                      <span
                        className={`font-semibold uppercase tracking-wide shrink-0 ${
                          reg.status === 'approved'
                            ? 'text-emerald-400'
                            : reg.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {reg.status}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-800/70">
                      <input
                        type="text"
                        value={reviewNotes[reg.id] ?? reg.reviewNote ?? ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [reg.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional review note..."
                        aria-label={`Review note for ${reg.fullName}`}
                        className="flex-1 rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await onReviewRegistration(
                              reg,
                              'approved',
                              reviewNotes[reg.id] ?? reg.reviewNote ?? '',
                            );
                            onNotify?.(`Approved ${reg.fullName} (${reg.refNumber}).`);
                          }}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onReviewRegistration(
                              reg,
                              'rejected',
                              reviewNotes[reg.id] ?? reg.reviewNote ?? '',
                            );
                            onNotify?.(`Rejected ${reg.fullName} (${reg.refNumber}).`);
                          }}
                          className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteRegistration(reg);
                            onNotify?.(`Deleted application ${reg.refNumber}.`);
                          }}
                          aria-label={`Delete registration ${reg.refNumber}`}
                          className="rounded border border-slate-800 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top Board, Committees & Role Access Control (Names, Roles & Passwords) */}
          <section
            aria-labelledby="admin-members-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="admin-members-heading"
                  className="font-display text-2xl font-semibold text-slate-100"
                >
                  Top Board, Committees &amp; Passwords
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Edit Top Board names, roles, and passwords (updates the public officer directory automatically), and manage Committees or Committee passwords.
                </p>
              </div>

              <div className="inline-flex flex-wrap rounded-lg border border-slate-700/80 bg-[#070B14]/80 p-0.5 text-[11px] self-start sm:self-auto">
                {(
                  [
                    ['all', `All (${members.length})`],
                    ['top-board', `Top Board (${topBoardCount})`],
                    ['committee', `Committees (${committeeCount})`],
                    ['admin', `Admin (${adminCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMemberGroupFilter(key)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      memberGroupFilter === key
                        ? 'bg-slate-100 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleCreateMember}
              className="rounded-lg border border-slate-800 bg-[#07090E] p-4 space-y-3"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <UserPlus className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <span>Add Top Board Officer or Committee Account</span>
              </p>

              {memberActionError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                >
                  {memberActionError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-3">
                  <label
                    htmlFor="admin-new-name"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    {newMemberTier === 'committee'
                      ? 'Committee / Member Name'
                      : 'Login Name'}
                  </label>
                  <input
                    id="admin-new-name"
                    type="text"
                    required
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder={
                      newMemberTier === 'committee'
                        ? 'e.g. Science Committee'
                        : 'e.g. Randula Sehas'
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="admin-new-password"
                      className="block text-xs text-slate-400"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={generateRandomPassword}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300"
                    >
                      Generate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="admin-new-password"
                      type={showNewMemberPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newMemberPassword}
                      onChange={(e) => setNewMemberPassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] py-2 pl-3 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowNewMemberPassword((prev) => !prev)
                      }
                      aria-label={
                        showNewMemberPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    >
                      {showNewMemberPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-new-tier"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Access Group
                  </label>
                  <select
                    id="admin-new-tier"
                    value={newMemberTier}
                    onChange={(e) => {
                      const nextTier = e.target.value as MemberTier;
                      setNewMemberTier(nextTier);
                      if (nextTier === 'committee') {
                        setNewMemberRole('Committee Member');
                      } else if (
                        nextTier === 'top-board' &&
                        newMemberRole === 'Committee Member'
                      ) {
                        setNewMemberRole('Coordinator');
                      }
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="committee">Committee (Read-Only)</option>
                    <option value="top-board">Top Board</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-new-role"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Role Title
                  </label>
                  <select
                    id="admin-new-role"
                    value={newMemberTier === 'admin' ? 'Admin' : newMemberRole}
                    disabled={newMemberTier === 'admin'}
                    onChange={(e) => setNewMemberRole(e.target.value as ClubRole)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-sm text-slate-100 disabled:opacity-50 focus:border-cyan-500 focus:outline-none"
                  >
                    {CLUB_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={creatingMember}
                    className="w-full rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
                  >
                    {creatingMember ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
              </div>
            </form>

            {filteredMembers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#07090E] py-6 text-center text-xs text-slate-400">
                No accounts in this group yet. Use the form above to add Top Board officers or Committees.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">Name</th>
                      <th className="py-2.5 pr-4 font-medium">Group</th>
                      <th className="py-2.5 pr-4 font-medium">Role</th>
                      <th className="py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredMembers.map((member) => {
                      const isEditingInfo = editingMemberId === member.id;
                      const isChangingPass = passwordEditMemberId === member.id;
                      const cannotRemove =
                        member.tier === 'admin' && adminCount <= 1;

                      return (
                        <tr key={member.id} className="hover:bg-slate-800/30">
                          <td className="py-3 pr-4 font-medium text-slate-100">
                            {isEditingInfo ? (
                              <input
                                type="text"
                                value={editMemberName}
                                onChange={(e) => setEditMemberName(e.target.value)}
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              />
                            ) : (
                              member.name
                            )}
                          </td>
                          <td className="py-3 pr-4 text-slate-300 capitalize">
                            {isEditingInfo ? (
                              <select
                                value={editMemberTier}
                                onChange={(e) => {
                                  const nextTier = e.target.value as MemberTier;
                                  setEditMemberTier(nextTier);
                                  if (nextTier === 'committee') {
                                    setEditMemberRole('Committee Member');
                                  } else if (nextTier === 'admin') {
                                    setEditMemberRole('Admin');
                                  } else if (
                                    nextTier === 'top-board' &&
                                    (editMemberRole === 'Committee Member' ||
                                      editMemberRole === 'Admin')
                                  ) {
                                    setEditMemberRole('Coordinator');
                                  }
                                }}
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              >
                                <option value="committee">Committee</option>
                                <option value="top-board">Top Board</option>
                                <option value="admin">Admin</option>
                              </select>
                            ) : (
                              member.tier.replace('-', ' ')
                            )}
                          </td>
                          <td className="py-3 pr-4 text-slate-300">
                            {isEditingInfo ? (
                              <select
                                value={
                                  editMemberTier === 'admin'
                                    ? 'Admin'
                                    : editMemberRole
                                }
                                disabled={editMemberTier === 'admin'}
                                onChange={(e) =>
                                  setEditMemberRole(e.target.value as ClubRole)
                                }
                                className="rounded border border-slate-600 bg-[#07090E] px-2 py-1 text-xs text-slate-100"
                              >
                                {CLUB_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              member.role
                            )}
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            {isChangingPass ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  minLength={6}
                                  value={memberNewPassword}
                                  onChange={(e) =>
                                    setMemberNewPassword(e.target.value)
                                  }
                                  placeholder="New password (min 6)"
                                  aria-label={`New password for ${member.name}`}
                                  className="w-36 rounded border border-cyan-500/60 bg-[#07090E] px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={savingMemberPassword}
                                  onClick={() => handleSaveMemberPassword(member)}
                                  className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-white disabled:opacity-60"
                                >
                                  {savingMemberPassword ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPasswordEditMemberId(null);
                                    setMemberNewPassword('');
                                  }}
                                  className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                {isEditingInfo ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveMemberEdit(member)}
                                      className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-white"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMemberId(null)}
                                      className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startEditMember(member)}
                                      className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/60 hover:text-cyan-300"
                                    >
                                      Edit Name / Role
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMemberId(null);
                                        setMemberActionError('');
                                        setPasswordEditMemberId(member.id);
                                        setMemberNewPassword('');
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                                    >
                                      <KeyRound className="h-3 w-3" />
                                      <span>Change Password</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={cannotRemove}
                                      onClick={async () => {
                                        await onDeleteMember(member);
                                        onNotify?.(`Removed ${member.name}.`);
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-slate-800 px-2.5 py-1 text-[11px] text-rose-300 hover:border-rose-500/50 hover:bg-rose-500/10 disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                      <span>Remove</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Teachers-in-Charge Management */}
          <section
            aria-labelledby="admin-teachers-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="border-b border-slate-800 pb-4">
              <h2
                id="admin-teachers-heading"
                className="font-display text-xl font-semibold text-slate-100"
              >
                Teachers-in-Charge
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Manage Teachers-in-Charge shown in the public Contact directory.
              </p>
            </div>

            <div className="space-y-3">
              {siteConfig.teachersInCharge.map((teacher) => (
                <div
                  key={teacher.id}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center rounded-lg border border-slate-800 bg-[#07090E] p-3.5"
                >
                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`tic-label-${teacher.id}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Title / Label
                    </label>
                    <input
                      id={`tic-label-${teacher.id}`}
                      type="text"
                      defaultValue={teacher.label}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next && next !== teacher.label) {
                          onSaveSiteConfig(
                            {
                              ...siteConfig,
                              teachersInCharge: siteConfig.teachersInCharge.map(
                                (t) =>
                                  t.id === teacher.id ? { ...t, label: next } : t,
                              ),
                            },
                            `Updated teacher label for ${teacher.name}`,
                          );
                        }
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <label
                      htmlFor={`tic-name-${teacher.id}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Teacher Name
                    </label>
                    <input
                      id={`tic-name-${teacher.id}`}
                      type="text"
                      defaultValue={teacher.name}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next && next !== teacher.name) {
                          onSaveSiteConfig(
                            {
                              ...siteConfig,
                              teachersInCharge: siteConfig.teachersInCharge.map(
                                (t) =>
                                  t.id === teacher.id ? { ...t, name: next } : t,
                              ),
                            },
                            `Updated Teacher-in-Charge to ${next}`,
                          );
                        }
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex sm:justify-end sm:pt-4">
                    <button
                      type="button"
                      onClick={async () => {
                        await onSaveSiteConfig(
                          {
                            ...siteConfig,
                            teachersInCharge:
                              siteConfig.teachersInCharge.filter(
                                (t) => t.id !== teacher.id,
                              ),
                          },
                          `Removed Teacher-in-Charge ${teacher.name}`,
                        );
                        onNotify?.(`Removed ${teacher.name}.`);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-3 py-2 text-xs text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (!newTeacherName.trim()) return;
                const label =
                  newTeacherLabel.trim() ||
                  `Teacher-in-Charge ${String(siteConfig.teachersInCharge.length + 1).padStart(2, '0')}`;
                const cleanName = newTeacherName.trim();
                await onSaveSiteConfig(
                  {
                    ...siteConfig,
                    teachersInCharge: [
                      ...siteConfig.teachersInCharge,
                      { id: createClientId('tic'), label, name: cleanName },
                    ],
                  },
                  `Added Teacher-in-Charge ${cleanName}`,
                );
                onNotify?.(`Added ${cleanName} to Teachers-in-Charge.`);
                setNewTeacherLabel('');
                setNewTeacherName('');
              }}
              className="rounded-lg border border-slate-800 bg-[#07090E] p-4"
            >
              <p className="mb-3 text-xs font-medium text-slate-300">
                Add Teacher-in-Charge
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label
                    htmlFor="new-tic-label"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Title / Label
                  </label>
                  <input
                    id="new-tic-label"
                    type="text"
                    value={newTeacherLabel}
                    onChange={(e) => setNewTeacherLabel(e.target.value)}
                    placeholder={`Teacher-in-Charge ${String(siteConfig.teachersInCharge.length + 1).padStart(2, '0')}`}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label
                    htmlFor="new-tic-name"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Teacher Name
                  </label>
                  <input
                    id="new-tic-name"
                    type="text"
                    required
                    value={newTeacherName}
                    onChange={(e) => setNewTeacherName(e.target.value)}
                    placeholder="Enter teacher name"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                  >
                    Add Teacher
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Public Club Officers Directory */}
          <section
            aria-labelledby="admin-officers-heading"
            className="glass-panel rounded-lg p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2
                  id="admin-officers-heading"
                  className="font-display text-xl font-semibold text-slate-100"
                >
                  Public Club Officers Roster
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Edit the Club Officers names &amp; roles displayed publicly in the Footer and Role Portals.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setOfficersDraft(DEFAULT_OFFICERS);
                    await onSaveSiteConfig(
                      { ...siteConfig, officers: DEFAULT_OFFICERS },
                      'Reset Public Club Officers roster to default',
                    );
                    onNotify?.('Club Officers roster reset to default.');
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500"
                >
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveSiteConfig(
                      { ...siteConfig, officers: officersDraft },
                      'Updated Public Club Officers roster',
                    );
                    onNotify?.('Public Club Officers roster saved.');
                  }}
                  className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Save Officers Roster
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {officersDraft.map((officer, idx) => (
                <div
                  key={`${officer.role}-${idx}`}
                  className="rounded-lg border border-slate-800 bg-[#07090E] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={officer.role}
                      onChange={(e) =>
                        setOfficersDraft((prev) =>
                          prev.map((o, i) =>
                            i === idx
                              ? { ...o, role: e.target.value as ClubRole }
                              : o,
                          ),
                        )
                      }
                      className="rounded border border-slate-700 bg-[#0F141F] px-2 py-1 text-xs text-cyan-300"
                    >
                      {CLUB_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setOfficersDraft((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      aria-label={`Remove officer ${officer.name}`}
                      className="rounded p-1 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={officer.name}
                    onChange={(e) =>
                      setOfficersDraft((prev) =>
                        prev.map((o, i) =>
                          i === idx ? { ...o, name: e.target.value } : o,
                        ),
                      )
                    }
                    className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>
              ))}
            </div>

            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (!newOfficerName.trim()) return;
                const nextList = [
                  ...officersDraft,
                  { role: newOfficerRole, name: newOfficerName.trim() },
                ].slice(0, 30);
                setOfficersDraft(nextList);
                await onSaveSiteConfig(
                  { ...siteConfig, officers: nextList },
                  `Added public officer ${newOfficerName.trim()} (${newOfficerRole})`,
                );
                onNotify?.(`Added ${newOfficerName.trim()} to Club Officers.`);
                setNewOfficerName('');
              }}
              className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 flex flex-col sm:flex-row gap-2.5 sm:items-end"
            >
              <div className="sm:w-52">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Role
                </label>
                <select
                  value={newOfficerRole}
                  onChange={(e) =>
                    setNewOfficerRole(e.target.value as ClubRole)
                  }
                  className="w-full rounded border border-slate-700 bg-[#0F141F] px-2.5 py-2 text-xs text-slate-100"
                >
                  {CLUB_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Officer Name
                </label>
                <input
                  type="text"
                  required
                  value={newOfficerName}
                  onChange={(e) => setNewOfficerName(e.target.value)}
                  placeholder="Enter student officer name"
                  className="w-full rounded border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 whitespace-nowrap"
              >
                Add Officer
              </button>
            </form>
          </section>

          {/* Homepage Hero, Introduction, Pillars & Database Backup */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section
              aria-labelledby="admin-intro-heading"
              className="glass-panel rounded-lg p-5 sm:p-6 space-y-5 lg:col-span-8"
            >
              <div className="border-b border-slate-800 pb-4">
                <h2
                  id="admin-intro-heading"
                  className="font-display text-xl font-semibold text-slate-100"
                >
                  Homepage Hero &amp; Introduction
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Edit the homepage hero banner and club overview paragraphs (separate with a blank line).
                </p>
              </div>

              <form
                onSubmit={async (e: FormEvent) => {
                  e.preventDefault();
                  const paragraphs = introText
                    .split(/\n\s*\n/)
                    .map((p) => p.trim())
                    .filter(Boolean);
                  try {
                    await onSaveSiteConfig(
                      {
                        ...siteConfig,
                        heroBadge: heroBadge.trim() || DEFAULT_HERO.heroBadge,
                        heroTitle: heroTitle.trim() || DEFAULT_HERO.heroTitle,
                        heroSubtitle:
                          heroSubtitle.trim() || DEFAULT_HERO.heroSubtitle,
                        heroImageUrl: heroImageUrl.trim() || undefined,
                        introHeading: introHeading.trim() || 'Introduction',
                        introParagraphs: paragraphs,
                        introImageUrl: introImageUrl.trim() || undefined,
                        pillars: CLUB_PILLARS,
                      },
                      'Updated Homepage Hero and Introduction',
                    );
                    onNotify?.('Homepage content updated.');
                  } catch (err) {
                    onNotify?.(
                      err instanceof Error
                        ? err.message
                        : 'Unable to save homepage content.',
                    );
                  }
                }}
                className="space-y-4 rounded-lg border border-slate-800 bg-[#07090E] p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="admin-hero-badge"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Hero Subtitle Eyebrow
                    </label>
                    <input
                      id="admin-hero-badge"
                      type="text"
                      value={heroBadge}
                      onChange={(e) => setHeroBadge(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-hero-title"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Hero Main Title
                    </label>
                    <input
                      id="admin-hero-title"
                      type="text"
                      value={heroTitle}
                      onChange={(e) => setHeroTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="admin-hero-sub"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Hero Tagline
                  </label>
                  <textarea
                    id="admin-hero-sub"
                    rows={2}
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-intro-title"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Introduction Heading
                  </label>
                  <input
                    id="admin-intro-title"
                    type="text"
                    value={introHeading}
                    onChange={(e) => setIntroHeading(e.target.value)}
                    placeholder="Introduction"
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-intro-body"
                    className="block text-xs text-slate-400 mb-1"
                  >
                    Introduction Content
                  </label>
                  <textarea
                    id="admin-intro-body"
                    rows={5}
                    value={introText}
                    onChange={(e) => setIntroText(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0F141F] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none leading-relaxed"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-[#0F141F] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-300">
                        Hero Photo (Optional)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <label className="cursor-pointer rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20">
                          {heroImageUrl ? 'Replace' : 'Upload Photo'}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) =>
                              handleSingleImagePick(e, (url) => setHeroImageUrl(url))
                            }
                          />
                        </label>
                        {heroImageUrl && (
                          <button
                            type="button"
                            onClick={() => setHeroImageUrl('')}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:border-rose-500/40"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    {heroImageUrl ? (
                      <img
                        src={heroImageUrl}
                        alt="Hero preview"
                        className="aspect-[16/9] w-full rounded border border-slate-700 object-cover"
                      />
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        No hero photo uploaded. Upload a real club photo if you want it shown beside the hero heading.
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-[#0F141F] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-300">
                        Introduction Photo (Optional)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <label className="cursor-pointer rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20">
                          {introImageUrl ? 'Replace' : 'Upload Photo'}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) =>
                              handleSingleImagePick(e, (url) => setIntroImageUrl(url))
                            }
                          />
                        </label>
                        {introImageUrl && (
                          <button
                            type="button"
                            onClick={() => setIntroImageUrl('')}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:border-rose-500/40"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    {introImageUrl ? (
                      <img
                        src={introImageUrl}
                        alt="Introduction preview"
                        className="aspect-[16/9] w-full rounded border border-slate-700 object-cover"
                      />
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        No introduction photo uploaded. Upload a photo if you want it shown under the Introduction heading.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setHeroBadge(DEFAULT_HERO.heroBadge);
                      setHeroTitle(DEFAULT_HERO.heroTitle);
                      setHeroSubtitle(DEFAULT_HERO.heroSubtitle);
                      setHeroImageUrl('');
                      setIntroHeading(PUBLIC_INTRODUCTION.heading);
                      setIntroText(PUBLIC_INTRODUCTION.paragraphs.join('\n\n'));
                      setIntroImageUrl('');
                      await onSaveSiteConfig(
                        {
                          ...siteConfig,
                          heroBadge: DEFAULT_HERO.heroBadge,
                          heroTitle: DEFAULT_HERO.heroTitle,
                          heroSubtitle: DEFAULT_HERO.heroSubtitle,
                          heroImageUrl: undefined,
                          introHeading: PUBLIC_INTRODUCTION.heading,
                          introParagraphs: PUBLIC_INTRODUCTION.paragraphs,
                          introImageUrl: undefined,
                          pillars: CLUB_PILLARS,
                        },
                        'Reset Homepage Hero & Introduction to default',
                      );
                      onNotify?.('Homepage content reset to default.');
                    }}
                    className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-slate-100"
                  >
                    Reset to Default
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
                  >
                    Save Homepage Content
                  </button>
                </div>
              </form>
            </section>

            {/* Database Backup & Export Card */}
            <section
              aria-labelledby="db-backup-heading"
              className="glass-panel rounded-lg p-5 sm:p-6 space-y-4 lg:col-span-4 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <h2
                  id="db-backup-heading"
                  className="font-display text-xl font-semibold text-slate-100 flex items-center gap-2"
                >
                  <DatabaseBackup className="h-5 w-5 text-cyan-400" />
                  <span>Database Backup</span>
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Download a complete JSON snapshot of club site configuration, events, budget records, pending projects, student registrations, and audit history.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownloadJsonBackup}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-white"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Full JSON Backup</span>
                </button>
                <button
                  type="button"
                  disabled={exportingStaticZip}
                  onClick={handleDownloadStaticSiteZip}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {exportingStaticZip
                      ? 'Building Static ZIP...'
                      : 'Download Static Site (.zip)'}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Upload the Static Site ZIP directly to Rehost.it, Tiiny Host, or Netlify Drop.
                </p>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
