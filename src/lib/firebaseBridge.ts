import type { FirebaseApp } from 'firebase/app';
import type { Firestore } from 'firebase/firestore';
import { buildSeedDatabase } from '../data/seedDataset';
import { formatLocalISODate } from './legalEngine';
import type { FleiserDatabase } from '../types/legal';

const STORAGE_KEY = 'fleiser_legal_suite_db_v1';
const FIREBASE_CFG_KEY = 'fleiser_firebase_runtime_cfg_v1';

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

export async function getFirestoreInstance(): Promise<Firestore | null> {
  if (cachedDb) return cachedDb;
  const cfg = getEnvOrSavedFirebaseConfig();
  if (!cfg) return null;
  try {
    const [{ initializeApp }, { getFirestore }] = await Promise.all([
      import('firebase/app'),
      import('firebase/firestore'),
    ]);
    cachedApp = initializeApp(cfg, 'fleiser-legal-suite');
    cachedDb = getFirestore(cachedApp);
    return cachedDb;
  } catch {
    return null;
  }
}

export function loadLocalDatabase(): FleiserDatabase {
  if (typeof window === 'undefined') {
    return buildSeedDatabase(formatLocalISODate());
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
    // Fallback to benchmark seed
  }
  const initial = buildSeedDatabase(formatLocalISODate());
  saveLocalDatabase(initial);
  return initial;
}

export function saveLocalDatabase(db: FleiserDatabase): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota limits
  }
}

export function resetToBenchmarkDatabase(): FleiserDatabase {
  const fresh = buildSeedDatabase(formatLocalISODate());
  saveLocalDatabase(fresh);
  return fresh;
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
    if (clientsSnap.empty && casesSnap.empty) return null;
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
