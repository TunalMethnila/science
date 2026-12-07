import { DEFAULT_SITE_CONFIG } from '../data/seedData';
import type {
  ActivityLog,
  BudgetEntry,
  ClubEvent,
  ClubRole,
  CompletedProject,
  MemberAccount,
  MemberTier,
  PastEventHighlight,
  PendingProject,
  RegistrationStatus,
  SiteConfig,
  StudentRegistration,
} from '../types/club';

export function createClientId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export class DuplicateRegistrationError extends Error {
  refNumber: string;
  status: RegistrationStatus;

  constructor(refNumber: string, status: RegistrationStatus) {
    super(`A registration already exists under reference ${refNumber}.`);
    this.refNumber = refNumber;
    this.status = status;
  }
}

export class RateLimitError extends Error {
  retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// Keep authentication Bearer token strictly in memory (never localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function clearAuthToken(): void {
  inMemoryAuthToken = null;
}

// ===========================================================================
// RUNTIME MODE DETECTION (Node/Express API vs Static-Only Web Hosts like Tiiny Host)
// ===========================================================================
export interface PublicBootstrapPayload {
  siteConfig: SiteConfig;
  events: ClubEvent[];
  completedProjects: CompletedProject[];
}

let staticHostMode: boolean | null = null;
let pendingProbe: Promise<boolean> | null = null;
let cachedInitialBootstrap: PublicBootstrapPayload | null = null;

async function ensureStaticModeChecked(): Promise<boolean> {
  if (staticHostMode !== null) return staticHostMode;
  if (pendingProbe) return pendingProbe;

  pendingProbe = (async () => {
    if (
      typeof window !== 'undefined' &&
      window.location?.protocol === 'file:'
    ) {
      staticHostMode = true;
      return true;
    }

    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 5000)
        : null;

    try {
      const res = await fetch('/api/public/bootstrap', {
        method: 'GET',
        signal: controller?.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as PublicBootstrapPayload;
        if (data && data.siteConfig) {
          cachedInitialBootstrap = data;
          staticHostMode = false;
          return false;
        }
      }
      staticHostMode = true;
      return true;
    } catch {
      staticHostMode = true;
      return true;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      pendingProbe = null;
    }
  })();

  return pendingProbe;
}

// ===========================================================================
// STATIC WEB HOST BROWSER STORE (Activated only when no backend API exists)
// ===========================================================================
const STATIC_STORE_KEY = 'sjsc_static_store_v1';
let memoryStaticStore: StaticStore | null = null;

interface StaticMemberRecord {
  id: string;
  name: string;
  nameKey: string;
  role: ClubRole;
  tier: MemberTier;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

interface StaticStore {
  siteConfig: SiteConfig;
  events: ClubEvent[];
  completedProjects: CompletedProject[];
  pendingProjects: PendingProject[];
  budgetEntries: BudgetEntry[];
  registrations: StudentRegistration[];
  activityLogs: ActivityLog[];
  members: StaticMemberRecord[];
}

function normalizeStaticNameKey(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 100) || 'member'
  );
}

function isSafeClientImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > 450_000) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('./')) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

function readStaticStore(): StaticStore {
  if (memoryStaticStore) return memoryStaticStore;
  try {
    const raw = window.localStorage.getItem(STATIC_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StaticStore>;
      const loaded: StaticStore = {
        siteConfig: parsed.siteConfig ?? DEFAULT_SITE_CONFIG,
        events: Array.isArray(parsed.events) ? parsed.events : [],
        completedProjects: Array.isArray(parsed.completedProjects)
          ? parsed.completedProjects
          : [],
        pendingProjects: Array.isArray(parsed.pendingProjects)
          ? parsed.pendingProjects
          : [],
        budgetEntries: Array.isArray(parsed.budgetEntries)
          ? parsed.budgetEntries
          : [],
        registrations: Array.isArray(parsed.registrations)
          ? parsed.registrations
          : [],
        activityLogs: Array.isArray(parsed.activityLogs)
          ? parsed.activityLogs
          : [],
        members: Array.isArray(parsed.members) ? parsed.members : [],
      };
      memoryStaticStore = loaded;
      return loaded;
    }
  } catch {
    // Ignore storage read error and initialize defaults in memory
  }

  const preseed =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            __SJSC_PRESEED__?: Partial<PublicBootstrapPayload>;
          }
        ).__SJSC_PRESEED__
      : undefined;

  const fallback: StaticStore = {
    siteConfig: preseed?.siteConfig ?? DEFAULT_SITE_CONFIG,
    events: Array.isArray(preseed?.events) ? preseed.events : [],
    completedProjects: Array.isArray(preseed?.completedProjects)
      ? preseed.completedProjects
      : [],
    pendingProjects: [],
    budgetEntries: [],
    registrations: [],
    activityLogs: [],
    members: [],
  };
  memoryStaticStore = fallback;
  return fallback;
}

function writeStaticStore(store: StaticStore): void {
  memoryStaticStore = store;
  try {
    window.localStorage.setItem(STATIC_STORE_KEY, JSON.stringify(store));
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      throw new Error(
        'Browser storage limit reached. Try uploading fewer or smaller photos.',
      );
    }
    // Keep in-memory store active if localStorage is blocked in strict privacy contexts
  }
}

