import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { DEFAULT_SITE_CONFIG } from './src/data/seedData.ts';
import type {
  ClubEventCategory,
  ClubEventStatus,
  ClubRole,
  MemberTier,
  PastEventHighlight,
  ProjectPermission,
  RegistrationStatus,
  SiteConfig,
} from './src/types/club.ts';

interface AuthMember {
  id: string;
  name: string;
  role: ClubRole;
  tier: MemberTier;
  tokenVersion: number;
}

interface AuthedRequest extends Request {
  member?: AuthMember;
}

interface MemberRow {
  id: string;
  name: string;
  name_key: string;
  role: string;
  tier: string;
  password_salt: string;
  password_hash: string;
  token_version: number;
  created_at: string;
  updated_at: string;
}

interface TokenPayload {
  sub: string;
  tv: number;
  exp: number;
}

const PORT = Number(process.env.PORT) || 3000;
const ENV_ADMIN_PASSCODE = process.env.ADMIN_PASSCODE?.trim() || '';

const dataDir = path.resolve(process.cwd(), '.data');
fs.mkdirSync(dataDir, { recursive: true });

function loadOrCreateSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const secretPath = path.join(dataDir, '.session_secret');
  try {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    // Generate persistent secret on first startup
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  } catch {
    // Non-fatal if filesystem is read-only
  }
  return generated;
}

