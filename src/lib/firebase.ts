import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { STARTER_APARTMENTS } from '../data/bengaluruData';
import {
  ApartmentFormInput,
  ApartmentStatus,
  LivabilityWeights,
  MarketVerdict,
  MicroMarketNote,
  OcStatus,
  TrackedApartment,
  WaterSourceOption,
} from '../types/flatscout';
import {
  describeFirestoreError,
  maxPossessionYear,
  MIN_POSSESSION_YEAR,
} from './domain';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

/**
 * Logs and rethrows a Firestore failure as a readable error. The message
 * deliberately carries no email, provider data or other account details,
 * because it is shown in the UI and the console.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message = describeFirestoreError(error, operationType, path);
  console.error('Firestore error:', message);
  throw new Error(message);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function formatTimestamp(ts: unknown): string | undefined {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  return undefined;
}

const OC_STATUSES: OcStatus[] = ['unknown', 'received', 'not_found'];

/** Normalises OC fields for writing; mirrors the invariants in firestore.rules. */
function ocPayload(input: {
  ocStatus: OcStatus;
  ocEvidenceUrl: string;
  ocCheckedOn: string;
}) {
  return {
    ocStatus: OC_STATUSES.includes(input.ocStatus) ? input.ocStatus : 'unknown',
    ocEvidenceUrl: clampString(input.ocEvidenceUrl, 500),
    ocCheckedOn: clampString(input.ocCheckedOn, 10),
  };
}

/** Reads OC fields, mapping legacy boolean docs to 'unknown' (never 'received'). */
function readOcFields(data: Record<string, unknown>) {
  const legacyOcField = 'ocReceived' in data && !('ocStatus' in data);
  const status = String(data.ocStatus ?? 'unknown') as OcStatus;
  return {
    ocStatus: OC_STATUSES.includes(status) ? status : 'unknown',
    ocEvidenceUrl: String(data.ocEvidenceUrl ?? ''),
    ocCheckedOn: String(data.ocCheckedOn ?? ''),
    legacyOcField,
  };
}

/**
 * Ensures the parent Master Gate document `/users/{uid}` exists before any subcollection writes.
 */