function randomHex(byteCount = 16): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function digestSha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
  }
  // Lightweight deterministic fallback for non-HTTPS IP contexts without SubtleCrypto
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashStaticPassword(
  password: string,
  salt?: string,
): Promise<{ salt: string; hash: string }> {
  const actualSalt = salt || randomHex(16);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(actualSalt),
        iterations: 100_000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    );
    const hash = Array.from(new Uint8Array(bits), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    return { salt: actualSalt, hash };
  }
  const hash = await digestSha256Hex(`${actualSalt}:${password}`);
  return { salt: actualSalt, hash };
}

async function verifyStaticPassword(
  password: string,
  salt: string,
  storedHash: string,
): Promise<boolean> {
  const { hash } = await hashStaticPassword(password, salt);
  if (hash.length !== storedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

function getStaticCurrentMember(store: StaticStore): StaticMemberRecord {
  if (!inMemoryAuthToken || !inMemoryAuthToken.startsWith('static:')) {
    throw new Error('Authentication required. Please sign in again.');
  }
  const id = inMemoryAuthToken.slice(7);
  const found = store.members.find((m) => m.id === id);
  if (!found) {
    clearAuthToken();
    throw new Error('Session expired. Please sign in again.');
  }
  return found;
}

function appendStaticLog(
  store: StaticStore,
  action: string,
  targetType: string,
  targetSummary: string,
  actor: StaticMemberRecord,
): void {
  store.activityLogs.unshift({
    id: createClientId('log'),
    action,
    targetType,
    targetSummary,
    actorName: actor.name,
    actorRole: actor.role,
    actorUid: actor.id,
    createdAt: new Date().toISOString(),
  });
  store.activityLogs = store.activityLogs.slice(0, 80);
}

function syncStaticOfficers(
  store: StaticStore,
  params: {
    action: 'create' | 'update' | 'delete';
    prevName?: string;
    prevRole?: ClubRole;
    prevTier?: MemberTier;
    nextName?: string;
    nextRole?: ClubRole;
    nextTier?: MemberTier;
  },
): void {
  let officers = [...store.siteConfig.officers];
  if (
    params.action === 'create' &&
    params.nextTier === 'top-board' &&
    params.nextName &&
    params.nextRole
  ) {
    const exists = officers.some(
      (o) =>
        o.role === params.nextRole &&
        o.name.trim().toLowerCase() === params.nextName!.trim().toLowerCase(),
    );
    if (!exists) {
      officers.push({ role: params.nextRole, name: params.nextName.trim() });
    }
  } else if (params.action === 'update') {
    const prevLower = (params.prevName || '').trim().toLowerCase();
    const wasTop = params.prevTier === 'top-board';
    const isTop = params.nextTier === 'top-board';
    if (wasTop && isTop && params.nextName && params.nextRole) {
      let matched = false;
      officers = officers.map((o) => {
        if (!matched && o.name.trim().toLowerCase() === prevLower) {
          matched = true;
          return { role: params.nextRole!, name: params.nextName!.trim() };
        }
        return o;
      });
      if (!matched) {
        officers = officers.map((o) => {
          if (!matched && o.role === params.prevRole) {
            matched = true;
            return { role: params.nextRole!, name: params.nextName!.trim() };
          }
          return o;
        });
      }
      if (!matched) {
        officers.push({ role: params.nextRole, name: params.nextName.trim() });
      }
    } else if (wasTop && !isTop) {
      officers = officers.filter(
        (o) =>
          !(
            o.name.trim().toLowerCase() === prevLower &&
            o.role === params.prevRole
          ),
      );
    } else if (!wasTop && isTop && params.nextName && params.nextRole) {
      const exists = officers.some(
        (o) =>
          o.role === params.nextRole &&
          o.name.trim().toLowerCase() === params.nextName!.trim().toLowerCase(),
      );
      if (!exists) {
        officers.push({ role: params.nextRole, name: params.nextName.trim() });
      }
    }
  } else if (params.action === 'delete' && params.prevTier === 'top-board') {
    const prevLower = (params.prevName || '').trim().toLowerCase();
    officers = officers.filter(
      (o) =>
        !(
          o.name.trim().toLowerCase() === prevLower &&
          o.role === params.prevRole
        ),
    );
  }
  store.siteConfig = {
    ...store.siteConfig,
    officers: officers.slice(0, 30),
  };
}

function sanitizeClientHighlights(
  input: PastEventHighlight[],
): PastEventHighlight[] {
  return input
    .filter((item) => item && typeof item.title === 'string' && item.title.trim())
    .slice(0, 15)
    .map((item) => {
      const galleryImages = Array.isArray(item.galleryImages)
        ? item.galleryImages
            .filter((u) => isSafeClientImageUrl(u) && u.trim().length > 0)
            .map((u) => u.trim())
            .slice(0, 12)
        : [];
      const imageUrl =
        isSafeClientImageUrl(item.imageUrl) && item.imageUrl.trim()
          ? item.imageUrl.trim()
          : galleryImages[0] || '';
      return {
        id: item.id || createClientId('past'),
        slotLabel: item.slotLabel?.trim() || 'Science',
        title: item.title.trim().slice(0, 140),
        date: item.date || new Date().toISOString().slice(0, 10),
        place: item.place?.trim() || 'School Grounds',
        description: (item.description || '').trim().slice(0, 600),
        imageUrl,
        ...(galleryImages.length > 0 ? { galleryImages } : {}),
      };
    });
}

// ===========================================================================
// HTTP FETCH HELPER FOR BACKEND API MODE
// ===========================================================================
async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  requireAuth = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  } else if (requireAuth) {
    throw new Error('Authentication required. Please sign in again.');
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : {};

  if (!res.ok) {
    if (res.status === 409 && data && data.duplicate === true) {
      throw new DuplicateRegistrationError(
        String(data.refNumber ?? ''),
        (data.status as RegistrationStatus) ?? 'pending',
      );
    }
    if (res.status === 429 && typeof data?.retryAfterSeconds === 'number') {
      throw new RateLimitError(
        String(
          data.error ||
            'Too many failed attempts. Please wait before trying again.',
        ),
        data.retryAfterSeconds,
      );
    }
    const msg =
      typeof data?.error === 'string' && data.error
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }

  return data as T;
}

// ===========================================================================
// PUBLIC DATA & AUTH ENDPOINTS
// ===========================================================================
export async function fetchPublicBootstrap(): Promise<PublicBootstrapPayload> {
  const isStatic = await ensureStaticModeChecked();
  if (!isStatic && cachedInitialBootstrap) {
    const payload = cachedInitialBootstrap;
    cachedInitialBootstrap = null;
    return payload;
  }
  if (isStatic) {
    const store = readStaticStore();
    return {
      siteConfig: store.siteConfig,
      events: store.events,
      completedProjects: store.completedProjects,
    };
  }
  return apiFetch<PublicBootstrapPayload>('/api/public/bootstrap');
}

export async function fetchAuthStatus(): Promise<{ adminClaimed: boolean }> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    return {
      adminClaimed: store.members.some((m) => m.tier === 'admin'),
    };
  }
  return apiFetch<{ adminClaimed: boolean }>('/api/auth/status');
}