const SESSION_SECRET = loadOrCreateSessionSecret();
const db = new DatabaseSync(path.join(dataDir, 'club.sqlite'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS site_config (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    tier TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    place TEXT NOT NULL,
    description TEXT NOT NULL,
    image_url TEXT,
    created_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pending_projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    place TEXT NOT NULL,
    permission TEXT NOT NULL,
    owner_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS completed_projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    summary TEXT,
    created_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS completed_project_photos (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    data_url TEXT NOT NULL,
    caption TEXT NOT NULL,
    uploaded_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES completed_projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS budget_entries (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_by_uid TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS registrations (
    id TEXT PRIMARY KEY,
    ref_number TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    grade TEXT NOT NULL,
    contact TEXT NOT NULL,
    interest TEXT NOT NULL,
    motivation TEXT NOT NULL,
    guardian_consent INTEGER NOT NULL,
    status TEXT NOT NULL,
    review_note TEXT,
    reviewed_by TEXT,
    hash_id TEXT NOT NULL UNIQUE,
    submitted_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_summary TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Seed initial site_config if empty
const existingConfigRow = db
  .prepare('SELECT id FROM site_config WHERE id = ?')
  .get('public') as { id: string } | undefined;
if (!existingConfigRow) {
  db.prepare(
    'INSERT INTO site_config (id, payload, updated_at) VALUES (?, ?, ?)',
  ).run('public', JSON.stringify(DEFAULT_SITE_CONFIG), new Date().toISOString());
}

function normalizeNameKey(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 100) || 'member'
  );
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(
  password: string,
  salt: string,
  storedHash: string,
): boolean {
  if (!salt || !storedHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function constantTimeMatch(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signToken(memberId: string, tokenVersion: number): string {
  const payload: TokenPayload = {
    sub: memberId,
    tv: tokenVersion,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as TokenPayload;
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isValidDateStr(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isSafeImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > 450_000) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('./')) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

function sanitizePastHighlights(input: unknown): PastEventHighlight[] {
  if (!Array.isArray(input)) return [];
  const results: PastEventHighlight[] = [];
  for (const raw of input.slice(0, 15)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 140) : '';
    if (!title) continue;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 80)
        : makeId('past');
    const slotLabel =
      typeof item.slotLabel === 'string' && item.slotLabel.trim()
        ? item.slotLabel.trim().slice(0, 60)
        : 'Science';
    const date = isValidDateStr(item.date)
      ? item.date
      : new Date().toISOString().slice(0, 10);
    const place =
      typeof item.place === 'string' && item.place.trim()
        ? item.place.trim().slice(0, 120)
        : 'School Grounds';
    const description =
      typeof item.description === 'string'
        ? item.description.trim().slice(0, 600)
        : '';
    const rawImage = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
    const imageUrl = isSafeImageUrl(rawImage) ? rawImage : '';
    const galleryImages = Array.isArray(item.galleryImages)
      ? (item.galleryImages as unknown[])
          .filter((u): u is string => isSafeImageUrl(u) && u.trim().length > 0)
          .map((u) => u.trim())
          .slice(0, 12)
      : [];

    results.push({
      id,
      slotLabel,
      title,
      date,
      place,
      description,
      imageUrl: imageUrl || galleryImages[0] || '',
      ...(galleryImages.length > 0 ? { galleryImages } : {}),
    });
  }
  return results;
}

function saveSiteConfigToDb(cfg: SiteConfig): void {
  db.prepare(
    `INSERT INTO site_config (id, payload, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
  ).run('public', JSON.stringify(cfg), new Date().toISOString());
}

function syncOfficersWithMemberMutation(params: {
  action: 'create' | 'update' | 'delete';
  prevName?: string;
  prevRole?: ClubRole;
  prevTier?: MemberTier;
  nextName?: string;
  nextRole?: ClubRole;
  nextTier?: MemberTier;
}): void {
  const cfg = getSiteConfigFromDb();
  let officers = [...cfg.officers];

  if (params.action === 'create' && params.nextTier === 'top-board' && params.nextName && params.nextRole) {
    const exists = officers.some(
      (o) =>
        o.role === params.nextRole &&
        o.name.trim().toLowerCase() === params.nextName!.trim().toLowerCase(),
    );
    if (!exists) {
      officers.push({ role: params.nextRole, name: params.nextName.trim() });
    }
  } else if (params.action === 'update') {
    const prevNameLower = (params.prevName || '').trim().toLowerCase();
    const wasTopBoard = params.prevTier === 'top-board';
    const isTopBoard = params.nextTier === 'top-board';

    if (wasTopBoard && isTopBoard && params.nextName && params.nextRole) {
      let matched = false;
      officers = officers.map((o) => {
        if (!matched && o.name.trim().toLowerCase() === prevNameLower) {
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
    } else if (wasTopBoard && !isTopBoard) {
      officers = officers.filter(
        (o) =>
          !(
            o.name.trim().toLowerCase() === prevNameLower &&
            o.role === params.prevRole
          ),
      );
    } else if (!wasTopBoard && isTopBoard && params.nextName && params.nextRole) {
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
    const prevNameLower = (params.prevName || '').trim().toLowerCase();
    officers = officers.filter(
      (o) =>
        !(
          o.name.trim().toLowerCase() === prevNameLower &&
          o.role === params.prevRole
        ),
    );
  }

  saveSiteConfigToDb({ ...cfg, officers: officers.slice(0, 30) });
}

function computeRegHash(fullName: string, contact: string): string {
  const normalized = `${fullName.trim().toLowerCase().replace(/\s+/g, ' ')}|${contact.trim().toLowerCase().replace(/\s+/g, '')}`;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function generateRefNumber(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `SJSC-${year}-${suffix}`;
}

function writeLog(
  action: string,
  targetType: string,
  targetSummary: string,
  actor: AuthMember,
): void {
  db.prepare(
    `INSERT INTO activity_logs (id, action, target_type, target_summary, actor_name, actor_role, actor_uid, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    makeId('log'),
    action.slice(0, 80),
    targetType.slice(0, 50),
    targetSummary.slice(0, 220),
    actor.name.slice(0, 100),
    actor.role.slice(0, 60),
    actor.id.slice(0, 128),
    new Date().toISOString(),
  );
}

function hasAdminInDb(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) AS cnt FROM members WHERE tier = 'admin'")
    .get() as { cnt: number };
  return (row?.cnt ?? 0) > 0;
}

// In-memory login rate limiter (sliding window per IP + normalized name)
const loginAttempts = new Map<
  string,
  { count: number; blockedUntil: number; resetAt: number }
>();

function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Sign in again.' });
    return;
  }

  const row = db
    .prepare(
      'SELECT id, name, role, tier, token_version FROM members WHERE id = ?',
    )
    .get(payload.sub) as
    | {
        id: string;
        name: string;
        role: string;
        tier: string;
        token_version: number;
      }
    | undefined;

  if (!row || row.token_version !== payload.tv) {
    res.status(401).json({ error: 'Session is no longer valid. Sign in again.' });
    return;
  }

  req.member = {
    id: row.id,
    name: row.name,
    role: row.role as ClubRole,
    tier: row.tier as MemberTier,
    tokenVersion: row.token_version,
  };
  next();
}

function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.member || req.member.tier !== 'admin') {
    res.status(403).json({ error: 'Admin permission required.' });
    return;
  }
  next();
}

function requireTopBoardOrAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (
    !req.member ||
    (req.member.tier !== 'admin' && req.member.tier !== 'top-board')
  ) {
    res.status(403).json({ error: 'Top Board or Admin permission required.' });
    return;
  }
  next();
}

function requireTreasurerOrAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (
    !req.member ||
    !(
      req.member.tier === 'admin' ||
      (req.member.tier === 'top-board' && req.member.role === 'Treasurer')
    )
  ) {
    res.status(403).json({ error: 'Treasurer or Admin permission required.' });
    return;
  }
  next();
}

function getSiteConfigFromDb(): SiteConfig {
  const row = db
    .prepare('SELECT payload FROM site_config WHERE id = ?')
    .get('public') as { payload: string } | undefined;
  if (!row) return DEFAULT_SITE_CONFIG;
  try {
    const parsed = JSON.parse(row.payload) as Partial<SiteConfig>;
    return {
      heroBadge:
        typeof parsed.heroBadge === 'string' && parsed.heroBadge
          ? parsed.heroBadge
          : DEFAULT_SITE_CONFIG.heroBadge,
      heroTitle:
        typeof parsed.heroTitle === 'string' && parsed.heroTitle
          ? parsed.heroTitle
          : DEFAULT_SITE_CONFIG.heroTitle,
      heroSubtitle:
        typeof parsed.heroSubtitle === 'string' && parsed.heroSubtitle
          ? parsed.heroSubtitle
          : DEFAULT_SITE_CONFIG.heroSubtitle,
      heroImageUrl:
        typeof parsed.heroImageUrl === 'string' &&
        isSafeImageUrl(parsed.heroImageUrl) &&
        parsed.heroImageUrl.trim()
          ? parsed.heroImageUrl.trim()
          : undefined,
      introHeading:
        typeof parsed.introHeading === 'string' && parsed.introHeading
          ? parsed.introHeading
          : DEFAULT_SITE_CONFIG.introHeading,
      introParagraphs: Array.isArray(parsed.introParagraphs)
        ? parsed.introParagraphs
        : DEFAULT_SITE_CONFIG.introParagraphs,
      introImageUrl:
        typeof parsed.introImageUrl === 'string' &&
        isSafeImageUrl(parsed.introImageUrl) &&
        parsed.introImageUrl.trim()
          ? parsed.introImageUrl.trim()
          : undefined,
      pillars: Array.isArray(parsed.pillars)
        ? parsed.pillars
        : DEFAULT_SITE_CONFIG.pillars,
      pastHighlights: Array.isArray(parsed.pastHighlights)
        ? parsed.pastHighlights
        : DEFAULT_SITE_CONFIG.pastHighlights,
      teachersInCharge: Array.isArray(parsed.teachersInCharge)
        ? parsed.teachersInCharge
        : DEFAULT_SITE_CONFIG.teachersInCharge,
      officers: Array.isArray(parsed.officers)
        ? parsed.officers
        : DEFAULT_SITE_CONFIG.officers,
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

function getEventsFromDb() {
  const rows = db
    .prepare(
      'SELECT id, title, date, category, status, place, description, image_url, created_by_uid FROM events ORDER BY date ASC',
    )
    .all() as {
    id: string;
    title: string;
    date: string;
    category: string;
    status: string;
    place: string;
    description: string;
    image_url: string | null;
    created_by_uid: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    date: r.date,
    category: r.category as ClubEventCategory,
    status: r.status as ClubEventStatus,
    place: r.place,
    description: r.description,
    imageUrl: r.image_url || undefined,
    createdByUid: r.created_by_uid,
  }));
}

function getCompletedProjectsFromDb() {
  const projects = db
    .prepare(
      'SELECT id, name, date, summary, created_by_uid FROM completed_projects ORDER BY date DESC',
    )
    .all() as {
    id: string;
    name: string;
    date: string;
    summary: string | null;
    created_by_uid: string;
  }[];
  const photos = db
    .prepare(
      'SELECT id, project_id, data_url, caption, uploaded_by_uid FROM completed_project_photos ORDER BY created_at ASC',
    )
    .all() as {
    id: string;
    project_id: string;
    data_url: string;
    caption: string;
    uploaded_by_uid: string;
  }[];
  const byProj = new Map<
    string,
    { id: string; dataUrl: string; caption: string; uploadedByUid: string }[]
  >();
  for (const ph of photos) {
    const arr = byProj.get(ph.project_id) ?? [];
    arr.push({
      id: ph.id,
      dataUrl: ph.data_url,
      caption: ph.caption,
      uploadedByUid: ph.uploaded_by_uid,
    });
    byProj.set(ph.project_id, arr);
  }
  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    date: p.date,
    summary: p.summary || undefined,
    photos: byProj.get(p.id) ?? [],
    createdByUid: p.created_by_uid,
  }));
}

