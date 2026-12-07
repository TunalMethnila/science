/**
 * Core TypeScript types and role-based access control definitions
 * for Sivali Junior Science Club.
 */

export const TOP_BOARD_ROLES = [
  'Admin',
  'President',
  'Vice President',
  'Secretary',
  'Vice Secretary',
  'Treasurer',
  'Director',
  'Media Chief',
  'Coordinator',
  'Media Coordinator',
  'Senior Organizer',
] as const;

export const CLUB_ROLES = [...TOP_BOARD_ROLES, 'Committee Member'] as const;

export type ClubRole = (typeof CLUB_ROLES)[number];

/**
 * Membership tier determines server-enforced and UI permissions:
 * - 'admin': Full access (budget, projects, events, members, registrations, config, backups)
 * - 'top-board': Can edit pending/completed projects & events; Treasurer can also edit budget
 * - 'committee': Strictly read-only across all internal dashboard views
 */
export type MemberTier = 'admin' | 'top-board' | 'committee';

export type PortalContext = 'top-board' | 'committee';

export type PageView =
  | 'home'
  | 'events'
  | 'top-board'
  | 'committee'
  | 'register'
  | 'dashboard';

export interface MemberAccount {
  id: string;
  email: string;
  name: string;
  role: ClubRole;
  tier: MemberTier;
  createdAt?: string;
}

export interface BudgetEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'add' | 'remove';
  amount: number;
  description: string;
  category?: string;
  updatedBy: string;
  updatedByUid?: string;
}

export type ProjectPermission = 'approved' | 'pending' | 'denied';

export interface PendingProject {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  permission: ProjectPermission;
  place: string;
  ownerUid?: string;
}

export interface ProjectPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  uploadedByUid?: string;
}

export interface CompletedProject {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  summary?: string;
  photos: ProjectPhoto[];
  createdByUid?: string;
}

export type ClubEventCategory = 'upcoming' | 'past' | 'announcement';
export type ClubEventStatus = 'scheduled' | 'completed' | 'cancelled';

export interface ClubEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  category: ClubEventCategory;
  status: ClubEventStatus;
  place: string;
  description: string;
  imageUrl?: string;
  createdByUid?: string;
}

export type RegistrationStatus = 'pending' | 'approved' | 'rejected';

export interface StudentRegistration {
  id: string;
  refNumber: string;
  fullName: string;
  grade: string;
  contact: string;
  interest: string;
  motivation: string;
  guardianConsent: boolean;
  status: RegistrationStatus;
  reviewNote?: string;
  reviewedBy?: string;
  hashId: string;
  submittedAt: string;
}

export interface ActivityLog {
  id: string;
  action: string;
  targetType: string;
  targetSummary: string;
  actorName: string;
  actorRole: string;
  actorUid: string;
  createdAt: string;
}

export interface TeacherInCharge {
  id: string;
  label: string;
  name: string;
}

export interface PublicOfficer {
  role: ClubRole;
  name: string;
}

export interface ClubIntroduction {
  heading: string;
  paragraphs: string[];
}

export interface ClubPillar {
  index: string;
  title: string;
  description: string;
}

export interface PastEventHighlight {
  id: string;
  slotLabel: string;
  title: string;
  date: string;
  place: string;
  description: string;
  imageUrl: string;
  galleryImages?: string[];
}

export interface SiteConfig {
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl?: string;
  introHeading: string;
  introParagraphs: string[];
  introImageUrl?: string;
  pillars: ClubPillar[];
  pastHighlights: PastEventHighlight[];
  teachersInCharge: TeacherInCharge[];
  officers: PublicOfficer[];
}

export interface RolePermissions {
  canRead: boolean;
  canEditBudget: boolean;
  canEditProjects: boolean;
  canManageUsers: boolean;
  label: string;
}

/**
 * Evaluates role-based permissions for the currently authenticated member.
 */
export function getMemberPermissions(member: MemberAccount | null): RolePermissions {
  if (!member) {
    return {
      canRead: false,
      canEditBudget: false,
      canEditProjects: false,
      canManageUsers: false,
      label: 'Guest',
    };
  }

  if (member.tier === 'admin' || member.role === 'Admin') {
    return {
      canRead: true,
      canEditBudget: true,
      canEditProjects: true,
      canManageUsers: true,
      label: 'Full Admin Access',
    };
  }

  if (member.tier === 'top-board') {
    const isTreasurer = member.role === 'Treasurer';
    return {
      canRead: true,
      canEditBudget: isTreasurer,
      canEditProjects: true,
      canManageUsers: false,
      label: isTreasurer ? 'Budget & Projects Editor' : 'Projects Editor (Top Board)',
    };
  }

  return {
    canRead: true,
    canEditBudget: false,
    canEditProjects: false,
    canManageUsers: false,
    label: 'Read-Only Access (Committee)',
  };
}
