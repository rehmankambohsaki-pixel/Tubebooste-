import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { UserAccount } from '../types';
import {
  auth,
  db,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';

export function suggestUsernameFromName(fullName: string): string {
  const cleaned = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '_');
  if (!cleaned) return '';
  return cleaned.slice(0, 20);
}

function sanitizeUsername(raw: string | undefined, fallbackName: string): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 60);
  if (cleaned) return cleaned;
  return suggestUsernameFromName(fallbackName) || `creator_${Math.floor(1000 + Math.random() * 9000)}`;
}

function mapFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? '';
  const message = err instanceof Error ? err.message : String(err);

  switch (code) {
    case 'auth/popup-closed-by-user':
      return new Error('Google sign-in window was closed before completing.');
    case 'auth/popup-blocked':
      return new Error('Popup was blocked by your browser. Please allow popups for this site and try again.');
    case 'auth/cancelled-popup-request':
      return new Error('Sign-in request was cancelled. Please try again.');
    case 'auth/email-already-in-use':
      return new Error('An account with this email already exists. Try logging in instead.');
    case 'auth/invalid-email':
      return new Error('Please enter a valid email address.');
    case 'auth/weak-password':
      return new Error('Password must be at least 6 characters.');
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return new Error('Incorrect email or password. Please check your credentials or reset your password.');
    case 'auth/too-many-requests':
      return new Error('Too many attempts right now. Please wait a moment and try again.');
    case 'auth/operation-not-allowed':
      return new Error(
        `Email/Password sign-in is not enabled yet in Firebase Console (Project: ${FIREBASE_PROJECT_ID} -> Authentication -> Sign-in method -> Email/Password). Meanwhile, you can sign in instantly with Google.`
      );
    case 'auth/network-request-failed':
      return new Error('Network error while connecting to Firebase. Please check your internet connection.');
    default:
      return new Error(message || 'Authentication failed. Please try again.');
  }
}

async function ensureUserProfile(
  fbUser: FirebaseUser,
  overrides?: { fullName?: string; username?: string; provider?: string }
): Promise<UserAccount> {
  const path = `users/${fbUser.uid}`;
  const docRef = doc(db, 'users', fbUser.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('offline') || msg.includes('unavailable')) {
      const fallbackName = (overrides?.fullName || fbUser.displayName || fbUser.email?.split('@')[0] || 'Creator')
        .trim()
        .slice(0, 120);
      return {
        id: fbUser.uid,
        fullName: fallbackName,
        email: (fbUser.email || '').slice(0, 200),
        username: sanitizeUsername(overrides?.username, fallbackName),
        defaultLanguage: 'English',
        photoURL: fbUser.photoURL ?? undefined,
        provider: overrides?.provider || fbUser.providerData?.[0]?.providerId,
        emailVerified: fbUser.emailVerified,
        createdAt: Date.now(),
      };
    }
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (existingSnap && existingSnap.exists()) {
    const data = existingSnap.data();
    const createdAtMs =
      typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now();
    return {
      id: fbUser.uid,
      fullName: String(data.fullName || fbUser.displayName || 'Aman Kamboj').slice(0, 120),
      email: String(data.email || fbUser.email || '').slice(0, 200),
      username: String(data.username || sanitizeUsername(undefined, fbUser.displayName || 'creator')).slice(0, 60),
      defaultLanguage: String(data.defaultLanguage || 'English').slice(0, 40),
      photoURL: typeof data.photoURL === 'string' && data.photoURL ? data.photoURL : fbUser.photoURL ?? undefined,
      provider: typeof data.provider === 'string' ? data.provider : fbUser.providerData?.[0]?.providerId,
      emailVerified: fbUser.emailVerified,
      createdAt: createdAtMs,
    };
  }

  const fallbackName = (overrides?.fullName || fbUser.displayName || fbUser.email?.split('@')[0] || 'Creator')
    .trim()
    .slice(0, 120);
  const email = (fbUser.email || `${fbUser.uid}@users.tubeboost.app`).trim().slice(0, 200);
  const username = sanitizeUsername(overrides?.username, fallbackName);
  const photoURL = (fbUser.photoURL || '').slice(0, 500);
  const provider = (overrides?.provider || fbUser.providerData?.[0]?.providerId || 'password').slice(0, 40);

  const profilePayload: Record<string, unknown> = {
    uid: fbUser.uid,
    fullName: fallbackName,
    email,
    username,
    defaultLanguage: 'English',
    provider,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (photoURL) {
    profilePayload.photoURL = photoURL;
  }

  try {
    await setDoc(docRef, profilePayload);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (!msg.includes('offline') && !msg.includes('unavailable')) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  return {
    id: fbUser.uid,
    fullName: fallbackName,
    email,
    username,
    defaultLanguage: 'English',
    ...(photoURL ? { photoURL } : {}),
    provider,
    emailVerified: fbUser.emailVerified,
    createdAt: Date.now(),
  };
}

export function subscribeToAuthChanges(
  callback: (state: { authReady: boolean; user: UserAccount | null }) => void
): () => void {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      callback({ authReady: true, user: null });
      return;
    }
    try {
      const profile = await ensureUserProfile(fbUser);
      callback({ authReady: true, user: profile });
    } catch (err) {
      console.error('Failed to load user profile:', err);
      callback({
        authReady: true,
        user: {
          id: fbUser.uid,
          fullName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Creator',
          email: fbUser.email || '',
          username: sanitizeUsername(undefined, fbUser.displayName || 'creator'),
          defaultLanguage: 'English',
          photoURL: fbUser.photoURL ?? undefined,
          emailVerified: fbUser.emailVerified,
          createdAt: Date.now(),
        },
      });
    }
  });
}

