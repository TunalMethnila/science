import type {
  ClubPillar,
  PastEventHighlight,
  PublicOfficer,
  SiteConfig,
  TeacherInCharge,
} from '../types/club.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'tunalmethnila@gmail.com';

export const CLUB_ASSETS = {
  logoUrl: './assets/aistudio/WhatsApp_Image_2026-11-03_at_7.01.46_PM__1__fb0a3549.jpeg',
  backgroundVideoUrl: './assets/aistudio/Logo_screensaver_black_animation_671cd0ad_t0-3_3d66db34.mp4',
};

export const DEFAULT_HERO = {
  heroBadge: 'Student Science Society · Sivali Central College',
  heroTitle: 'Sivali Junior Science Club',
  heroSubtitle:
    'Curiosity, hands-on experimentation, and student-led scientific discovery across physics, astronomy, robotics, and chemistry.',
};

export const PUBLIC_INTRODUCTION = {
  heading: 'Introduction',
  paragraphs: [
    'Sivali Junior Science Club brings together curious young minds to explore physics, chemistry, biology, astronomy, and applied robotics beyond the classroom.',
    'Through guided laboratory sessions, observation nights, and student-led projects, members build practical scientific reasoning and collaborative research skills.',
  ],
};

export const CLUB_PILLARS: ClubPillar[] = [];

export const PAST_EVENT_HIGHLIGHTS: PastEventHighlight[] = [];

export const DEFAULT_TEACHERS_IN_CHARGE: TeacherInCharge[] = [
  {
    id: 'tic-1',
    label: 'Teacher-in-Charge 01',
    name: 'Mr.Anurada Fernando',
  },
  {
    id: 'tic-2',
    label: 'Teacher-in-Charge 02',
    name: 'Mrs. Yasika Jayathilake',
  },
];

export const DEFAULT_OFFICERS: PublicOfficer[] = [
  { role: 'President', name: 'Randula Sehas' },
  { role: 'Vice President', name: 'Chenumi Sihansa' },
  { role: 'Secretary', name: 'Sayuthmee Sandesma' },
  { role: 'Vice Secretary', name: 'Tunal Methnila' },
  { role: 'Treasurer', name: 'Vibuddha Ravihara' },
  { role: 'Director', name: 'Himash Nethila' },
  { role: 'Media Chief', name: 'Gayuka Panhila' },
  { role: 'Coordinator', name: 'Thenura Dulmina' },
  { role: 'Media Coordinator', name: 'Chansilu Dineth' },
];

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  heroBadge: DEFAULT_HERO.heroBadge,
  heroTitle: DEFAULT_HERO.heroTitle,
  heroSubtitle: DEFAULT_HERO.heroSubtitle,
  introHeading: PUBLIC_INTRODUCTION.heading,
  introParagraphs: PUBLIC_INTRODUCTION.paragraphs,
  pillars: CLUB_PILLARS,
  pastHighlights: PAST_EVENT_HIGHLIGHTS,
  teachersInCharge: DEFAULT_TEACHERS_IN_CHARGE,
  officers: DEFAULT_OFFICERS,
};
