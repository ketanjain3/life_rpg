import { getMockUser } from './auth';

// Must match USER_HEADER in lib/userData.ts (kept separate because that
// module imports fs and can't be bundled client-side).
const USER_HEADER = 'x-reflect-user';

/**
 * fetch() wrapper that identifies the logged-in mock user to the API,
 * so every store (journal, patterns, XP) resolves to that user's data.
 */
export function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const user = getMockUser();
  const headers = new Headers(init.headers);
  if (user) headers.set(USER_HEADER, user.email);
  return fetch(input, { ...init, headers });
}