export async function bootstrapAdminPassword(
  password: string,
): Promise<MemberAccount> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    if (store.members.some((m) => m.tier === 'admin')) {
      throw new Error('Admin password has already been claimed.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new Error('Admin password must be between 8 and 128 characters.');
    }
    const { salt, hash } = await hashStaticPassword(password);
    const now = new Date().toISOString();
    const adminRec: StaticMemberRecord = {
      id: 'admin-root',
      name: 'Admin',
      nameKey: 'admin',
      role: 'Admin',
      tier: 'admin',
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now.slice(0, 10),
    };
    store.members.push(adminRec);
    appendStaticLog(
      store,
      'Admin Account Claimed',
      'member',
      'Admin initial password configured',
      adminRec,
    );
    writeStaticStore(store);
    setAuthToken(`static:${adminRec.id}`);
    return {
      id: adminRec.id,
      email: '',
      name: adminRec.name,
      role: adminRec.role,
      tier: adminRec.tier,
      createdAt: adminRec.createdAt,
    };
  }

  const res = await apiFetch<{ token: string; member: MemberAccount }>(
    '/api/auth/bootstrap-admin',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    },
  );
  setAuthToken(res.token);
  return res.member;
}

const staticLoginAttempts = new Map<
  string,
  { count: number; blockedUntil: number }
>();

export async function loginWithNameAndPassword(input: {
  name: string;
  password: string;
  selectedRole?: ClubRole | 'Any' | null;
  portal?: 'top-board' | 'committee';
}): Promise<MemberAccount> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const rawName =
      input.name.trim() ||
      (input.selectedRole === 'Committee Member' ? 'Committee Member' : '');
    const nameKey = normalizeStaticNameKey(rawName);
    const now = Date.now();
    const limiter = staticLoginAttempts.get(nameKey);
    if (limiter && limiter.blockedUntil > now) {
      const waitSec = Math.ceil((limiter.blockedUntil - now) / 1000);
      throw new RateLimitError(
        `Too many failed attempts. Please wait ${waitSec}s before trying again.`,
        waitSec,
      );
    }

    let matched: StaticMemberRecord | undefined;
    const direct = store.members.find((m) => m.nameKey === nameKey);
    if (
      direct &&
      (await verifyStaticPassword(
        input.password,
        direct.passwordSalt,
        direct.passwordHash,
      ))
    ) {
      matched = direct;
    } else if (input.selectedRole === 'Admin' && nameKey === 'admin') {
      for (const a of store.members.filter((m) => m.tier === 'admin')) {
        if (
          await verifyStaticPassword(
            input.password,
            a.passwordSalt,
            a.passwordHash,
          )
        ) {
          matched = a;
          break;
        }
      }
    } else if (
      input.selectedRole === 'Committee Member' &&
      nameKey === 'committee_member'
    ) {
      for (const c of store.members.filter((m) => m.tier === 'committee')) {
        if (
          await verifyStaticPassword(
            input.password,
            c.passwordSalt,
            c.passwordHash,
          )
        ) {
          matched = c;
          break;
        }
      }
    }

    if (!matched) {
      const prev = limiter ?? { count: 0, blockedUntil: 0 };
      prev.count += 1;
      if (prev.count >= 5) {
        prev.blockedUntil = now + 30_000;
        prev.count = 0;
      }
      staticLoginAttempts.set(nameKey, prev);
      throw new Error(
        input.selectedRole === 'Admin' && nameKey === 'admin'
          ? 'Invalid Admin password. Please try again.'
          : 'Invalid name or password. Please check your credentials and try again.',
      );
    }

    if (
      matched.tier !== 'admin' &&
      input.selectedRole &&
      input.selectedRole !== 'Any'
    ) {
      if (input.selectedRole === 'Admin') {
        throw new Error('Your account does not have Admin privileges.');
      }
      if (
        input.selectedRole === 'Committee Member' &&
        matched.tier !== 'committee'
      ) {
        throw new Error(
          'This sign-in is for Committee Members. Please select your Top Board role instead.',
        );
      }
      if (
        input.selectedRole !== 'Committee Member' &&
        input.portal === 'top-board' &&
        matched.tier !== 'top-board'
      ) {
        throw new Error(
          'Committee accounts must sign in through the Committee portal.',
        );
      }
      if (
        input.selectedRole !== 'Committee Member' &&
        matched.role !== input.selectedRole
      ) {
        throw new Error(
          `Your account is assigned to "${matched.role}", not "${input.selectedRole}".`,
        );
      }
    }

    staticLoginAttempts.delete(nameKey);
    setAuthToken(`static:${matched.id}`);
    return {
      id: matched.id,
      email: '',
      name: matched.name,
      role: matched.role,
      tier: matched.tier,
      createdAt: matched.createdAt,
    };
  }

  const res = await apiFetch<{ token: string; member: MemberAccount }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({
        name: input.name.trim(),
        password: input.password,
        selectedRole: input.selectedRole ?? undefined,
        portal: input.portal ?? undefined,
      }),
    },
  );
  setAuthToken(res.token);
  return res.member;
}

