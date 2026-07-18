import fs from 'fs/promises';
import path from 'path';

// Per-user data isolation. Every store (journal, patterns, XP, backups)
// lives under <repo>/users/<email-slug>/, so each login email gets its own
// journal, onboarding state, and progression.

const DATA_DIR = path.join(process.cwd(), '..');
const USERS_DIR = path.join(DATA_DIR, 'users');

/** Header the client sends to identify the mock-auth user. */
export const USER_HEADER = 'x-reflect-user';

export function userSlug(email: string): string {
  const base = email.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return base || 'anonymous';
}

export function userEmailFromRequest(req: Request): string | null {
  const raw = req.headers.get(USER_HEADER);
  return raw && raw.trim() ? raw.trim() : null;
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// Legacy single-user files that predate per-user storage. The very first
// user directory ever created adopts them, so existing data survives the
// switch to multi-user instead of orphaning at the repo root.
const LEGACY_FILES = [
  'journal_data.json',
  'patterns_data.json',
  'gamification_data.json',
  'journal_history.json',
];
const LEGACY_BACKUP_DIR = '.journal_backups';

/** Resolve (and create) the data directory for a user email. */
export async function resolveUserDir(email: string): Promise<string> {
  const dir = path.join(USERS_DIR, userSlug(email));
  if (await exists(dir)) return dir;

  const isFirstUser = !(await exists(USERS_DIR));
  await fs.mkdir(dir, { recursive: true });

  if (isFirstUser) {
    for (const file of LEGACY_FILES) {
      const src = path.join(DATA_DIR, file);
      if (await exists(src)) {
        await fs.copyFile(src, path.join(dir, file));
      }
    }
    const legacyBackups = path.join(DATA_DIR, LEGACY_BACKUP_DIR);
    if (await exists(legacyBackups)) {
      await fs.cp(legacyBackups, path.join(dir, LEGACY_BACKUP_DIR), { recursive: true });
    }
  }

  return dir;
}
