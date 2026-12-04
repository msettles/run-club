import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({
  sendSignInLinkToEmail: vi.fn(),
  isSignInWithEmailLink: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
}));
vi.mock('./firebase', () => ({ isFirebaseConfigured: true, auth: {} }));
vi.mock('firebase/auth', () => ({ ...api, GoogleAuthProvider: vi.fn(), signInWithPopup: vi.fn(), signInWithRedirect: vi.fn(), signOut: vi.fn(), onAuthStateChanged: vi.fn() }));
import {
  checkAndCompleteEmailLinkSignIn,
  emailPasswordErrorMessage,
  loginWithEmailPassword,
  registerWithEmailPassword,
  sendPasswordlessEmailLink,
  sendPasswordReset,
} from './authService';
let storage: Map<string, string>;
let replaceState: ReturnType<typeof vi.fn>;
const emailKey = 'woodchuckers_email_for_sign_in';
beforeEach(() => {
  vi.clearAllMocks(); storage = new Map(); replaceState = vi.fn();
  vi.stubGlobal('document', { title: 'Run Club' });
  vi.stubGlobal('window', {
    location: { href: 'https://example.test/?checkin=true', origin: 'https://example.test' },
    localStorage: { getItem: (key: string) => storage.get(key) || null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
    history: { replaceState }, prompt: vi.fn().mockReturnValue(' Runner@Example.test '),
  });
  api.sendSignInLinkToEmail.mockResolvedValue(undefined);
  api.isSignInWithEmailLink.mockReturnValue(true);
  api.signInWithEmailLink.mockResolvedValue({ user: { uid: 'runner' } });
});
afterEach(() => vi.unstubAllGlobals());
it('puts QR/run return state in the email continuation URL, not just the homepage', async () => {
  await sendPasswordlessEmailLink(' Runner@Example.test ', 'https://example.test/?run=run-123&checkin=true');
  expect(api.sendSignInLinkToEmail).toHaveBeenCalledWith({}, 'runner@example.test', { url: 'https://example.test/?run=run-123&checkin=true', handleCodeInApp: true });
  expect(storage.get(emailKey)).toBe('runner@example.test');
});
it('preserves the check-in destination after redeeming the original one-time sign-in link', async () => {
  window.location.href = 'https://example.test/?run=run-123&checkin=true&mode=signIn&oobCode=secret';
  storage.set(emailKey, 'runner@example.test');
  await checkAndCompleteEmailLinkSignIn();
  expect(api.signInWithEmailLink).toHaveBeenCalledWith({}, 'runner@example.test', window.location.href);
  expect(replaceState).toHaveBeenCalledWith({}, 'Run Club', 'https://example.test/?run=run-123&checkin=true');
  expect(storage.has(emailKey)).toBe(false);
});
it('confirms email in another browser and deduplicates Strict Mode completion calls', async () => {
  let resolve!: (value: { user: { uid: string } }) => void;
  api.signInWithEmailLink.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  const first = checkAndCompleteEmailLinkSignIn(); const second = checkAndCompleteEmailLinkSignIn();
  expect(window.prompt).toHaveBeenCalledOnce(); expect(api.signInWithEmailLink).toHaveBeenCalledOnce();
  resolve({ user: { uid: 'runner' } });
  await expect(first).resolves.toEqual({ uid: 'runner' }); await expect(second).resolves.toEqual({ uid: 'runner' });
  expect(replaceState).toHaveBeenCalledWith({}, 'Run Club', 'https://example.test/?checkin=true');
});
it('does not report an email-send failure solely because browser storage is blocked', async () => {
  window.localStorage.setItem = () => { throw new Error('Storage blocked'); };
  await expect(sendPasswordlessEmailLink('runner@example.test')).resolves.toBeUndefined();
});
it('leaves failed links unconsumed and permits retry without navigating to check-in', async () => {
  api.signInWithEmailLink.mockRejectedValueOnce(new Error('Expired link'));
  await expect(checkAndCompleteEmailLinkSignIn()).rejects.toThrow('Expired link');
  expect(replaceState).not.toHaveBeenCalled();
  await expect(checkAndCompleteEmailLinkSignIn()).resolves.toEqual({ uid: 'runner' });
});
it('normalizes email for password sign-in, registration, and reset', async () => {
  api.signInWithEmailAndPassword.mockResolvedValueOnce({ user: { uid: 'p1' } });
  await expect(loginWithEmailPassword(' Runner@Example.test ', 'secret123')).resolves.toEqual({ uid: 'p1' });
  expect(api.signInWithEmailAndPassword).toHaveBeenCalledWith({}, 'runner@example.test', 'secret123');

  api.createUserWithEmailAndPassword.mockResolvedValueOnce({ user: { uid: 'p2' } });
  await expect(registerWithEmailPassword(' New@Example.test ', 'secret123')).resolves.toEqual({ uid: 'p2' });
  expect(api.createUserWithEmailAndPassword).toHaveBeenCalledWith({}, 'new@example.test', 'secret123');

  api.sendPasswordResetEmail.mockResolvedValueOnce(undefined);
  await expect(sendPasswordReset(' Reset@Example.test ', 'https://example.test/?checkin=true')).resolves.toBeUndefined();
  expect(api.sendPasswordResetEmail).toHaveBeenCalledWith({}, 'reset@example.test', { url: 'https://example.test/?checkin=true', handleCodeInApp: false });
});
it('maps Firebase email/password error codes to runner-friendly messages', () => {
  expect(emailPasswordErrorMessage({ code: 'auth/wrong-password' })).toContain('Incorrect email or password');
  expect(emailPasswordErrorMessage({ code: 'auth/weak-password' })).toContain('at least 6 characters');
  expect(emailPasswordErrorMessage({ code: 'auth/email-already-in-use' })).toContain('already exists');
  expect(emailPasswordErrorMessage({ code: 'auth/operation-not-allowed' })).toContain('not enabled');
});