const VALID_TIERS: MemberTier[] = ['admin', 'top-board', 'committee'];
const VALID_ROLES: ClubRole[] = [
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
  'Committee Member',
];
const VALID_EVENT_CATS: ClubEventCategory[] = ['upcoming', 'past', 'announcement'];
const VALID_EVENT_STATUSES: ClubEventStatus[] = ['scheduled', 'completed', 'cancelled'];
const VALID_PERMS: ProjectPermission[] = ['approved', 'pending', 'denied'];
const VALID_REG_STATUSES: RegistrationStatus[] = ['pending', 'approved', 'rejected'];

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // ===========================================================================
  // PUBLIC ENDPOINTS
  // ===========================================================================
  app.get('/api/public/bootstrap', (_req: Request, res: Response) => {
    res.json({
      siteConfig: getSiteConfigFromDb(),
      events: getEventsFromDb(),
      completedProjects: getCompletedProjectsFromDb(),
    });
  });

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      adminClaimed: Boolean(ENV_ADMIN_PASSCODE) || hasAdminInDb(),
    });
  });

  app.post('/api/auth/bootstrap-admin', (req: Request, res: Response) => {
    if (ENV_ADMIN_PASSCODE || hasAdminInDb()) {
      res.status(409).json({
        error: 'Admin password has already been claimed.',
      });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Admin password must be between 8 and 128 characters.',
      });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const adminId = 'admin-root';
    try {
      db.prepare(
        `INSERT INTO members (id, name, name_key, role, tier, password_salt, password_hash, token_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(adminId, 'Admin', 'admin', 'Admin', 'admin', salt, hash, now, now);
    } catch {
      res.status(409).json({
        error: 'Admin password has already been claimed.',
      });
      return;
    }

    const member: AuthMember = {
      id: adminId,
      name: 'Admin',
      role: 'Admin',
      tier: 'admin',
      tokenVersion: 1,
    };
    writeLog('Admin Account Claimed', 'member', 'Admin initial password configured', member);
    const token = signToken(member.id, member.tokenVersion);
    res.status(201).json({
      token,
      member: {
        id: member.id,
        name: member.name,
        email: '',
        role: member.role,
        tier: member.tier,
        createdAt: now.slice(0, 10),
      },
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const selectedRole =
      typeof req.body?.selectedRole === 'string' ? req.body.selectedRole : undefined;
    const portal =
      typeof req.body?.portal === 'string' ? req.body.portal : undefined;
    const rawName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : selectedRole === 'Committee Member'
          ? 'Committee Member'
          : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawName || !password) {
      res.status(400).json({ error: 'Please enter both your name and password.' });
      return;
    }

    const nameKey = normalizeNameKey(rawName);
    const ip = req.ip || 'unknown';
    const limiterKey = `${ip}|${nameKey}`;
    const nowMs = Date.now();
    const state = loginAttempts.get(limiterKey);

    if (state && state.blockedUntil > nowMs) {
      const waitSec = Math.ceil((state.blockedUntil - nowMs) / 1000);
      res.status(429).json({
        error: `Too many failed attempts. Please wait ${waitSec}s before trying again.`,
        retryAfterSeconds: waitSec,
      });
      return;
    }

    let matchedRow: MemberRow | undefined;

    // Optional server env ADMIN_PASSCODE override for Admin login
    if (
      ENV_ADMIN_PASSCODE &&
      nameKey === 'admin' &&
      constantTimeMatch(password, ENV_ADMIN_PASSCODE)
    ) {
      matchedRow = db
        .prepare('SELECT * FROM members WHERE name_key = ?')
        .get('admin') as MemberRow | undefined;
      if (!matchedRow) {
        const now = new Date().toISOString();
        const { salt, hash } = hashPassword(crypto.randomBytes(24).toString('hex'));
        db.prepare(
          `INSERT INTO members (id, name, name_key, role, tier, password_salt, password_hash, token_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run('admin-root', 'Admin', 'admin', 'Admin', 'admin', salt, hash, now, now);
        matchedRow = db
          .prepare('SELECT * FROM members WHERE name_key = ?')
          .get('admin') as MemberRow | undefined;
      }
    } else {
      const candidate = db
        .prepare('SELECT * FROM members WHERE name_key = ?')
        .get(nameKey) as MemberRow | undefined;
      if (
        candidate &&
        verifyPassword(password, candidate.password_salt, candidate.password_hash)
      ) {
        matchedRow = candidate;
      } else if (selectedRole === 'Admin' && nameKey === 'admin') {
        const adminRows = db
          .prepare("SELECT * FROM members WHERE tier = 'admin'")
          .all() as unknown as MemberRow[];
        for (const aRow of adminRows) {
          if (verifyPassword(password, aRow.password_salt, aRow.password_hash)) {
            matchedRow = aRow;
            break;
          }
        }
      } else if (
        selectedRole === 'Committee Member' &&
        nameKey === 'committee_member'
      ) {
        const committeeRows = db
          .prepare("SELECT * FROM members WHERE tier = 'committee'")
          .all() as unknown as MemberRow[];
        for (const cRow of committeeRows) {
          if (verifyPassword(password, cRow.password_salt, cRow.password_hash)) {
            matchedRow = cRow;
            break;
          }
        }
      }
    }

    if (!matchedRow) {
      const cur =
        !state || state.resetAt < nowMs
          ? { count: 0, blockedUntil: 0, resetAt: nowMs + 120_000 }
          : state;
      cur.count += 1;
      if (cur.count >= 5) {
        cur.blockedUntil = nowMs + 30_000;
        cur.count = 0;
      }
      loginAttempts.set(limiterKey, cur);
      res.status(401).json({
        error:
          selectedRole === 'Admin' && nameKey === 'admin'
            ? 'Invalid Admin password. Please try again.'
            : 'Invalid name or password. Please check your credentials and try again.',
      });
      return;
    }

    // Verify portal & role selection alignment (Admin can enter any role card)
    if (matchedRow.tier !== 'admin' && selectedRole && selectedRole !== 'Any') {
      if (selectedRole === 'Admin') {
        res.status(403).json({ error: 'Your account does not have Admin privileges.' });
        return;
      }
      if (selectedRole === 'Committee Member' && matchedRow.tier !== 'committee') {
        res.status(403).json({
          error:
            'This sign-in is for Committee Members. Please select your Top Board role instead.',
        });
        return;
      }
      if (
        selectedRole !== 'Committee Member' &&
        portal === 'top-board' &&
        matchedRow.tier !== 'top-board'
      ) {
        res.status(403).json({
          error: 'Committee accounts must sign in through the Committee portal.',
        });
        return;
      }
      if (
        selectedRole !== 'Committee Member' &&
        matchedRow.role !== selectedRole
      ) {
        res.status(403).json({
          error: `Your account is assigned to "${matchedRow.role}", not "${selectedRole}".`,
        });
        return;
      }
    }

    loginAttempts.delete(limiterKey);
    const token = signToken(matchedRow.id, matchedRow.token_version);
    res.json({
      token,
      member: {
        id: matchedRow.id,
        name: matchedRow.name,
        email: '',
        role: matchedRow.role as ClubRole,
        tier: matchedRow.tier as MemberTier,
        createdAt: matchedRow.created_at.slice(0, 10),
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const m = req.member!;
    res.json({
      member: {
        id: m.id,
        name: m.name,
        email: '',
        role: m.role,
        tier: m.tier,
      },
    });
  });

  app.post(
    '/api/auth/change-password',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const m = req.member!;
      const currentPassword =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({
          error: 'New password must be between 6 and 128 characters.',
        });
        return;
      }

      const row = db
        .prepare('SELECT * FROM members WHERE id = ?')
        .get(m.id) as MemberRow | undefined;
      if (!row) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      if (
        currentPassword &&
        !verifyPassword(currentPassword, row.password_salt, row.password_hash) &&
        !(ENV_ADMIN_PASSCODE && row.tier === 'admin' && constantTimeMatch(currentPassword, ENV_ADMIN_PASSCODE))
      ) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }

      const { salt, hash } = hashPassword(newPassword);
      const nextTv = row.token_version + 1;
      const now = new Date().toISOString();
      db.prepare(
        'UPDATE members SET password_salt = ?, password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?',
      ).run(salt, hash, nextTv, now, row.id);

      const newToken = signToken(row.id, nextTv);
      writeLog('Own Password Updated', 'member', `${m.name} (${m.role})`, m);
      res.json({ token: newToken });
    },
  );

  // Public Student Registration + Privacy-Safe Status Lookup
  app.post('/api/registrations', (req: Request, res: Response) => {
    const fullName =
      typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const grade =
      typeof req.body?.grade === 'string' ? req.body.grade.trim() : '';
    const contact =
      typeof req.body?.contact === 'string' ? req.body.contact.trim() : '';
    const interest =
      typeof req.body?.interest === 'string' ? req.body.interest.trim() : '';
    const motivation =
      typeof req.body?.motivation === 'string' ? req.body.motivation.trim() : '';
    const guardianConsent = req.body?.guardianConsent === true;

    if (
      fullName.length < 2 ||
      fullName.length > 100 ||
      grade.length < 1 ||
      grade.length > 40 ||
      contact.length < 4 ||
      contact.length > 120 ||
      interest.length < 2 ||
      interest.length > 80 ||
      !guardianConsent
    ) {
      res.status(400).json({ error: 'Invalid registration details.' });
      return;
    }

    const hashId = computeRegHash(fullName, contact);
    const existing = db
      .prepare('SELECT ref_number, status FROM registrations WHERE hash_id = ?')
      .get(hashId) as { ref_number: string; status: string } | undefined;

    if (existing) {
      res.status(409).json({
        duplicate: true,
        refNumber: existing.ref_number,
        status: existing.status,
      });
      return;
    }

    const id = makeId('reg');
    const refNumber = generateRefNumber();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO registrations
       (id, ref_number, full_name, grade, contact, interest, motivation, guardian_consent, status, hash_id, submitted_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?, ?)`,
    ).run(
      id,
      refNumber,
      fullName,
      grade,
      contact,
      interest,
      motivation.slice(0, 600),
      hashId,
      now,
      now,
    );

    res.status(201).json({ id, refNumber });
  });

  app.get('/api/registrations/status', (req: Request, res: Response) => {
    const name = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    const contact =
      typeof req.query.contact === 'string' ? req.query.contact.trim() : '';
    if (!name || !contact) {
      res.status(400).json({ error: 'Name and contact are required.' });
      return;
    }
    const hashId = computeRegHash(name, contact);
    const row = db
      .prepare(
        'SELECT ref_number, status, submitted_at FROM registrations WHERE hash_id = ?',
      )
      .get(hashId) as
      | { ref_number: string; status: string; submitted_at: string }
      | undefined;

    if (!row) {
      res.json({ found: false });
      return;
    }
    res.json({
      found: true,
      refNumber: row.ref_number,
      status: row.status as RegistrationStatus,
      submittedAt: row.submitted_at.slice(0, 10),
    });
  });

  // ===========================================================================
  // AUTHENTICATED DASHBOARD DATA
  // ===========================================================================
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const m = req.member!;
    const budgetEntries = (
      db
        .prepare(
          'SELECT id, date, type, amount, description, category, updated_by, updated_by_uid FROM budget_entries ORDER BY date ASC',
        )
        .all() as {
        id: string;
        date: string;
        type: string;
        amount: number;
        description: string;
        category: string;
        updated_by: string;
        updated_by_uid: string;
      }[]
    ).map((r) => ({
      id: r.id,
      date: r.date,
      type: r.type as 'add' | 'remove',
      amount: r.amount,
      description: r.description,
      category: r.category,
      updatedBy: r.updated_by,
      updatedByUid: r.updated_by_uid,
    }));

    const pendingProjects = (
      db
        .prepare(
          'SELECT id, name, date, place, permission, owner_uid FROM pending_projects ORDER BY date ASC',
        )
        .all() as {
        id: string;
        name: string;
        date: string;
        place: string;
        permission: string;
        owner_uid: string;
      }[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      place: r.place,
      permission: r.permission as ProjectPermission,
      ownerUid: r.owner_uid,
    }));

    const activityLogs = (
      db
        .prepare(
          'SELECT id, action, target_type, target_summary, actor_name, actor_role, actor_uid, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 80',
        )
        .all() as {
        id: string;
        action: string;
        target_type: string;
        target_summary: string;
        actor_name: string;
        actor_role: string;
        actor_uid: string;
        created_at: string;
      }[]
    ).map((r) => ({
      id: r.id,
      action: r.action,
      targetType: r.target_type,
      targetSummary: r.target_summary,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      actorUid: r.actor_uid,
      createdAt: r.created_at,
    }));

    let members: unknown[] = [];
    let registrations: unknown[] = [];

    if (m.tier === 'admin') {
      members = (
        db
          .prepare(
            'SELECT id, name, role, tier, created_at FROM members ORDER BY created_at ASC',
          )
          .all() as {
          id: string;
          name: string;
          role: string;
          tier: string;
          created_at: string;
        }[]
      ).map((r) => ({
        id: r.id,
        email: '',
        name: r.name,
        role: r.role as ClubRole,
        tier: r.tier as MemberTier,
        createdAt: r.created_at.slice(0, 10),
      }));

      registrations = (
        db
          .prepare(
            'SELECT id, ref_number, full_name, grade, contact, interest, motivation, guardian_consent, status, review_note, reviewed_by, hash_id, submitted_at FROM registrations ORDER BY submitted_at DESC',
          )
          .all() as {
          id: string;
          ref_number: string;
          full_name: string;
          grade: string;
          contact: string;
          interest: string;
          motivation: string;
          guardian_consent: number;
          status: string;
          review_note: string | null;
          reviewed_by: string | null;
          hash_id: string;
          submitted_at: string;
        }[]
      ).map((r) => ({
        id: r.id,
        refNumber: r.ref_number,
        fullName: r.full_name,
        grade: r.grade,
        contact: r.contact,
        interest: r.interest,
        motivation: r.motivation,
        guardianConsent: Boolean(r.guardian_consent),
        status: r.status as RegistrationStatus,
        reviewNote: r.review_note || undefined,
        reviewedBy: r.reviewed_by || undefined,
        hashId: r.hash_id,
        submittedAt: r.submitted_at.slice(0, 10),
      }));
    }

    res.json({
      budgetEntries,
      pendingProjects,
      activityLogs,
      members,
      registrations,
    });
  });

  // ===========================================================================
  // ADMIN SITE CONFIG
  // ===========================================================================
  app.put(
    '/api/site-config',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const cfg = req.body?.config as Partial<SiteConfig> | undefined;
      const summary =
        typeof req.body?.summary === 'string'
          ? req.body.summary.slice(0, 200)
          : 'Site config updated';

      if (!cfg || !Array.isArray(cfg.officers) || !Array.isArray(cfg.teachersInCharge)) {
        res.status(400).json({ error: 'Invalid site configuration payload.' });
        return;
      }

      const heroImageUrl =
        typeof cfg.heroImageUrl === 'string' &&
        isSafeImageUrl(cfg.heroImageUrl) &&
        cfg.heroImageUrl.trim()
          ? cfg.heroImageUrl.trim()
          : undefined;
      const introImageUrl =
        typeof cfg.introImageUrl === 'string' &&
        isSafeImageUrl(cfg.introImageUrl) &&
        cfg.introImageUrl.trim()
          ? cfg.introImageUrl.trim()
          : undefined;

      const normalized: SiteConfig = {
        heroBadge: (cfg.heroBadge || DEFAULT_SITE_CONFIG.heroBadge).slice(0, 100),
        heroTitle: (cfg.heroTitle || DEFAULT_SITE_CONFIG.heroTitle).slice(0, 120),
        heroSubtitle: (cfg.heroSubtitle || DEFAULT_SITE_CONFIG.heroSubtitle).slice(0, 320),
        ...(heroImageUrl ? { heroImageUrl } : {}),
        introHeading: (cfg.introHeading || 'Introduction').slice(0, 120),
        introParagraphs: Array.isArray(cfg.introParagraphs)
          ? cfg.introParagraphs.slice(0, 12)
          : DEFAULT_SITE_CONFIG.introParagraphs,
        ...(introImageUrl ? { introImageUrl } : {}),
        pillars: Array.isArray(cfg.pillars)
          ? cfg.pillars.slice(0, 8)
          : DEFAULT_SITE_CONFIG.pillars,
        pastHighlights: sanitizePastHighlights(cfg.pastHighlights),
        teachersInCharge: cfg.teachersInCharge.slice(0, 20),
        officers: cfg.officers.slice(0, 30),
      };

      saveSiteConfigToDb(normalized);

      writeLog('Site Config Updated', 'config', summary, req.member!);
      res.json({ siteConfig: normalized });
    },
  );

  // Scoped Past Highlights & Photos Update (Every Top Board Officer & Admin)
  app.put(
    '/api/site-config/past-highlights',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const summary =
        typeof req.body?.summary === 'string' && req.body.summary.trim()
          ? req.body.summary.trim().slice(0, 200)
          : 'Updated Events We Have Done photos';
      const pastHighlights = sanitizePastHighlights(req.body?.pastHighlights);

      const current = getSiteConfigFromDb();
      const updated: SiteConfig = {
        ...current,
        pastHighlights,
      };

      saveSiteConfigToDb(updated);
      writeLog('Past Event Photos Updated', 'photo', summary, req.member!);
      res.json({ siteConfig: updated });
    },
  );

  // Scoped Introduction Update (Admin & Top Board)
  app.put(
    '/api/site-config/introduction',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const introHeading =
        typeof req.body?.introHeading === 'string' && req.body.introHeading.trim()
          ? req.body.introHeading.trim().slice(0, 120)
          : 'Introduction';
      const introParagraphs = Array.isArray(req.body?.introParagraphs)
        ? (req.body.introParagraphs as unknown[])
            .filter(
              (p): p is string => typeof p === 'string' && p.trim().length > 0,
            )
            .map((p) => p.trim().slice(0, 1500))
            .slice(0, 12)
        : [];

      const current = getSiteConfigFromDb();
      const updated: SiteConfig = {
        ...current,
        introHeading,
        introParagraphs,
      };

      saveSiteConfigToDb(updated);

      writeLog('Club Introduction Updated', 'config', introHeading, req.member!);
      res.json({ siteConfig: updated });
    },
  );

  // ===========================================================================
  // ADMIN MEMBER & PASSWORD MANAGEMENT
  // ===========================================================================
  app.post(
    '/api/members',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const tier = req.body?.tier as MemberTier;
      const role = req.body?.role as ClubRole;

      if (
        name.length < 1 ||
        name.length > 100 ||
        password.length < 6 ||
        password.length > 128 ||
        !VALID_TIERS.includes(tier) ||
        !VALID_ROLES.includes(role)
      ) {
        res.status(400).json({ error: 'Invalid member account details.' });
        return;
      }

      const nameKey = normalizeNameKey(name);
      const existing = db
        .prepare('SELECT id FROM members WHERE name_key = ?')
        .get(nameKey) as { id: string } | undefined;
      if (existing) {
        res.status(409).json({
          error: `A member named "${name}" already exists. Edit or change their password in the list below.`,
        });
        return;
      }

      const id = makeId('mbr');
      const now = new Date().toISOString();
      const { salt, hash } = hashPassword(password);
      const finalRole = tier === 'admin' ? 'Admin' : role;
      db.prepare(
        `INSERT INTO members (id, name, name_key, role, tier, password_salt, password_hash, token_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(id, name, nameKey, finalRole, tier, salt, hash, now, now);

      syncOfficersWithMemberMutation({
        action: 'create',
        nextName: name,
        nextRole: finalRole,
        nextTier: tier,
      });

      writeLog('Member Created', 'member', `${name} (${finalRole})`, req.member!);
      res.status(201).json({
        member: {
          id,
          email: '',
          name,
          role: finalRole,
          tier,
          createdAt: now.slice(0, 10),
        },
      });
    },
  );

  app.patch(
    '/api/members/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const tier = req.body?.tier as MemberTier;
      const role = req.body?.role as ClubRole;

      if (
        name.length < 1 ||
        name.length > 100 ||
        !VALID_TIERS.includes(tier) ||
        !VALID_ROLES.includes(role)
      ) {
        res.status(400).json({ error: 'Invalid member update fields.' });
        return;
      }

      const current = db
        .prepare('SELECT * FROM members WHERE id = ?')
        .get(id) as MemberRow | undefined;
      if (!current) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }

      const nameKey = normalizeNameKey(name);
      if (nameKey !== current.name_key) {
        const collision = db
          .prepare('SELECT id FROM members WHERE name_key = ? AND id != ?')
          .get(nameKey, id) as { id: string } | undefined;
        if (collision) {
          res.status(409).json({
            error: `Another member already uses the login name "${name}".`,
          });
          return;
        }
      }

      const finalRole = tier === 'admin' ? 'Admin' : role;
      const now = new Date().toISOString();
      db.prepare(
        'UPDATE members SET name = ?, name_key = ?, role = ?, tier = ?, updated_at = ? WHERE id = ?',
      ).run(name, nameKey, finalRole, tier, now, id);

      syncOfficersWithMemberMutation({
        action: 'update',
        prevName: current.name,
        prevRole: current.role as ClubRole,
        prevTier: current.tier as MemberTier,
        nextName: name,
        nextRole: finalRole,
        nextTier: tier,
      });

      writeLog('Member Updated', 'member', `${name} (${finalRole})`, req.member!);
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/members/:id/password',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({
          error: 'New password must be between 6 and 128 characters.',
        });
        return;
      }

      const row = db
        .prepare('SELECT * FROM members WHERE id = ?')
        .get(id) as MemberRow | undefined;
      if (!row) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }

      const { salt, hash } = hashPassword(password);
      const nextTv = row.token_version + 1;
      const now = new Date().toISOString();
      db.prepare(
        'UPDATE members SET password_salt = ?, password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?',
      ).run(salt, hash, nextTv, now, id);

      writeLog(
        'Member Password Changed',
        'member',
        `${row.name} (${row.role})`,
        req.member!,
      );

      // If Admin updated their own password, return a fresh token so they remain signed in
      const refreshedToken =
        id === req.member!.id ? signToken(id, nextTv) : undefined;
      res.json({ ok: true, token: refreshedToken });
    },
  );

  app.delete(
    '/api/members/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const target = db
        .prepare('SELECT * FROM members WHERE id = ?')
        .get(id) as MemberRow | undefined;
      if (!target) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }
      if (target.tier === 'admin') {
        const row = db
          .prepare("SELECT COUNT(*) AS cnt FROM members WHERE tier = 'admin'")
          .get() as { cnt: number };
        if ((row?.cnt ?? 0) <= 1) {
          res.status(400).json({ error: 'Cannot remove the last Admin account.' });
          return;
        }
      }
      db.prepare('DELETE FROM members WHERE id = ?').run(id);
      syncOfficersWithMemberMutation({
        action: 'delete',
        prevName: target.name,
        prevRole: target.role as ClubRole,
        prevTier: target.tier as MemberTier,
      });
      writeLog(
        'Member Access Revoked',
        'member',
        `${target.name} (${target.role})`,
        req.member!,
      );
      res.json({ ok: true });
    },
  );

  // ===========================================================================
  // EVENTS CRUD (Top Board & Admin)
  // ===========================================================================
  app.post(
    '/api/events',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const date = req.body?.date;
      const category = req.body?.category as ClubEventCategory;
      const status = req.body?.status as ClubEventStatus;
      const place = typeof req.body?.place === 'string' ? req.body.place.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const rawImageUrl =
        typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
      const imageUrl =
        rawImageUrl && isSafeImageUrl(rawImageUrl) ? rawImageUrl : null;

      if (
        !title ||
        title.length > 140 ||
        !isValidDateStr(date) ||
        !VALID_EVENT_CATS.includes(category) ||
        !VALID_EVENT_STATUSES.includes(status)
      ) {
        res.status(400).json({ error: 'Invalid event payload.' });
        return;
      }

      const id = makeId('evt');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO events (id, title, date, category, status, place, description, image_url, created_by_uid, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        title,
        date,
        category,
        status,
        place.slice(0, 120) || 'School Grounds',
        description.slice(0, 600),
        imageUrl || null,
        req.member!.id,
        now,
        now,
      );

      writeLog('Event Published', 'event', `${title} (${date})`, req.member!);
      res.status(201).json({ id });
    },
  );

  app.patch(
    '/api/events/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const date = req.body?.date;
      const category = req.body?.category as ClubEventCategory;
      const status = req.body?.status as ClubEventStatus;
      const place = typeof req.body?.place === 'string' ? req.body.place.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const rawImageUrl =
        typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
      const imageUrl =
        rawImageUrl && isSafeImageUrl(rawImageUrl) ? rawImageUrl : null;

      if (
        !title ||
        title.length > 140 ||
        !isValidDateStr(date) ||
        !VALID_EVENT_CATS.includes(category) ||
        !VALID_EVENT_STATUSES.includes(status)
      ) {
        res.status(400).json({ error: 'Invalid event fields.' });
        return;
      }

      db.prepare(
        `UPDATE events SET title = ?, date = ?, category = ?, status = ?, place = ?, description = ?, image_url = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        title,
        date,
        category,
        status,
        place.slice(0, 120),
        description.slice(0, 600),
        imageUrl || null,
        new Date().toISOString(),
        id,
      );

      writeLog('Event Updated', 'event', `${title} · ${status}`, req.member!);
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/events/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const ev = db.prepare('SELECT title FROM events WHERE id = ?').get(id) as
        | { title: string }
        | undefined;
      db.prepare('DELETE FROM events WHERE id = ?').run(id);
      if (ev) writeLog('Event Deleted', 'event', ev.title, req.member!);
      res.json({ ok: true });
    },
  );

  // ===========================================================================
  // PENDING PROJECTS CRUD (Top Board & Admin)
  // ===========================================================================
  app.post(
    '/api/pending-projects',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const date = req.body?.date;
      const place = typeof req.body?.place === 'string' ? req.body.place.trim() : '';
      const permission = req.body?.permission as ProjectPermission;

      if (
        !name ||
        name.length > 140 ||
        !isValidDateStr(date) ||
        !VALID_PERMS.includes(permission)
      ) {
        res.status(400).json({ error: 'Invalid pending project payload.' });
        return;
      }

      const id = makeId('pend');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO pending_projects (id, name, date, place, permission, owner_uid, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, name, date, place.slice(0, 120), permission, req.member!.id, now, now);

      writeLog('Pending Project Added', 'project', `${name} (${date})`, req.member!);
      res.status(201).json({ id });
    },
  );

  app.patch(
    '/api/pending-projects/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const date = req.body?.date;
      const place = typeof req.body?.place === 'string' ? req.body.place.trim() : '';
      const permission = req.body?.permission as ProjectPermission;

      if (
        !name ||
        name.length > 140 ||
        !isValidDateStr(date) ||
        !VALID_PERMS.includes(permission)
      ) {
        res.status(400).json({ error: 'Invalid pending project update.' });
        return;
      }

      db.prepare(
        'UPDATE pending_projects SET name = ?, date = ?, place = ?, permission = ?, updated_at = ? WHERE id = ?',
      ).run(name, date, place.slice(0, 120), permission, new Date().toISOString(), id);

      writeLog(
        'Pending Project Updated',
        'project',
        `${name} · ${permission}`,
        req.member!,
      );
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/pending-projects/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const proj = db
        .prepare('SELECT name FROM pending_projects WHERE id = ?')
        .get(id) as { name: string } | undefined;
      db.prepare('DELETE FROM pending_projects WHERE id = ?').run(id);
      if (proj) writeLog('Pending Project Deleted', 'project', proj.name, req.member!);
      res.json({ ok: true });
    },
  );

  // ===========================================================================
  // COMPLETED PROJECTS & PHOTOS (Top Board & Admin)
  // ===========================================================================
  app.post(
    '/api/completed-projects',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const date = req.body?.date;
      const summary =
        typeof req.body?.summary === 'string'
          ? req.body.summary.trim().slice(0, 400)
          : null;

      if (!name || name.length > 140 || !isValidDateStr(date)) {
        res.status(400).json({ error: 'Invalid completed project payload.' });
        return;
      }

      const id = makeId('done');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO completed_projects (id, name, date, summary, created_by_uid, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, name, date, summary || null, req.member!.id, now, now);

      writeLog(
        'Completed Project Logged',
        'project',
        `${name} (${date})`,
        req.member!,
      );
      res.status(201).json({ id });
    },
  );

  app.patch(
    '/api/completed-projects/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const date = req.body?.date;
      const summary =
        typeof req.body?.summary === 'string'
          ? req.body.summary.trim().slice(0, 400)
          : null;

      if (!name || name.length > 140 || !isValidDateStr(date)) {
        res.status(400).json({ error: 'Invalid completed project update.' });
        return;
      }

      db.prepare(
        'UPDATE completed_projects SET name = ?, date = ?, summary = ?, updated_at = ? WHERE id = ?',
      ).run(name, date, summary || null, new Date().toISOString(), id);

      writeLog(
        'Completed Project Updated',
        'project',
        `${name} (${date})`,
        req.member!,
      );
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/completed-projects/:id',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const proj = db
        .prepare('SELECT name FROM completed_projects WHERE id = ?')
        .get(id) as { name: string } | undefined;
      db.prepare('DELETE FROM completed_projects WHERE id = ?').run(id);
      if (proj) writeLog('Completed Project Removed', 'project', proj.name, req.member!);
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/completed-projects/:id/photos',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const projectId = req.params.id;
      const caption =
        typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 160) : '';
      const dataUrls = Array.isArray(req.body?.dataUrls)
        ? (req.body.dataUrls as unknown[]).filter(
            (u): u is string =>
              isSafeImageUrl(u) && u.trim().length >= 10 && u.trim().length <= 450000,
          )
        : [];

      const exists = db
        .prepare('SELECT id FROM completed_projects WHERE id = ?')
        .get(projectId);
      if (!exists || dataUrls.length === 0) {
        res.status(400).json({ error: 'Valid project and photos required.' });
        return;
      }

      const now = new Date().toISOString();
      const stmt = db.prepare(
        `INSERT INTO completed_project_photos (id, project_id, data_url, caption, uploaded_by_uid, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const url of dataUrls.slice(0, 12)) {
        stmt.run(makeId('photo'), projectId, url, caption, req.member!.id, now);
      }

      writeLog(
        'Project Photos Uploaded',
        'photo',
        `${dataUrls.length} photo(s) added to ${caption || projectId}`,
        req.member!,
      );
      res.status(201).json({ ok: true });
    },
  );

  app.delete(
    '/api/completed-projects/:projectId/photos/:photoId',
    requireAuth,
    requireTopBoardOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const { projectId, photoId } = req.params;
      db.prepare(
        'DELETE FROM completed_project_photos WHERE id = ? AND project_id = ?',
      ).run(photoId, projectId);
      writeLog('Project Photo Removed', 'photo', `Photo ${photoId} removed`, req.member!);
      res.json({ ok: true });
    },
  );

  // ===========================================================================
  // BUDGET LEDGER (Treasurer & Admin)
  // ===========================================================================
  app.post(
    '/api/budget-entries',
    requireAuth,
    requireTreasurerOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const date = req.body?.date;
      const type = req.body?.type;
      const amount = Number(req.body?.amount);
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const category =
        typeof req.body?.category === 'string' && req.body.category.trim()
          ? req.body.category.trim().slice(0, 60)
          : 'General';

      if (
        !isValidDateStr(date) ||
        (type !== 'add' && type !== 'remove') ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 100_000_000 ||
        !description ||
        description.length > 200
      ) {
        res.status(400).json({ error: 'Invalid budget entry.' });
        return;
      }

      const id = makeId('bud');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO budget_entries (id, date, type, amount, description, category, updated_by, updated_by_uid, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        date,
        type,
        amount,
        description,
        category,
        req.member!.name,
        req.member!.id,
        now,
      );

      writeLog(
        type === 'add' ? 'Budget Income' : 'Budget Expense',
        'budget',
        `LKR ${amount.toLocaleString()} – ${description}`,
        req.member!,
      );
      res.status(201).json({ id });
    },
  );

  app.patch(
    '/api/budget-entries/:id',
    requireAuth,
    requireTreasurerOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const date = req.body?.date;
      const type = req.body?.type;
      const amount = Number(req.body?.amount);
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const category =
        typeof req.body?.category === 'string' && req.body.category.trim()
          ? req.body.category.trim().slice(0, 60)
          : 'General';

      if (
        !isValidDateStr(date) ||
        (type !== 'add' && type !== 'remove') ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 100_000_000 ||
        !description ||
        description.length > 200
      ) {
        res.status(400).json({ error: 'Invalid budget entry update.' });
        return;
      }

      db.prepare(
        `UPDATE budget_entries SET date = ?, type = ?, amount = ?, description = ?, category = ?, updated_by = ?, updated_by_uid = ?
         WHERE id = ?`,
      ).run(
        date,
        type,
        amount,
        description,
        category,
        req.member!.name,
        req.member!.id,
        id,
      );

      writeLog(
        'Budget Entry Updated',
        'budget',
        `LKR ${amount.toLocaleString()} – ${description}`,
        req.member!,
      );
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/budget-entries/:id',
    requireAuth,
    requireTreasurerOrAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const row = db
        .prepare('SELECT amount, description FROM budget_entries WHERE id = ?')
        .get(id) as { amount: number; description: string } | undefined;
      db.prepare('DELETE FROM budget_entries WHERE id = ?').run(id);
      if (row) {
        writeLog(
          'Budget Entry Removed',
          'budget',
          `LKR ${row.amount.toLocaleString()} – ${row.description}`,
          req.member!,
        );
      }
      res.json({ ok: true });
    },
  );

  // ===========================================================================
  // ADMIN REGISTRATION REVIEW
  // ===========================================================================
  app.patch(
    '/api/registrations/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const status = req.body?.status as RegistrationStatus;
      const reviewNote =
        typeof req.body?.reviewNote === 'string'
          ? req.body.reviewNote.trim().slice(0, 300)
          : '';

      if (!VALID_REG_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }

      const row = db
        .prepare('SELECT ref_number, full_name FROM registrations WHERE id = ?')
        .get(id) as { ref_number: string; full_name: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Registration not found.' });
        return;
      }

      db.prepare(
        'UPDATE registrations SET status = ?, review_note = ?, reviewed_by = ?, updated_at = ? WHERE id = ?',
      ).run(
        status,
        reviewNote || null,
        req.member!.name,
        new Date().toISOString(),
        id,
      );

      writeLog(
        `Registration ${status}`,
        'registration',
        `${row.ref_number} – ${row.full_name}`,
        req.member!,
      );
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/registrations/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = req.params.id;
      const row = db
        .prepare('SELECT ref_number, full_name FROM registrations WHERE id = ?')
        .get(id) as { ref_number: string; full_name: string } | undefined;
      db.prepare('DELETE FROM registrations WHERE id = ?').run(id);
      if (row) {
        writeLog(
          'Registration Deleted',
          'registration',
          `${row.ref_number} – ${row.full_name}`,
          req.member!,
        );
      }
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/admin/export-static-zip',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const distDir = path.resolve(process.cwd(), 'dist');
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).json({
          error: 'Static build not found. Run "npm run build" first.',
        });
        return;
      }

      const preseed = {
        siteConfig: getSiteConfigFromDb(),
        events: getEventsFromDb(),
        completedProjects: getCompletedProjectsFromDb(),
      };
      const serializedPreseed = JSON.stringify(preseed)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
      const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8');
      const injectedHtml = rawHtml.replace(
        '</head>',
        () =>
          `  <script>window.__SJSC_PRESEED__=${serializedPreseed};</script>\n  </head>`,
      );

      const zipFiles: { name: string; data: Buffer }[] = [];
      const walk = (dir: string, relBase: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          const absPath = path.join(dir, entry.name);
          const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            if (relPath === 'src') continue;
            walk(absPath, relPath);
          } else if (entry.isFile()) {
            zipFiles.push({
              name: relPath,
              data:
                relPath === 'index.html'
                  ? Buffer.from(injectedHtml, 'utf8')
                  : fs.readFileSync(absPath),
            });
          }
        }
      };
      walk(distDir, '');

      const localHeaders: Buffer[] = [];
      const centralHeaders: Buffer[] = [];
      let offset = 0;

      for (const file of zipFiles) {
        const nameBuf = Buffer.from(file.name, 'utf8');
        const crc = zlib.crc32(file.data) >>> 0;
        const compressed = zlib.deflateRawSync(file.data);
        const useDeflate = compressed.length < file.data.length;
        const payload = useDeflate ? compressed : file.data;
        const method = useDeflate ? 8 : 0;

        const local = Buffer.alloc(30 + nameBuf.length);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt16LE(0, 10);
        local.writeUInt16LE(0, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(payload.length, 18);
        local.writeUInt32LE(file.data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);
        nameBuf.copy(local, 30);

        const central = Buffer.alloc(46 + nameBuf.length);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt16LE(0, 12);
        central.writeUInt16LE(0, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(payload.length, 20);
        central.writeUInt32LE(file.data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(0, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34);
        central.writeUInt16LE(0, 36);
        central.writeUInt32LE(0, 38);
        central.writeUInt32LE(offset, 42);
        nameBuf.copy(central, 46);

        localHeaders.push(local, payload);
        centralHeaders.push(central);
        offset += local.length + payload.length;
      }

      const centralDir = Buffer.concat(centralHeaders);
      const endRecord = Buffer.alloc(22);
      endRecord.writeUInt32LE(0x06054b50, 0);
      endRecord.writeUInt16LE(0, 4);
      endRecord.writeUInt16LE(0, 6);
      endRecord.writeUInt16LE(zipFiles.length, 8);
      endRecord.writeUInt16LE(zipFiles.length, 10);
      endRecord.writeUInt32LE(centralDir.length, 12);
      endRecord.writeUInt32LE(offset, 16);
      endRecord.writeUInt16LE(0, 20);

      const archive = Buffer.concat([...localHeaders, centralDir, endRecord]);
      writeLog(
        'Static Site Exported',
        'config',
        'Downloaded static hosting ZIP bundle',
        req.member!,
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="sivali-science-club-static.zip"',
      );
      res.setHeader('Content-Length', String(archive.length));
      res.send(archive);
    },
  );

  // Ensure unmatched /api/* routes return JSON 404 rather than HTML
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ===========================================================================
  // VITE DEV MIDDLEWARE OR PRODUCTION STATIC
  // ===========================================================================
  let servedViaVite = false;
  if (process.env.NODE_ENV !== 'production') {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      servedViaVite = true;
    } catch {
      // Fall back to prebuilt dist/ when vite dev package is unavailable
    }
  }

  if (!servedViaVite) {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Application build not found. Run "npm run build" first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