export async function fetchCurrentSessionMember(): Promise<MemberAccount | null> {
  if (!inMemoryAuthToken) return null;
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    try {
      const store = readStaticStore();
      const m = getStaticCurrentMember(store);
      return {
        id: m.id,
        email: '',
        name: m.name,
        role: m.role,
        tier: m.tier,
        createdAt: m.createdAt,
      };
    } catch {
      return null;
    }
  }

  try {
    const res = await apiFetch<{ member: MemberAccount }>(
      '/api/auth/me',
      {},
      true,
    );
    return res.member;
  } catch {
    clearAuthToken();
    return null;
  }
}

export async function changeCurrentUserPassword(
  newPassword: string,
  currentPassword?: string,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const m = getStaticCurrentMember(store);
    if (
      currentPassword &&
      !(await verifyStaticPassword(
        currentPassword,
        m.passwordSalt,
        m.passwordHash,
      ))
    ) {
      throw new Error('Current password is incorrect.');
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      throw new Error('New password must be between 6 and 128 characters.');
    }
    const { salt, hash } = await hashStaticPassword(newPassword);
    m.passwordSalt = salt;
    m.passwordHash = hash;
    appendStaticLog(
      store,
      'Own Password Updated',
      'member',
      `${m.name} (${m.role})`,
      m,
    );
    writeStaticStore(store);
    return;
  }

  const res = await apiFetch<{ token: string }>(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({
        newPassword,
        currentPassword: currentPassword || '',
      }),
    },
    true,
  );
  if (res.token) {
    setAuthToken(res.token);
  }
}

// ===========================================================================
// DASHBOARD DATA & SITE CONFIG
// ===========================================================================
export interface DashboardDataPayload {
  budgetEntries: BudgetEntry[];
  pendingProjects: PendingProject[];
  activityLogs: ActivityLog[];
  members: MemberAccount[];
  registrations: StudentRegistration[];
}

export async function fetchDashboardData(): Promise<DashboardDataPayload> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    return {
      budgetEntries: store.budgetEntries,
      pendingProjects: store.pendingProjects,
      activityLogs: store.activityLogs,
      members:
        actor.tier === 'admin'
          ? store.members.map((m) => ({
              id: m.id,
              email: '',
              name: m.name,
              role: m.role,
              tier: m.tier,
              createdAt: m.createdAt,
            }))
          : [],
      registrations: actor.tier === 'admin' ? store.registrations : [],
    };
  }
  return apiFetch<DashboardDataPayload>('/api/dashboard', {}, true);
}

export async function savePublicSiteConfig(
  config: SiteConfig,
  summary: string,
): Promise<SiteConfig> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') {
      throw new Error('Admin permission required.');
    }
    const normalized: SiteConfig = {
      ...config,
      heroImageUrl:
        isSafeClientImageUrl(config.heroImageUrl) && config.heroImageUrl?.trim()
          ? config.heroImageUrl.trim()
          : undefined,
      introImageUrl:
        isSafeClientImageUrl(config.introImageUrl) &&
        config.introImageUrl?.trim()
          ? config.introImageUrl.trim()
          : undefined,
      pastHighlights: sanitizeClientHighlights(config.pastHighlights),
    };
    store.siteConfig = normalized;
    appendStaticLog(store, 'Site Config Updated', 'config', summary, actor);
    writeStaticStore(store);
    return normalized;
  }

  const res = await apiFetch<{ siteConfig: SiteConfig }>(
    '/api/site-config',
    {
      method: 'PUT',
      body: JSON.stringify({ config, summary }),
    },
    true,
  );
  return res.siteConfig;
}

