import {
  getEnvOrSavedFirebaseConfig,
  getFirebaseAppInstance,
  getFirestoreInstance,
} from './firebaseBridge';
import { formatLocalISODate } from './legalEngine';
import type { UserAccount, UserRole } from '../types/legal';

export const PRIMARY_ADMIN_EMAIL = 'enriqueserrano300594@gmail.com';
export const PRIMARY_ADMIN_NAME = 'Lic. Eduardo Enrique Fleites Serrano';

const LOCAL_USERS_KEY = 'e2fs_auth_users_v1';
const LOCAL_SESSION_KEY = 'e2fs_auth_session_v1';

interface LocalStoredUser extends UserAccount {
  passwordHash: string;
  salt: string;
}

export interface AuthResult {
  ok: boolean;
  user?: UserAccount;
  error?: string;
}

export function isPrimaryAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'admin') return 'Administrador';
  if (role === 'abogado') return 'Abogado / Colaborador';
  return 'Auxiliar Documental';
}

export function isFirebaseAuthEnabled(): boolean {
  return Boolean(getEnvOrSavedFirebaseConfig());
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback determinista para entornos de prueba sin SubtleCrypto
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(16, '0');
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function stripSecrets(u: LocalStoredUser): UserAccount {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    authProvider: u.authProvider,
  };
}

function readLocalUsers(): LocalStoredUser[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalStoredUser[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: LocalStoredUser[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

export function hasLocalAdminConfigured(): boolean {
  return readLocalUsers().some((u) => u.role === 'admin' && u.active);
}

export function getLocalSessionUser(): UserAccount | null {
  if (typeof window === 'undefined') return null;
  const uid = window.localStorage.getItem(LOCAL_SESSION_KEY);
  if (!uid) return null;
  const found = readLocalUsers().find((u) => u.id === uid);
  return found ? stripSecrets(found) : null;
}

function setLocalSessionUser(uid: string | null): void {
  if (typeof window === 'undefined') return;
  if (!uid) {
    window.localStorage.removeItem(LOCAL_SESSION_KEY);
  } else {
    window.localStorage.setItem(LOCAL_SESSION_KEY, uid);
  }
}

async function ensureFirestoreUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserAccount> {
  const firestore = await getFirestoreInstance();
  const normalizedEmail = email.trim().toLowerCase();
  const isAdminEmail = isPrimaryAdminEmail(normalizedEmail);
  const now = formatLocalISODate();

  if (!firestore) {
    return {
      id: uid,
      name: displayName || (isAdminEmail ? PRIMARY_ADMIN_NAME : normalizedEmail),
      email: normalizedEmail,
      role: isAdminEmail ? 'admin' : 'auxiliar',
      active: isAdminEmail,
      createdAt: now,
      updatedAt: now,
      authProvider: 'firebase',
    };
  }

  const { doc, getDoc, setDoc } = await import('firebase/firestore');
  const userRef = doc(firestore, 'users', uid);
  const snap = await getDoc(userRef);

  if (snap.exists()) {
    const data = snap.data() as Omit<UserAccount, 'id' | 'authProvider'>;
    return {
      id: uid,
      name: data.name || displayName || normalizedEmail,
      email: data.email || normalizedEmail,
      role: isAdminEmail ? 'admin' : data.role,
      active: isAdminEmail ? true : Boolean(data.active),
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
      authProvider: 'firebase',
    };
  }

  const newProfile = {
    name: (displayName || (isAdminEmail ? PRIMARY_ADMIN_NAME : normalizedEmail)).trim(),
    email: normalizedEmail,
    role: (isAdminEmail ? 'admin' : 'auxiliar') as UserRole,
    active: isAdminEmail,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(userRef, newProfile);
  return {
    id: uid,
    ...newProfile,
    authProvider: 'firebase',
  };
}

/**
 * Registro de cuenta (en Firebase Auth o en modo Local con SHA-256 + salt).
 * - Si el correo es el del Administrador principal (enriqueserrano300594@gmail.com), se crea como `admin` activo.
 * - Cualquier otra cuenta inicia como `auxiliar` con `active: false` (pendiente de aprobación del Admin).
 */
export async function registerAccount(params: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (name.length < 3) {
    return { ok: false, error: 'Ingrese su nombre completo (mínimo 3 caracteres).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Ingrese un correo electrónico válido.' };
  }
  if (password.length < 8) {
    return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }

  if (isFirebaseAuthEnabled()) {
    try {
      const app = await getFirebaseAppInstance();
      if (!app) return { ok: false, error: 'No se pudo inicializar Firebase Auth.' };
      const { createUserWithEmailAndPassword, getAuth, updateProfile } = await import(
        'firebase/auth'
      );
      const auth = getAuth(app);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      const account = await ensureFirestoreUserProfile(cred.user.uid, email, name);
      return { ok: true, user: account };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al crear cuenta en Firebase.';
      return { ok: false, error: msg };
    }
  }

  const users = readLocalUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'Ya existe una cuenta registrada con este correo electrónico.' };
  }

  const isAdmin = isPrimaryAdminEmail(email);
  const salt = generateSalt();
  const passwordHash = await sha256Hex(`${salt}:${password}`);
  const now = formatLocalISODate();

  const stored: LocalStoredUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    email,
    role: isAdmin ? 'admin' : 'auxiliar',
    active: isAdmin,
    createdAt: now,
    updatedAt: now,
    authProvider: 'local',
    salt,
    passwordHash,
  };

  writeLocalUsers([stored, ...users]);
  setLocalSessionUser(stored.id);
  return { ok: true, user: stripSecrets(stored) };
}

/**
 * Inicio de sesión con correo y contraseña.
 */
export async function loginWithEmailPassword(params: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!email || !password) {
    return { ok: false, error: 'Ingrese correo electrónico y contraseña.' };
  }

  if (isFirebaseAuthEnabled()) {
    try {
      const app = await getFirebaseAppInstance();
      if (!app) return { ok: false, error: 'No se pudo inicializar Firebase Auth.' };
      const { getAuth, signInWithEmailAndPassword } = await import('firebase/auth');
      const auth = getAuth(app);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const account = await ensureFirestoreUserProfile(
        cred.user.uid,
        cred.user.email || email,
        cred.user.displayName || ''
      );
      return { ok: true, user: account };
    } catch {
      return { ok: false, error: 'Correo o contraseña incorrectos en Firebase.' };
    }
  }

  const users = readLocalUsers();
  const found = users.find((u) => u.email.toLowerCase() === email);
  if (!found) {
    return {
      ok: false,
      error: isPrimaryAdminEmail(email)
        ? 'Tu cuenta de Administrador aún no ha sido activada en este equipo. Usa la pestaña "Activar Admin".'
        : 'No existe una cuenta registrada con ese correo electrónico.',
    };
  }

  const computed = await sha256Hex(`${found.salt}:${password}`);
  if (computed !== found.passwordHash) {
    return { ok: false, error: 'Contraseña incorrecta.' };
  }

  setLocalSessionUser(found.id);
  return { ok: true, user: stripSecrets(found) };
}

