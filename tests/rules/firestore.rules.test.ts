/**
 * Firestore security rules tests. Run against the emulator:
 *
 *   npm run test:rules
 *
 * Requires a Java runtime (the Firestore emulator is a JVM process).
 *
 * Every denial case starts from a fully valid document and changes exactly one
 * thing, so a test can only pass because the rule under test rejects it, not
 * because some unrelated required field is missing. Each group also has
 * positive controls proving the valid baseline is accepted.
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestContext,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteField,
  doc,
  Firestore,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const ALICE = 'alice';
const BOB = 'bob';
const APT = 'apt_1';
const thisYear = new Date().getFullYear();

let env: RulesTestEnvironment;

function fs(ctx: RulesTestContext): Firestore {
  return ctx.firestore() as unknown as Firestore;
}

function asUser(uid: string, emailVerified = true): Firestore {
  return fs(env.authenticatedContext(uid, { email_verified: emailVerified }));
}

/** A valid apartment as the client would create it. */
function validApartment(overrides: Record<string, unknown> = {}) {
  return {
    ownerId: ALICE,
    name: 'Test Tower',
    builder: 'Test Builder',
    microMarketId: 'whitefield',
    lat: 12.98,
    lng: 77.73,
    priceCr: 2.1,
    sqft: 1600,
    bhk: '3 BHK',
    possessionYear: 2020,
    reraId: '',
    ocStatus: 'unknown',
    ocEvidenceUrl: '',
    ocCheckedOn: '',
    waterSource: 'Unknown',
    status: 'Watching',
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

/** Seeds docs directly, bypassing rules. */
async function seed(path: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(fs(ctx), path), data);
  });
}