export async function saveClubIntroduction(
  introHeading: string,
  introParagraphs: string[],
): Promise<SiteConfig> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    store.siteConfig = {
      ...store.siteConfig,
      introHeading: introHeading.trim() || 'Introduction',
      introParagraphs,
    };
    appendStaticLog(
      store,
      'Club Introduction Updated',
      'config',
      store.siteConfig.introHeading,
      actor,
    );
    writeStaticStore(store);
    return store.siteConfig;
  }

  const res = await apiFetch<{ siteConfig: SiteConfig }>(
    '/api/site-config/introduction',
    {
      method: 'PUT',
      body: JSON.stringify({ introHeading, introParagraphs }),
    },
    true,
  );
  return res.siteConfig;
}

export async function savePastEventHighlights(
  pastHighlights: PastEventHighlight[],
  summary: string,
): Promise<SiteConfig> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    store.siteConfig = {
      ...store.siteConfig,
      pastHighlights: sanitizeClientHighlights(pastHighlights),
    };
    appendStaticLog(
      store,
      'Past Event Photos Updated',
      'photo',
      summary || 'Updated Events We Have Done photos',
      actor,
    );
    writeStaticStore(store);
    return store.siteConfig;
  }

  const res = await apiFetch<{ siteConfig: SiteConfig }>(
    '/api/site-config/past-highlights',
    {
      method: 'PUT',
      body: JSON.stringify({ pastHighlights, summary }),
    },
    true,
  );
  return res.siteConfig;
}

// ===========================================================================
// ADMIN MEMBER & PASSWORD MANAGEMENT
// ===========================================================================
export async function createMemberWithPassword(input: {
  name: string;
  password: string;
  role: ClubRole;
  tier: MemberTier;
}): Promise<MemberAccount> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const nameKey = normalizeStaticNameKey(input.name);
    if (store.members.some((m) => m.nameKey === nameKey)) {
      throw new Error(
        `A member named "${input.name}" already exists. Edit or change their password in the list below.`,
      );
    }
    const { salt, hash } = await hashStaticPassword(input.password);
    const finalRole: ClubRole = input.tier === 'admin' ? 'Admin' : input.role;
    const rec: StaticMemberRecord = {
      id: createClientId('mbr'),
      name: input.name.trim(),
      nameKey,
      role: finalRole,
      tier: input.tier,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    store.members.push(rec);
    syncStaticOfficers(store, {
      action: 'create',
      nextName: rec.name,
      nextRole: rec.role,
      nextTier: rec.tier,
    });
    appendStaticLog(
      store,
      'Member Created',
      'member',
      `${rec.name} (${rec.role})`,
      actor,
    );
    writeStaticStore(store);
    return {
      id: rec.id,
      email: '',
      name: rec.name,
      role: rec.role,
      tier: rec.tier,
      createdAt: rec.createdAt,
    };
  }

  const res = await apiFetch<{ member: MemberAccount }>(
    '/api/members',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    true,
  );
  return res.member;
}