/**
 * Inicio de sesión con Google (disponible cuando Firebase está conectado).
 */
export async function loginWithGoogle(): Promise<AuthResult> {
  if (!isFirebaseAuthEnabled()) {
    return {
      ok: false,
      error: 'Conecta tu proyecto de Firebase desde el panel de Administrador para habilitar Google Sign-In.',
    };
  }
  try {
    const app = await getFirebaseAppInstance();
    if (!app) return { ok: false, error: 'Firebase no inicializado.' };
    const { getAuth, GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
    const auth = getAuth(app);
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    const account = await ensureFirestoreUserProfile(
      cred.user.uid,
      cred.user.email || '',
      cred.user.displayName || ''
    );
    return { ok: true, user: account };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.';
    return { ok: false, error: msg };
  }
}

export async function logoutCurrentUser(): Promise<void> {
  setLocalSessionUser(null);
  if (isFirebaseAuthEnabled()) {
    try {
      const app = await getFirebaseAppInstance();
      if (app) {
        const { getAuth, signOut } = await import('firebase/auth');
        await signOut(getAuth(app));
      }
    } catch {
      // Ignore
    }
  }
}

export async function subscribeFirebaseAuth(
  onUserChange: (user: UserAccount | null) => void
): Promise<() => void> {
  if (!isFirebaseAuthEnabled()) {
    onUserChange(getLocalSessionUser());
    return () => {};
  }
  const app = await getFirebaseAppInstance();
  if (!app) {
    onUserChange(null);
    return () => {};
  }
  const { getAuth, onAuthStateChanged } = await import('firebase/auth');
  const auth = getAuth(app);
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser || !fbUser.email) {
      onUserChange(null);
      return;
    }
    const account = await ensureFirestoreUserProfile(
      fbUser.uid,
      fbUser.email,
      fbUser.displayName || ''
    );
    onUserChange(account);
  });
}