export async function signInWithGoogle(): Promise<UserAccount> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return await ensureUserProfile(result.user, { provider: 'google.com' });
  } catch (err) {
    throw mapFirebaseAuthError(err);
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
  const fullName = params.fullName.trim().slice(0, 120);
  const email = params.email.trim().toLowerCase().slice(0, 200);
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

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName }).catch(() => undefined);
    void sendEmailVerification(cred.user).catch(() => undefined);
    return await ensureUserProfile(cred.user, {
      fullName,
      username: params.username,
      provider: 'password',
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) {
      throw err;
    }
    throw mapFirebaseAuthError(err);
  }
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

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return await ensureUserProfile(cred.user);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) {
      throw err;
    }
    throw mapFirebaseAuthError(err);
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid account email address.');
  }

  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<Pick<UserAccount, 'fullName' | 'username' | 'defaultLanguage'>>
): Promise<UserAccount> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== userId) {
    throw new Error('Session expired. Please log in again.');
  }

  const path = `users/${userId}`;
  const docRef = doc(db, 'users', userId);
  const current = await ensureUserProfile(fbUser);

  const nextFullName =
    patch.fullName !== undefined
      ? (patch.fullName.trim() || current.fullName).slice(0, 120)
      : current.fullName;
  const nextUsername =
    patch.username !== undefined
      ? sanitizeUsername(patch.username, nextFullName)
      : current.username;
  const nextLang =
    patch.defaultLanguage !== undefined
      ? (patch.defaultLanguage.trim() || 'English').slice(0, 40)
      : current.defaultLanguage;

  try {
    await updateDoc(docRef, {
      fullName: nextFullName,
      username: nextUsername,
      defaultLanguage: nextLang,
      updatedAt: serverTimestamp(),
    });
    if (patch.fullName !== undefined && fbUser.displayName !== nextFullName) {
      await updateProfile(fbUser, { displayName: nextFullName }).catch(() => undefined);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  return {
    ...current,
    fullName: nextFullName,
    username: nextUsername,
    defaultLanguage: nextLang,
  };
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}
