import type { FirebaseApp } from 'firebase/app';
import type { Firestore } from 'firebase/firestore';
import type { FleiserDatabase } from '../types/legal';

const STORAGE_KEY = 'e2fs_legal_suite_real_db_v3';
const FIREBASE_CFG_KEY = 'e2fs_firebase_runtime_cfg_v3';

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;

export function createEmptyDatabase(): FleiserDatabase {
  return {
    clients: [],
    cases: [],
    hearings: [],
    documents: [],
    tasks: [],
  };
}

export function getEnvOrSavedFirebaseConfig(): FirebaseRuntimeConfig | null {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;

  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: envAuthDomain || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string) || '',
      messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string) || '',
      appId: (import.meta.env.VITE_FIREBASE_APP_ID as string) || '',
    };
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(FIREBASE_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as FirebaseRuntimeConfig;
        if (parsed.apiKey && parsed.projectId) return parsed;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function saveFirebaseRuntimeConfig(cfg: FirebaseRuntimeConfig | null): void {
  if (typeof window === 'undefined') return;
  cachedApp = null;
  cachedDb = null;
  if (!cfg) {
    window.localStorage.removeItem(FIREBASE_CFG_KEY);
    return;
  }
  window.localStorage.setItem(FIREBASE_CFG_KEY, JSON.stringify(cfg));
}

export async function getFirebaseAppInstance(): Promise<FirebaseApp | null> {
  if (cachedApp) return cachedApp;
  const cfg = getEnvOrSavedFirebaseConfig();
  if (!cfg) return null;
  try {
    const { getApps, initializeApp } = await import('firebase/app');
    const existing = getApps().find((a) => a.name === 'e2fs-legal-suite');
    cachedApp = existing || initializeApp(cfg, 'e2fs-legal-suite');
    return cachedApp;
  } catch {
    return null;
  }
}

export async function getFirestoreInstance(): Promise<Firestore | null> {
  if (cachedDb) return cachedDb;
  const app = await getFirebaseAppInstance();
  if (!app) return null;
  try {
    const { getFirestore } = await import('firebase/firestore');
    cachedDb = getFirestore(app);
    return cachedDb;
  } catch {
    return null;
  }
}

/**
 * Carga los registros reales del despacho almacenados localmente.
 * Siempre inicia 100% vacío (cero clientes, expedientes o citas falsas).
 */
export function loadLocalDatabase(): FleiserDatabase {
  if (typeof window === 'undefined') {
    return createEmptyDatabase();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FleiserDatabase;
      if (
        Array.isArray(parsed.clients) &&
        Array.isArray(parsed.cases) &&
        Array.isArray(parsed.hearings) &&
        Array.isArray(parsed.documents) &&
        Array.isArray(parsed.tasks)
      ) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean empty database
  }
  return createEmptyDatabase();
}

export function saveLocalDatabase(db: FleiserDatabase): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota limits
  }
}

export function clearLocalDatabase(): FleiserDatabase {
  const empty = createEmptyDatabase();
  saveLocalDatabase(empty);
  return empty;
}

export async function syncEntityToFirestore<T extends { id: string }>(
  collectionName: 'clients' | 'cases' | 'hearings' | 'documents' | 'tasks',
  record: T
): Promise<boolean> {
  const firestore = await getFirestoreInstance();
  if (!firestore) return false;
  try {
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(doc(firestore, collectionName, record.id), record, { merge: true });
    return true;
  } catch {
    return false;
  }
}

export async function deleteEntityFromFirestore(
  collectionName: 'clients' | 'cases' | 'hearings' | 'documents' | 'tasks',
  id: string
): Promise<boolean> {
  const firestore = await getFirestoreInstance();
  if (!firestore) return false;
  try {
    const { deleteDoc, doc } = await import('firebase/firestore');
    await deleteDoc(doc(firestore, collectionName, id));
    return true;
  } catch {
    return false;
  }
}

export async function pullDatabaseFromFirestore(): Promise<FleiserDatabase | null> {
  const firestore = await getFirestoreInstance();
  if (!firestore) return null;
  try {
    const { collection, getDocs } = await import('firebase/firestore');
    const [clientsSnap, casesSnap, hearingsSnap, docsSnap, tasksSnap] = await Promise.all([
      getDocs(collection(firestore, 'clients')),
      getDocs(collection(firestore, 'cases')),
      getDocs(collection(firestore, 'hearings')),
      getDocs(collection(firestore, 'documents')),
      getDocs(collection(firestore, 'tasks')),
    ]);
    return {
      clients: clientsSnap.docs.map((d) => d.data() as FleiserDatabase['clients'][number]),
      cases: casesSnap.docs.map((d) => d.data() as FleiserDatabase['cases'][number]),
      hearings: hearingsSnap.docs.map((d) => d.data() as FleiserDatabase['hearings'][number]),
      documents: docsSnap.docs.map((d) => d.data() as FleiserDatabase['documents'][number]),
      tasks: tasksSnap.docs.map((d) => d.data() as FleiserDatabase['tasks'][number]),
    };
  } catch {
    return null;
  }
}
