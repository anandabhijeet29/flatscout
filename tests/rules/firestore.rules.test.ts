/**
 * FlatScout Phase 0 Security Rules Test Matrix
 * Documents the 12 adversarial "Dirty Dozen" assertions expected to return PERMISSION_DENIED
 * against firestore.rules when run with @firebase/rules-unit-testing and the Firestore Emulator.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'get' | 'list';
  path: string;
  actor: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoofing on Create',
    operation: 'create',
    path: '/users/uid1/apartments/apt_01',
    actor: { uid: 'uid1', emailVerified: false },
    payload: { ownerId: 'uid1', name: 'Test Tower' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant List Attempt',
    operation: 'list',
    path: '/users/uid1/apartments',
    actor: { uid: 'uid2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing in ownerId',
    operation: 'create',
    path: '/users/uid1/apartments/apt_02',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { ownerId: 'uid2', name: 'Spoofed Flat' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Create',
    operation: 'create',
    path: '/users/uid1/apartments/apt_03',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { ownerId: 'uid1', name: 'Shadow Flat', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Update',
    operation: 'update',
    path: '/users/uid1/apartments/apt_existing',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable createdAt Tampering on Update',
    operation: 'update',
    path: '/users/uid1/apartments/apt_existing',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Forged Client Timestamp on Create',
    operation: 'create',
    path: '/users/uid1/apartments/apt_04',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { ownerId: 'uid1', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned Subcollection Write Without Parent User Doc',
    operation: 'create',
    path: '/users/uid_no_parent/apartments/apt_05',
    actor: { uid: 'uid_no_parent', emailVerified: true },
    payload: { ownerId: 'uid_no_parent', name: 'Orphan Apt' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Path ID Poisoning',
    operation: 'create',
    path: `/users/uid1/apartments/${'a'.repeat(160)}!@#`,
    actor: { uid: 'uid1', emailVerified: true },
    payload: { ownerId: 'uid1', name: 'Poison Path' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning via Oversized Notes (> 1000 chars)',
    operation: 'update',
    path: '/users/uid1/apartments/apt_existing',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { notes: 'x'.repeat(2500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal State Mutation on Archived Apartment',
    operation: 'update',
    path: '/users/uid1/apartments/apt_archived',
    actor: { uid: 'uid1', emailVerified: true },
    payload: { status: 'Shortlisted', priceCr: 1.9 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Livability Weights Sum Violation (!= 100)',
    operation: 'create',
    path: '/users/uid1/preferences/livability',
    actor: { uid: 'uid1', emailVerified: true },
    payload: {
      ownerId: 'uid1',
      waterCivic: 40,
      commute: 40,
      socialInfra: 20,
      greenAqi: 20,
      safety: 20,
    },
    expected: 'PERMISSION_DENIED',
  },
];