export async function updateMemberProfileAndRole(
  member: MemberAccount,
  updates: { name: string; role: ClubRole; tier: MemberTier },
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const target = store.members.find((m) => m.id === member.id);
    if (!target) throw new Error('Member not found.');
    const nameKey = normalizeStaticNameKey(updates.name);
    if (
      store.members.some((m) => m.id !== member.id && m.nameKey === nameKey)
    ) {
      throw new Error(
        `Another member already uses the login name "${updates.name}".`,
      );
    }
    const prevName = target.name;
    const prevRole = target.role;
    const prevTier = target.tier;
    const finalRole: ClubRole =
      updates.tier === 'admin' ? 'Admin' : updates.role;
    target.name = updates.name.trim();
    target.nameKey = nameKey;
    target.role = finalRole;
    target.tier = updates.tier;
    syncStaticOfficers(store, {
      action: 'update',
      prevName,
      prevRole,
      prevTier,
      nextName: target.name,
      nextRole: target.role,
      nextTier: target.tier,
    });
    appendStaticLog(
      store,
      'Member Updated',
      'member',
      `${target.name} (${target.role})`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/members/${encodeURIComponent(member.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
    true,
  );
}

export async function rotateMemberPassword(
  member: MemberAccount,
  newPassword: string,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const target = store.members.find((m) => m.id === member.id);
    if (!target) throw new Error('Member not found.');
    const { salt, hash } = await hashStaticPassword(newPassword);
    target.passwordSalt = salt;
    target.passwordHash = hash;
    appendStaticLog(
      store,
      'Member Password Changed',
      'member',
      `${target.name} (${target.role})`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  const res = await apiFetch<{ ok: boolean; token?: string }>(
    `/api/members/${encodeURIComponent(member.id)}/password`,
    {
      method: 'PUT',
      body: JSON.stringify({ password: newPassword }),
    },
    true,
  );
  if (res.token) {
    setAuthToken(res.token);
  }
}

export async function deleteMemberAndAlias(
  member: MemberAccount,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const target = store.members.find((m) => m.id === member.id);
    if (!target) throw new Error('Member not found.');
    if (
      target.tier === 'admin' &&
      store.members.filter((m) => m.tier === 'admin').length <= 1
    ) {
      throw new Error('Cannot remove the last Admin account.');
    }
    store.members = store.members.filter((m) => m.id !== member.id);
    syncStaticOfficers(store, {
      action: 'delete',
      prevName: target.name,
      prevRole: target.role,
      prevTier: target.tier,
    });
    appendStaticLog(
      store,
      'Member Access Revoked',
      'member',
      `${target.name} (${target.role})`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/members/${encodeURIComponent(member.id)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

// ===========================================================================
// EVENTS CRUD
// ===========================================================================
export async function createClubEvent(
  ev: Omit<ClubEvent, 'id' | 'createdByUid'>,
): Promise<string> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const id = createClientId('evt');
    store.events.push({
      ...ev,
      id,
      imageUrl: isSafeClientImageUrl(ev.imageUrl) ? ev.imageUrl : undefined,
      createdByUid: actor.id,
    });
    appendStaticLog(
      store,
      'Event Published',
      'event',
      `${ev.title} (${ev.date})`,
      actor,
    );
    writeStaticStore(store);
    return id;
  }

  const res = await apiFetch<{ id: string }>(
    '/api/events',
    {
      method: 'POST',
      body: JSON.stringify(ev),
    },
    true,
  );
  return res.id;
}

export async function updateClubEvent(ev: ClubEvent): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    store.events = store.events.map((item) =>
      item.id === ev.id
        ? {
            ...ev,
            imageUrl: isSafeClientImageUrl(ev.imageUrl)
              ? ev.imageUrl
              : undefined,
          }
        : item,
    );
    appendStaticLog(
      store,
      'Event Updated',
      'event',
      `${ev.title} · ${ev.status}`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/events/${encodeURIComponent(ev.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(ev),
    },
    true,
  );
}

export async function deleteClubEvent(eventId: string): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const found = store.events.find((e) => e.id === eventId);
    store.events = store.events.filter((e) => e.id !== eventId);
    if (found) {
      appendStaticLog(store, 'Event Deleted', 'event', found.title, actor);
    }
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

// ===========================================================================
// PENDING PROJECTS CRUD
// ===========================================================================
export async function createPendingProject(
  project: Omit<PendingProject, 'id' | 'ownerUid'>,
): Promise<string> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const id = createClientId('pend');
    store.pendingProjects.push({
      ...project,
      id,
      ownerUid: actor.id,
    });
    appendStaticLog(
      store,
      'Pending Project Added',
      'project',
      `${project.name} (${project.date})`,
      actor,
    );
    writeStaticStore(store);
    return id;
  }

  const res = await apiFetch<{ id: string }>(
    '/api/pending-projects',
    {
      method: 'POST',
      body: JSON.stringify(project),
    },
    true,
  );
  return res.id;
}

export async function updatePendingProject(
  project: PendingProject,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    store.pendingProjects = store.pendingProjects.map((p) =>
      p.id === project.id ? project : p,
    );
    appendStaticLog(
      store,
      'Pending Project Updated',
      'project',
      `${project.name} · ${project.permission}`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/pending-projects/${encodeURIComponent(project.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(project),
    },
    true,
  );
}

export async function deletePendingProject(projectId: string): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const found = store.pendingProjects.find((p) => p.id === projectId);
    store.pendingProjects = store.pendingProjects.filter(
      (p) => p.id !== projectId,
    );
    if (found) {
      appendStaticLog(
        store,
        'Pending Project Deleted',
        'project',
        found.name,
        actor,
      );
    }
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/pending-projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

// ===========================================================================
// COMPLETED PROJECTS & PHOTOS CRUD
// ===========================================================================
export async function createCompletedProject(project: {
  name: string;
  date: string;
  summary?: string;
}): Promise<string> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const id = createClientId('done');
    store.completedProjects.unshift({
      id,
      name: project.name,
      date: project.date,
      summary: project.summary,
      photos: [],
      createdByUid: actor.id,
    });
    appendStaticLog(
      store,
      'Completed Project Logged',
      'project',
      `${project.name} (${project.date})`,
      actor,
    );
    writeStaticStore(store);
    return id;
  }

  const res = await apiFetch<{ id: string }>(
    '/api/completed-projects',
    {
      method: 'POST',
      body: JSON.stringify(project),
    },
    true,
  );
  return res.id;
}

export async function updateCompletedProject(project: {
  id: string;
  name: string;
  date: string;
  summary?: string;
}): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    store.completedProjects = store.completedProjects.map((p) =>
      p.id === project.id
        ? {
            ...p,
            name: project.name,
            date: project.date,
            summary: project.summary,
          }
        : p,
    );
    appendStaticLog(
      store,
      'Completed Project Updated',
      'project',
      `${project.name} (${project.date})`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/completed-projects/${encodeURIComponent(project.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(project),
    },
    true,
  );
}

export async function addPhotosToCompletedProject(
  projectId: string,
  caption: string,
  dataUrls: string[],
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const target = store.completedProjects.find((p) => p.id === projectId);
    if (!target) throw new Error('Project not found.');
    const safeUrls = dataUrls
      .filter((u) => isSafeClientImageUrl(u) && u.trim().length >= 10)
      .slice(0, 12);
    for (const dataUrl of safeUrls) {
      target.photos.push({
        id: createClientId('photo'),
        dataUrl,
        caption,
        uploadedByUid: actor.id,
      });
    }
    appendStaticLog(
      store,
      'Project Photos Uploaded',
      'photo',
      `${safeUrls.length} photo(s) added to ${caption || projectId}`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/completed-projects/${encodeURIComponent(projectId)}/photos`,
    {
      method: 'POST',
      body: JSON.stringify({ caption, dataUrls }),
    },
    true,
  );
}

export async function removePhotoFromCompletedProject(
  projectId: string,
  photoId: string,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const target = store.completedProjects.find((p) => p.id === projectId);
    if (target) {
      target.photos = target.photos.filter((ph) => ph.id !== photoId);
    }
    appendStaticLog(
      store,
      'Project Photo Removed',
      'photo',
      `Photo ${photoId} removed`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/completed-projects/${encodeURIComponent(projectId)}/photos/${encodeURIComponent(photoId)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

export async function deleteCompletedProject(projectId: string): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin' && actor.tier !== 'top-board') {
      throw new Error('Top Board or Admin permission required.');
    }
    const found = store.completedProjects.find((p) => p.id === projectId);
    store.completedProjects = store.completedProjects.filter(
      (p) => p.id !== projectId,
    );
    if (found) {
      appendStaticLog(
        store,
        'Completed Project Removed',
        'project',
        found.name,
        actor,
      );
    }
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/completed-projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

// ===========================================================================
// BUDGET LEDGER CRUD
// ===========================================================================
export async function createBudgetEntry(
  entry: Omit<BudgetEntry, 'id' | 'updatedByUid'>,
): Promise<string> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (
      !(
        actor.tier === 'admin' ||
        (actor.tier === 'top-board' && actor.role === 'Treasurer')
      )
    ) {
      throw new Error('Treasurer or Admin permission required.');
    }
    const id = createClientId('bud');
    store.budgetEntries.push({
      ...entry,
      id,
      updatedBy: actor.name,
      updatedByUid: actor.id,
    });
    appendStaticLog(
      store,
      entry.type === 'add' ? 'Budget Income' : 'Budget Expense',
      'budget',
      `LKR ${entry.amount.toLocaleString()} – ${entry.description}`,
      actor,
    );
    writeStaticStore(store);
    return id;
  }

  const res = await apiFetch<{ id: string }>(
    '/api/budget-entries',
    {
      method: 'POST',
      body: JSON.stringify(entry),
    },
    true,
  );
  return res.id;
}

export async function updateBudgetEntry(
  entry: Omit<BudgetEntry, 'updatedByUid'>,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (
      !(
        actor.tier === 'admin' ||
        (actor.tier === 'top-board' && actor.role === 'Treasurer')
      )
    ) {
      throw new Error('Treasurer or Admin permission required.');
    }
    store.budgetEntries = store.budgetEntries.map((item) =>
      item.id === entry.id
        ? { ...entry, updatedBy: actor.name, updatedByUid: actor.id }
        : item,
    );
    appendStaticLog(
      store,
      'Budget Entry Updated',
      'budget',
      `LKR ${entry.amount.toLocaleString()} – ${entry.description}`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/budget-entries/${encodeURIComponent(entry.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(entry),
    },
    true,
  );
}

export async function deleteBudgetEntry(entryId: string): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (
      !(
        actor.tier === 'admin' ||
        (actor.tier === 'top-board' && actor.role === 'Treasurer')
      )
    ) {
      throw new Error('Treasurer or Admin permission required.');
    }
    const found = store.budgetEntries.find((b) => b.id === entryId);
    store.budgetEntries = store.budgetEntries.filter((b) => b.id !== entryId);
    if (found) {
      appendStaticLog(
        store,
        'Budget Entry Removed',
        'budget',
        `LKR ${found.amount.toLocaleString()} – ${found.description}`,
        actor,
      );
    }
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/budget-entries/${encodeURIComponent(entryId)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

// ===========================================================================
// STUDENT REGISTRATIONS
// ===========================================================================
export async function submitStudentRegistration(input: {
  fullName: string;
  grade: string;
  contact: string;
  interest: string;
  motivation: string;
  guardianConsent: boolean;
}): Promise<{ refNumber: string }> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const normalized = `${input.fullName.trim().toLowerCase().replace(/\s+/g, ' ')}|${input.contact.trim().toLowerCase().replace(/\s+/g, '')}`;
    const hashId = await digestSha256Hex(normalized);
    const existing = store.registrations.find((r) => r.hashId === hashId);
    if (existing) {
      throw new DuplicateRegistrationError(existing.refNumber, existing.status);
    }
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const suffix = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    const refNumber = `SJSC-${year}-${suffix}`;

    store.registrations.unshift({
      id: createClientId('reg'),
      refNumber,
      fullName: input.fullName.trim(),
      grade: input.grade.trim(),
      contact: input.contact.trim(),
      interest: input.interest.trim(),
      motivation: input.motivation.trim().slice(0, 600),
      guardianConsent: input.guardianConsent,
      status: 'pending',
      hashId,
      submittedAt: new Date().toISOString().slice(0, 10),
    });
    writeStaticStore(store);
    return { refNumber };
  }

  return apiFetch<{ id: string; refNumber: string }>('/api/registrations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function lookupRegistrationStatus(
  fullName: string,
  contact: string,
): Promise<{
  refNumber: string;
  status: RegistrationStatus;
  submittedAt: string;
} | null> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const normalized = `${fullName.trim().toLowerCase().replace(/\s+/g, ' ')}|${contact.trim().toLowerCase().replace(/\s+/g, '')}`;
    const hashId = await digestSha256Hex(normalized);
    const found = store.registrations.find((r) => r.hashId === hashId);
    if (!found) return null;
    return {
      refNumber: found.refNumber,
      status: found.status,
      submittedAt: found.submittedAt,
    };
  }

  const params = new URLSearchParams({
    name: fullName.trim(),
    contact: contact.trim(),
  });
  const res = await apiFetch<{
    found: boolean;
    refNumber?: string;
    status?: RegistrationStatus;
    submittedAt?: string;
  }>(`/api/registrations/status?${params.toString()}`);

  if (!res.found || !res.refNumber || !res.status || !res.submittedAt) {
    return null;
  }
  return {
    refNumber: res.refNumber,
    status: res.status,
    submittedAt: res.submittedAt,
  };
}

export async function reviewStudentRegistration(
  reg: StudentRegistration,
  status: RegistrationStatus,
  reviewNote: string,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const target = store.registrations.find((r) => r.id === reg.id);
    if (!target) throw new Error('Registration not found.');
    target.status = status;
    target.reviewNote = reviewNote.trim() || undefined;
    target.reviewedBy = actor.name;
    appendStaticLog(
      store,
      `Registration ${status}`,
      'registration',
      `${target.refNumber} – ${target.fullName}`,
      actor,
    );
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/registrations/${encodeURIComponent(reg.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    },
    true,
  );
}

export async function deleteStudentRegistration(
  reg: StudentRegistration,
): Promise<void> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    const store = readStaticStore();
    const actor = getStaticCurrentMember(store);
    if (actor.tier !== 'admin') throw new Error('Admin permission required.');
    const found = store.registrations.find((r) => r.id === reg.id);
    store.registrations = store.registrations.filter((r) => r.id !== reg.id);
    if (found) {
      appendStaticLog(
        store,
        'Registration Deleted',
        'registration',
        `${found.refNumber} – ${found.fullName}`,
        actor,
      );
    }
    writeStaticStore(store);
    return;
  }

  await apiFetch<{ ok: boolean }>(
    `/api/registrations/${encodeURIComponent(reg.id)}`,
    {
      method: 'DELETE',
    },
    true,
  );
}

export async function downloadStaticSiteZip(): Promise<Blob> {
  const isStatic = await ensureStaticModeChecked();
  if (isStatic) {
    throw new Error(
      'Static ZIP export is only available when connected to the Node server.',
    );
  }
  if (!inMemoryAuthToken) {
    throw new Error('Authentication required. Please sign in again.');
  }
  const res = await fetch('/api/admin/export-static-zip', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${inMemoryAuthToken}`,
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      typeof data?.error === 'string' && data.error
        ? data.error
        : `Failed to export static ZIP (${res.status})`,
    );
  }
  return res.blob();
}

