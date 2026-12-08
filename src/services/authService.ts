import type { UserAccount } from '../types';

const USERS_KEY = 'tubeboost_users_v1';
const SESSION_KEY = 'tubeboost_session_v1';

interface StoredUser extends UserAccount {
  passwordHash: string;
}

async function hashPassword(password: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(`tb_salt_${password}`);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback if subtle crypto is unavailable
  }
  let hash = 0;
  const salted = `tb_salt_${password}`;
  for (let i = 0; i < salted.length; i++) {
    hash = (hash << 5) - hash + salted.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

function loadUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: StoredUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function toPublicUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    username: u.username,
    defaultLanguage: u.defaultLanguage || 'English',
    createdAt: u.createdAt,
  };
}

export function suggestUsernameFromName(fullName: string): string {
  const cleaned = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '_');
  if (!cleaned) return '';
  return cleaned.slice(0, 20);
}

export function getCurrentUser(): UserAccount | null {
  try {
    const userId = localStorage.getItem(SESSION_KEY);
    if (!userId) return null;
    const users = loadUsers();
    const found = users.find((u) => u.id === userId);
    return found ? toPublicUser(found) : null;
  } catch {
    return null;
  }
}

export async function signUpUser(params: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  username?: string;
  acceptedTerms: boolean;
}): Promise<UserAccount> {
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;
  const confirmPassword = params.confirmPassword;

  if (!fullName || fullName.length < 2) {
    throw new Error('Please enter your full name.');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (password !== confirmPassword) {
    throw new Error('Passwords do not match. Please enter the same password twice.');
  }
  if (!params.acceptedTerms) {
    throw new Error('Please accept the Terms & Conditions to create your account.');
  }

  const users = loadUsers();
  if (users.some((u) => u.email === email)) {
    throw new Error('An account with this email already exists. Try signing in instead.');
  }

  const derivedHandle =
    params.username?.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_.-]/g, '') ||
    suggestUsernameFromName(fullName) ||
    `creator_${Math.floor(1000 + Math.random() * 9000)}`;

  const newUser: StoredUser = {
    id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fullName,
    email,
    username: derivedHandle,
    defaultLanguage: 'English',
    createdAt: Date.now(),
    passwordHash: await hashPassword(password),
  };

  users.push(newUser);
  saveUsers(users);
  localStorage.setItem(SESSION_KEY, newUser.id);
  return toPublicUser(newUser);
}

export async function loginUser(params: {
  email: string;
  password: string;
}): Promise<UserAccount> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!email || !password) {
    throw new Error('Please enter both your email and password.');
  }

  const users = loadUsers();
  const found = users.find((u) => u.email === email);
  if (!found) {
    throw new Error('No account found with that email address.');
  }

  const hash = await hashPassword(password);
  if (found.passwordHash !== hash) {
    throw new Error('Incorrect password. Please try again or use Forgot password.');
  }

  localStorage.setItem(SESSION_KEY, found.id);
  return toPublicUser(found);
}

export async function resetUserPassword(params: {
  email: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  if (!email) {
    throw new Error('Please enter your account email address.');
  }
  if (params.newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  if (params.newPassword !== params.confirmPassword) {
    throw new Error('New passwords do not match.');
  }

  const users = loadUsers();
  const idx = users.findIndex((u) => u.email === email);
  if (idx === -1) {
    throw new Error('No account found with that email address.');
  }

  users[idx] = {
    ...users[idx],
    passwordHash: await hashPassword(params.newPassword),
  };
  saveUsers(users);
}

export function updateUserProfile(
  userId: string,
  patch: Partial<Pick<UserAccount, 'fullName' | 'username' | 'defaultLanguage'>>
): UserAccount {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    throw new Error('Session expired. Please log in again.');
  }

  const updated: StoredUser = {
    ...users[idx],
    ...(patch.fullName !== undefined ? { fullName: patch.fullName.trim() || users[idx].fullName } : {}),
    ...(patch.username !== undefined
      ? {
          username:
            patch.username.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_.-]/g, '') ||
            users[idx].username,
        }
      : {}),
    ...(patch.defaultLanguage !== undefined ? { defaultLanguage: patch.defaultLanguage } : {}),
  };

  users[idx] = updated;
  saveUsers(users);
  return toPublicUser(updated);
}

export function logoutUser() {
  localStorage.removeItem(SESSION_KEY);
}