export async function ensureUserWorkspace(user: User): Promise<boolean> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampString(user.displayName || 'FlatScout User', 100) || 'FlatScout User';
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    }
    return false;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeApartments(
  uid: string,
  onData: (apartments: TrackedApartment[]) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/apartments`;
  const q = query(
    collection(db, 'users', uid, 'apartments'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: TrackedApartment[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            name: String(data.name || ''),
            builder: String(data.builder || ''),
            microMarketId: String(data.microMarketId || 'indiranagar'),
            lat: Number(data.lat),
            lng: Number(data.lng),
            priceCr: Number(data.priceCr),
            sqft: Number(data.sqft),
            bhk: data.bhk,
            possessionYear: Number(data.possessionYear),
            reraId: String(data.reraId || ''),
            ...readOcFields(data),
            waterSource: data.waterSource as WaterSourceOption,
            status: data.status,
            notes: String(data.notes || ''),
            createdAt: formatTimestamp(data.createdAt),
            updatedAt: formatTimestamp(data.updatedAt),
          };
        })
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createApartmentDoc(
  uid: string,
  input: ApartmentFormInput
): Promise<string> {
  const id = `apt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/apartments/${id}`;
  const ref = doc(db, 'users', uid, 'apartments', id);

  const payload = {
    ownerId: uid,
    name: clampString(input.name, 120),
    builder: clampString(input.builder, 80),
    microMarketId: clampString(input.microMarketId, 64),
    lat: Number(clampNumber(input.lat, 12.7, 13.25).toFixed(5)),
    lng: Number(clampNumber(input.lng, 77.35, 77.85).toFixed(5)),
    priceCr: Number(clampNumber(input.priceCr, 0.2, 50).toFixed(2)),
    sqft: Math.round(clampNumber(input.sqft, 300, 15000)),
    bhk: input.bhk,
    possessionYear: Math.round(
      clampNumber(input.possessionYear, MIN_POSSESSION_YEAR, maxPossessionYear())
    ),
    reraId: clampString(input.reraId, 64),
    ...ocPayload(input),
    waterSource: input.waterSource,
    status: input.status,
    notes: clampString(input.notes, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateApartmentDoc(
  uid: string,
  apartmentId: string,
  input: ApartmentFormInput
): Promise<void> {
  const path = `users/${uid}/apartments/${apartmentId}`;
  const ref = doc(db, 'users', uid, 'apartments', apartmentId);

  const payload = {
    name: clampString(input.name, 120),
    builder: clampString(input.builder, 80),
    microMarketId: clampString(input.microMarketId, 64),
    lat: Number(clampNumber(input.lat, 12.7, 13.25).toFixed(5)),
    lng: Number(clampNumber(input.lng, 77.35, 77.85).toFixed(5)),
    priceCr: Number(clampNumber(input.priceCr, 0.2, 50).toFixed(2)),
    sqft: Math.round(clampNumber(input.sqft, 300, 15000)),
    bhk: input.bhk,
    possessionYear: Math.round(
      clampNumber(input.possessionYear, MIN_POSSESSION_YEAR, maxPossessionYear())
    ),
    reraId: clampString(input.reraId, 64),
    ...ocPayload(input),
    waterSource: input.waterSource,
    status: input.status,
    notes: clampString(input.notes, 1000),
    // Drop the legacy boolean field if this doc still has it (no-op otherwise).
    ocReceived: deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateApartmentStatusAndNotes(
  uid: string,
  apartmentId: string,
  status: ApartmentStatus,
  notes: string,
  legacyOcField = false
): Promise<void> {
  const path = `users/${uid}/apartments/${apartmentId}`;
  const ref = doc(db, 'users', uid, 'apartments', apartmentId);
  // Docs written before the OC change still carry a boolean `ocReceived`, which
  // the rules no longer accept. Migrate them to 'unknown' on their next write:
  // the old value defaulted to true and was never backed by evidence.
  const migration = legacyOcField
    ? {
        ocStatus: 'unknown' as OcStatus,
        ocEvidenceUrl: '',
        ocCheckedOn: '',
        ocReceived: deleteField(),
      }
    : {};
  try {
    await updateDoc(ref, {
      status,
      notes: clampString(notes, 1000),
      ...migration,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteApartmentDoc(
  uid: string,
  apartmentId: string
): Promise<void> {
  const path = `users/${uid}/apartments/${apartmentId}`;
  const ref = doc(db, 'users', uid, 'apartments', apartmentId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterApartmentsToCloud(uid: string): Promise<void> {
  const path = `users/${uid}/apartments`;
  try {
    const batch = writeBatch(db);
    for (const apt of STARTER_APARTMENTS) {
      const ref = doc(db, 'users', uid, 'apartments', apt.id);
      batch.set(ref, {
        ownerId: uid,
        name: clampString(apt.name, 120),
        builder: clampString(apt.builder, 80),
        microMarketId: apt.microMarketId,
        lat: apt.lat,
        lng: apt.lng,
        priceCr: apt.priceCr,
        sqft: apt.sqft,
        bhk: apt.bhk,
        possessionYear: apt.possessionYear,
        reraId: clampString(apt.reraId, 64),
        ...ocPayload(apt),
        waterSource: apt.waterSource,
        status: apt.status,
        notes: clampString(apt.notes, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeLivabilityWeights(
  uid: string,
  onData: (weights: LivabilityWeights | null) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/preferences/livability`;
  const ref = doc(db, 'users', uid, 'preferences', 'livability');

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        waterCivic: Number(d.waterCivic),
        commute: Number(d.commute),
        socialInfra: Number(d.socialInfra),
        greenAqi: Number(d.greenAqi),
        safety: Number(d.safety),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveLivabilityWeightsDoc(
  uid: string,
  weights: LivabilityWeights
): Promise<void> {
  const path = `users/${uid}/preferences/livability`;
  const ref = doc(db, 'users', uid, 'preferences', 'livability');

  // Guarantee sum strictly equals 100 to match security rules invariant
  const waterCivic = Math.round(clampNumber(weights.waterCivic, 0, 100));
  const commute = Math.round(clampNumber(weights.commute, 0, 100));
  const socialInfra = Math.round(clampNumber(weights.socialInfra, 0, 100));
  const greenAqi = Math.round(clampNumber(weights.greenAqi, 0, 100));
  const safety = Math.max(0, 100 - (waterCivic + commute + socialInfra + greenAqi));

  try {
    await setDoc(ref, {
      ownerId: uid,
      waterCivic,
      commute,
      socialInfra,
      greenAqi,
      safety,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMarketNotes(
  uid: string,
  onData: (notesByMarket: Record<string, MicroMarketNote>) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}/microMarketNotes`;
  const q = query(
    collection(db, 'users', uid, 'microMarketNotes'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, MicroMarketNote> = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        map[d.id] = {
          marketId: d.id,
          ownerId: String(data.ownerId || uid),
          verdict: data.verdict as MarketVerdict,
          note: String(data.note || ''),
          updatedAt: formatTimestamp(data.updatedAt),
        };
      });
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMarketNoteDoc(
  uid: string,
  marketId: string,
  verdict: MarketVerdict,
  note: string
): Promise<void> {
  const path = `users/${uid}/microMarketNotes/${marketId}`;
  const ref = doc(db, 'users', uid, 'microMarketNotes', marketId);
  try {
    await setDoc(ref, {
      ownerId: uid,
      marketId,
      verdict,
      note: clampString(note, 1200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