// ===========================================================================
// ANALYTICS & IMAGE HELPERS
// ===========================================================================
export interface BudgetPoint {
  id: string;
  date: string;
  type: 'add' | 'remove';
  amount: number;
  description: string;
  category?: string;
  updatedBy: string;
  runningBalance: number;
}

export function computeBudgetTimeline(entries: BudgetEntry[]): BudgetPoint[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  let balance = 0;
  return sorted.map((entry) => {
    balance += entry.type === 'add' ? entry.amount : -entry.amount;
    return {
      ...entry,
      runningBalance: balance,
    };
  });
}

export interface PeriodReport {
  period: string;
  inflow: number;
  outflow: number;
  net: number;
  count: number;
}

export function computeMonthlyAndAnnualReports(entries: BudgetEntry[]): {
  monthly: PeriodReport[];
  annual: PeriodReport[];
} {
  const monthlyMap = new Map<string, PeriodReport>();
  const annualMap = new Map<string, PeriodReport>();

  for (const e of entries) {
    const monthKey = e.date.slice(0, 7);
    const yearKey = e.date.slice(0, 4);
    for (const [key, map] of [
      [monthKey, monthlyMap],
      [yearKey, annualMap],
    ] as const) {
      const cur = map.get(key) ?? {
        period: key,
        inflow: 0,
        outflow: 0,
        net: 0,
        count: 0,
      };
      if (e.type === 'add') {
        cur.inflow += e.amount;
        cur.net += e.amount;
      } else {
        cur.outflow += e.amount;
        cur.net -= e.amount;
      }
      cur.count += 1;
      map.set(key, cur);
    }
  }

  return {
    monthly: Array.from(monthlyMap.values()).sort((a, b) =>
      b.period.localeCompare(a.period),
    ),
    annual: Array.from(annualMap.values()).sort((a, b) =>
      b.period.localeCompare(a.period),
    ),
  };
}

export function compressImageFile(
  file: File,
  maxWidth = 860,
  quality = 0.72,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
