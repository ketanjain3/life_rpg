const AUTH_KEY = 'reflect_auth_user';

export interface MockUser {
  name: string;
  email: string;
}

export function getMockUser(): MockUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as MockUser) : null;
  } catch {
    return null;
  }
}

export function setMockUser(user: MockUser): void {
  window.localStorage.setItem(AUTH_KEY, JSON.stringify(user));
}

export function clearMockUser(): void {
  window.localStorage.removeItem(AUTH_KEY);
}
