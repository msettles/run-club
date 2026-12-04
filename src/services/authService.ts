import { safeAuthReturnUrl } from '../utils/authReturn';
import { 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect, 
  sendSignInLinkToEmail, 
  isSignInWithEmailLink, 
  signInWithEmailLink, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut, 
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from './firebase';

const EMAIL_STORAGE_KEY = 'woodchuckers_email_for_sign_in';

/**
 * Sign in with Google (Popup with redirect fallback)
 */
export async function loginWithGoogle(): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (error: any) {
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
      console.warn('Popup blocked, attempting redirect sign-in...');
      await signInWithRedirect(auth, provider);
      return null;
    }
    console.error('Google sign-in error:', error);
    throw error;
  }
}

/**
 * Send Passwordless Email Magic Link
 */
export async function sendPasswordlessEmailLink(email: string, returnUrl?: string): Promise<void> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const actionCodeSettings = {
    // URL to redirect back to. Must be on the authorized domain list.
    url: safeAuthReturnUrl(window.location.href, returnUrl),
    handleCodeInApp: true,
  };

  try {
    await sendSignInLinkToEmail(auth, cleanEmail, actionCodeSettings);
    // Save email locally so the user doesn't have to re-enter it on the same device
    try { window.localStorage.setItem(EMAIL_STORAGE_KEY, cleanEmail); } catch { /* Email confirmation is available if browser storage is blocked. */ }
  } catch (error: any) {
    console.error('Error sending passwordless sign-in link:', error);
    throw error;
  }
}

/**
 * Plain-language message for a failed "email me a link" request.
 * Firebase's own text ("Firebase: Error (auth/quota-exceeded).") means nothing to runners.
 */
export function emailLinkErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code || '';
  switch (code) {
    case 'auth/quota-exceeded':
    case 'auth/too-many-requests':
      return "We can't send any more sign-in emails right now (the daily limit was reached). Please use “Continue with Google”, or try the email link again tomorrow.";
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return "That doesn't look like a valid email address. Please check it and try again.";
    case 'auth/network-request-failed':
      return "Couldn't reach the sign-in service. Please check your connection and try again.";
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/unauthorized-domain':
      return "Email sign-in isn't available right now. Please use “Continue with Google”, and let a club organizer know.";
    default:
      return "Couldn't send the sign-in link. Please try again, or use “Continue with Google”.";
  }
}

/**
 * Sign in with Email & Password
 */
export async function loginWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const cleanEmail = email.trim().toLowerCase();
  const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return result.user;
}

/**
 * Create a new account with Email & Password
 */
export async function registerWithEmailPassword(email: string, password: string): Promise<FirebaseUser> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const cleanEmail = email.trim().toLowerCase();
  const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  return result.user;
}

/**
 * Send a password reset email
 */
export async function sendPasswordReset(email: string, returnUrl?: string): Promise<void> {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const cleanEmail = email.trim().toLowerCase();
  const actionCodeSettings = {
    url: safeAuthReturnUrl(window.location.href, returnUrl),
    handleCodeInApp: false,
  };
  await sendPasswordResetEmail(auth, cleanEmail, actionCodeSettings);
}

/**
 * Plain-language message for Email & Password sign-in / sign-up errors.
 */
export function emailPasswordErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code || '';
  switch (code) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return "That doesn't look like a valid email address. Please check it and try again.";
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in with your password, resetting it, or using Google.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check and try again, or tap "Forgot password?".';
    case 'auth/user-not-found':
      return 'No account found for that email yet. Switch to "Create Account" to set a password.';
    case 'auth/weak-password':
      return 'Please choose a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes or use Google / Magic Link.';
    case 'auth/network-request-failed':
      return "Couldn't reach the sign-in service. Please check your connection and try again.";
    case 'auth/operation-not-allowed':
      return 'Email & password sign-in is not enabled on Firebase yet. Please ask an organizer to enable it, or use Google / Magic Link.';
    default:
      return 'Could not sign in with that email and password. Please try again.';
  }
}

/**
 * Check and complete passwordless email sign-in if the user opened a magic link
 */
let completingEmailLink: { url: string; promise: Promise<FirebaseUser> } | undefined;
export async function checkAndCompleteEmailLinkSignIn(): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured || !auth) return null;
  const signInUrl = window.location.href;
  if (!isSignInWithEmailLink(auth, signInUrl)) return null;
  if (completingEmailLink?.url === signInUrl) return completingEmailLink.promise;
  const returnUrl = safeAuthReturnUrl(signInUrl);
  const promise = (async () => {
    let email: string | null = null;
    try { email = window.localStorage.getItem(EMAIL_STORAGE_KEY); } catch { /* Confirm email below. */ }
    if (!email) email = window.prompt('Please confirm your email address to complete sign in:');
    if (!email?.trim()) throw new Error('Email is required to complete passwordless sign-in.');
    const result = await signInWithEmailLink(auth, email.trim().toLowerCase(), signInUrl);
    try { window.localStorage.removeItem(EMAIL_STORAGE_KEY); } catch { /* Storage may be blocked. */ }
    // Remove one-time credentials while retaining the check-in/run destination.
    window.history.replaceState({}, document.title, returnUrl);
    return result.user;
  })();
  completingEmailLink = { url: signInUrl, promise };
  try { return await promise; }
  finally { if (completingEmailLink?.promise === promise) completingEmailLink = undefined; }
}

/**
 * Sign out the current user
 */
export async function logoutUser(): Promise<void> {
  if (!isFirebaseConfigured || !auth) return;
  try {
    await signOut(auth);
  } catch (error: any) {
    console.error('Error signing out:', error);
    throw error;
  }
}

/**
 * Subscribe to auth state changes
 */
export function onAuthChange(callback: (user: FirebaseUser | null) => void): () => void {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}