async function seedWorkspace(uid = ALICE) {
  await seed(`users/${uid}`, {
    uid,
    displayName: 'Test User',
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
}

async function seedApartment(overrides: Record<string, unknown> = {}) {
  await seed(`users/${ALICE}/apartments/${APT}`, {
    ...validApartment(),
    createdAt: Timestamp.fromDate(new Date('2026-01-01')),
    updatedAt: Timestamp.fromDate(new Date('2026-01-01')),
    ...overrides,
  });
}

/** A doc written before the OC change: boolean ocReceived, no ocStatus fields. */
async function seedLegacyApartment() {
  const { ocStatus, ocEvidenceUrl, ocCheckedOn, ...rest } = validApartment();
  void ocStatus;
  void ocEvidenceUrl;
  void ocCheckedOn;
  await seed(`users/${ALICE}/apartments/${APT}`, {
    ...rest,
    ocReceived: true,
    createdAt: Timestamp.fromDate(new Date('2026-01-01')),
    updatedAt: Timestamp.fromDate(new Date('2026-01-01')),
  });
}

const aptRef = (db: Firestore, id = APT) => doc(db, 'users', ALICE, 'apartments', id);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-flatscout',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe('apartments: positive controls', () => {
  it('owner with a workspace can create a valid apartment', async () => {
    await seedWorkspace();
    await assertSucceeds(setDoc(aptRef(asUser(ALICE)), validApartment()));
  });

  it('accepts OC received with an https evidence link and a date', async () => {
    await seedWorkspace();
    await assertSucceeds(
      setDoc(
        aptRef(asUser(ALICE)),
        validApartment({
          ocStatus: 'received',
          ocEvidenceUrl: 'https://rera.karnataka.gov.in/project/123',
          ocCheckedOn: '2026-11-29',
        })
      )
    );
  });

  it('accepts possession year up to next year', async () => {
    await seedWorkspace();
    await assertSucceeds(
      setDoc(aptRef(asUser(ALICE)), validApartment({ possessionYear: thisYear + 1 }))
    );
  });

  it('owner can get and list their apartments', async () => {
    await seedWorkspace();
    await seedApartment();
    const db = asUser(ALICE);
    await assertSucceeds(getDoc(aptRef(db)));
    await assertSucceeds(getDocs(collection(db, 'users', ALICE, 'apartments')));
  });

  it('owner can quick-update status and notes', async () => {
    await seedWorkspace();
    await seedApartment();
    await assertSucceeds(
      updateDoc(aptRef(asUser(ALICE)), {
        status: 'Shortlisted',
        notes: 'Visited on Saturday',
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('migrates a legacy boolean-OC doc to ocStatus on write', async () => {
    await seedWorkspace();
    await seedLegacyApartment();
    await assertSucceeds(
      updateDoc(aptRef(asUser(ALICE)), {
        status: 'Shortlisted',
        notes: '',
        ocStatus: 'unknown',
        ocEvidenceUrl: '',
        ocCheckedOn: '',
        ocReceived: deleteField(),
        updatedAt: serverTimestamp(),
      })
    );
  });
});

describe('apartments: denials (valid baseline + one change)', () => {
  beforeEach(async () => {
    await seedWorkspace();
  });

  it('1. unverified email cannot create', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE, false)), validApartment()));
  });

  it('2a. another user cannot get', async () => {
    await seedApartment();
    await assertFails(getDoc(aptRef(asUser(BOB))));
  });

  it('2b. another user cannot list', async () => {
    await seedApartment();
    await assertFails(getDocs(collection(asUser(BOB), 'users', ALICE, 'apartments')));
  });

  it('3. ownerId cannot be spoofed', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE)), validApartment({ ownerId: BOB })));
  });

  it('4. no extra fields on create', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE)), validApartment({ isVerified: true })));
  });

  it('5. no extra fields on update', async () => {
    await seedApartment();
    await assertFails(
      updateDoc(aptRef(asUser(ALICE)), { role: 'admin', updatedAt: serverTimestamp() })
    );
  });

  it('6. createdAt is immutable', async () => {
    await seedApartment();
    await assertFails(
      updateDoc(aptRef(asUser(ALICE)), {
        createdAt: Timestamp.fromDate(new Date('2020-01-01')),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('7. client-forged createdAt is rejected', async () => {
    await assertFails(
      setDoc(
        aptRef(asUser(ALICE)),
        validApartment({ createdAt: Timestamp.fromDate(new Date('1999-01-01')) })
      )
    );
  });

  it('8. cannot write without the parent workspace doc', async () => {
    const db = asUser('carol');
    await assertFails(
      setDoc(doc(db, 'users', 'carol', 'apartments', APT), validApartment({ ownerId: 'carol' }))
    );
  });

  it('9. path id must be valid', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE), `${'a'.repeat(160)}!@#`), validApartment()));
  });

  it('10. notes are capped at 1000 characters', async () => {
    await seedApartment();
    await assertFails(
      updateDoc(aptRef(asUser(ALICE)), { notes: 'x'.repeat(1001), updatedAt: serverTimestamp() })
    );
  });

  it('11. archived apartments cannot be updated', async () => {
    await seedApartment({ status: 'Archived' });
    await assertFails(
      updateDoc(aptRef(asUser(ALICE)), { status: 'Shortlisted', updatedAt: serverTimestamp() })
    );
  });

  it('OC received without an evidence link is rejected', async () => {
    await assertFails(
      setDoc(
        aptRef(asUser(ALICE)),
        validApartment({ ocStatus: 'received', ocCheckedOn: '2026-11-29' })
      )
    );
  });

  it('OC received without a checked-on date is rejected', async () => {
    await assertFails(
      setDoc(
        aptRef(asUser(ALICE)),
        validApartment({ ocStatus: 'received', ocEvidenceUrl: 'https://example.com/oc.pdf' })
      )
    );
  });

  it('OC evidence must be https', async () => {
    await assertFails(
      setDoc(
        aptRef(asUser(ALICE)),
        validApartment({
          ocStatus: 'received',
          ocEvidenceUrl: 'http://example.com/oc.pdf',
          ocCheckedOn: '2026-11-29',
        })
      )
    );
  });

  it('OC not_found without a date is rejected', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE)), validApartment({ ocStatus: 'not_found' })));
  });

  it('legacy boolean ocReceived is rejected on create', async () => {
    await assertFails(setDoc(aptRef(asUser(ALICE)), validApartment({ ocReceived: true })));
  });

  it('legacy doc cannot be quick-updated without migrating it', async () => {
    await seedLegacyApartment();
    await assertFails(
      updateDoc(aptRef(asUser(ALICE)), { status: 'Shortlisted', updatedAt: serverTimestamp() })
    );
  });

  it('possession year more than one year ahead is rejected', async () => {
    await assertFails(
      setDoc(aptRef(asUser(ALICE)), validApartment({ possessionYear: thisYear + 2 }))
    );
  });
});

describe('livability weights', () => {
  const ref = (db: Firestore) => doc(db, 'users', ALICE, 'preferences', 'livability');
  const weights = (overrides: Record<string, unknown> = {}) => ({
    ownerId: ALICE,
    waterCivic: 25,
    commute: 25,
    socialInfra: 20,
    greenAqi: 15,
    safety: 15,
    updatedAt: serverTimestamp(),
    ...overrides,
  });

  beforeEach(async () => {
    await seedWorkspace();
  });

  it('accepts weights summing to 100', async () => {
    await assertSucceeds(setDoc(ref(asUser(ALICE)), weights()));
  });

  it('12. rejects weights that do not sum to 100', async () => {
    await assertFails(setDoc(ref(asUser(ALICE)), weights({ waterCivic: 65 })));
  });
});