export async function listAllUsers(): Promise<UserAccount[]> {
  if (isFirebaseAuthEnabled()) {
    const firestore = await getFirestoreInstance();
    if (firestore) {
      try {
        const { collection, getDocs } = await import('firebase/firestore');
        const snap = await getDocs(collection(firestore, 'users'));
        return snap.docs.map((d) => {
          const data = d.data() as Omit<UserAccount, 'id' | 'authProvider'>;
          return {
            id: d.id,
            name: data.name,
            email: data.email,
            role: data.role,
            active: Boolean(data.active),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
            authProvider: 'firebase',
          };
        });
      } catch {
        return [];
      }
    }
  }
  return readLocalUsers().map(stripSecrets);
}

/**
 * Creación directa de colaborador pre-aprobado por el Administrador (en modo local).
 */
export async function adminCreateCollaborator(params: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AuthResult> {
  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (name.length < 3) return { ok: false, error: 'Nombre obligatorio (mínimo 3 caracteres).' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Correo electrónico inválido.' };
  }
  if (password.length < 8) {
    return { ok: false, error: 'La contraseña temporal debe tener al menos 8 caracteres.' };
  }

  if (isFirebaseAuthEnabled()) {
    return {
      ok: false,
      error:
        'En modo Firebase, pídele al colaborador que se registre en "Crear cuenta" y luego apruébalo aquí con un clic.',
    };
  }

  const users = readLocalUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'Ya existe un usuario con ese correo.' };
  }

  const salt = generateSalt();
  const passwordHash = await sha256Hex(`${salt}:${password}`);
  const now = formatLocalISODate();

  const stored: LocalStoredUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    email,
    role: params.role,
    active: true,
    createdAt: now,
    updatedAt: now,
    authProvider: 'local',
    salt,
    passwordHash,
  };

  writeLocalUsers([...users, stored]);
  return { ok: true, user: stripSecrets(stored) };
}

export async function adminUpdateUser(
  uid: string,
  updates: { role?: UserRole; active?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const now = formatLocalISODate();

  if (isFirebaseAuthEnabled()) {
    const firestore = await getFirestoreInstance();
    if (!firestore) return { ok: false, error: 'Firestore no disponible.' };
    try {
      const { doc, setDoc } = await import('firebase/firestore');
      await setDoc(doc(firestore, 'users', uid), { ...updates, updatedAt: now }, { merge: true });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Error al actualizar usuario en Firestore.',
      };
    }
  }

  const users = readLocalUsers();
  const target = users.find((u) => u.id === uid);
  if (!target) return { ok: false, error: 'Usuario no encontrado.' };
  if (isPrimaryAdminEmail(target.email) && (updates.active === false || updates.role !== 'admin')) {
    return {
      ok: false,
      error: 'No se puede desactivar ni quitar el rol de Administrador al titular principal.',
    };
  }

  const next = users.map((u) =>
    u.id === uid
      ? {
          ...u,
          role: updates.role ?? u.role,
          active: updates.active ?? u.active,
          updatedAt: now,
        }
      : u
  );
  writeLocalUsers(next);
  return { ok: true };
}

export async function adminDeleteUser(uid: string): Promise<{ ok: boolean; error?: string }> {
  if (isFirebaseAuthEnabled()) {
    const firestore = await getFirestoreInstance();
    if (!firestore) return { ok: false, error: 'Firestore no disponible.' };
    try {
      const { deleteDoc, doc } = await import('firebase/firestore');
      await deleteDoc(doc(firestore, 'users', uid));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Error al eliminar perfil en Firestore.',
      };
    }
  }

  const users = readLocalUsers();
  const target = users.find((u) => u.id === uid);
  if (!target) return { ok: false, error: 'Usuario no encontrado.' };
  if (isPrimaryAdminEmail(target.email)) {
    return { ok: false, error: 'No se puede eliminar la cuenta del Administrador principal.' };
  }
  writeLocalUsers(users.filter((u) => u.id !== uid));
  return { ok: true };
}
