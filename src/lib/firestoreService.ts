import { type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  CODE_PATTERN,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_ERROR_CODE_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_NOTES_LENGTH,
  PHONE_PATTERN,
  truncate,
} from './validation';

export interface TestPhoneEntry {
  id: string;
  ownerId: string;
  label: string;
  phoneNumber: string;
  verificationCode: string;
  notes?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface VerificationLog {
  id: string;
  ownerId: string;
  phoneNumber: string;
  method: 'firebase_phone_auth' | 'firebase_test_number';
  outcome: 'code_sent' | 'verified' | 'failed';
  errorCode?: string;
  createdAt: Timestamp | null;
}

function getAuthProvider(user: User): 'phone' | 'google' {
  const hasPhoneProvider = user.providerData.some((p) => p.providerId === 'phone');
  if (hasPhoneProvider && !user.emailVerified) {
    return 'phone';
  }
  return 'google';
}

function getSafeDisplayName(user: User): string {
  const raw = user.displayName || user.phoneNumber || user.email || 'Account';
  const cleaned = truncate(raw, MAX_DISPLAY_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'Account';
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: getSafeDisplayName(user),
        authProvider: getAuthProvider(user),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listTestNumbers(uid: string): Promise<TestPhoneEntry[]> {
  const path = `users/${uid}/testNumbers`;
  try {
    const q = query(
      collection(db, 'users', uid, 'testNumbers'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? ''),
        label: String(data.label ?? ''),
        phoneNumber: String(data.phoneNumber ?? ''),
        verificationCode: String(data.verificationCode ?? ''),
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTestNumber(
  uid: string,
  input: { label: string; phoneNumber: string; verificationCode: string; notes?: string }
): Promise<TestPhoneEntry> {
  const label = truncate(input.label, MAX_LABEL_LENGTH);
  const phoneNumber = input.phoneNumber.trim();
  const verificationCode = input.verificationCode.trim();
  const notes = input.notes ? truncate(input.notes, MAX_NOTES_LENGTH) : '';

  if (!label) throw new Error('Enter a label for this test number.');
  if (!PHONE_PATTERN.test(phoneNumber)) {
    throw new Error('Phone number must be valid E.164 format (e.g. +16505553434).');
  }
  if (!CODE_PATTERN.test(verificationCode)) {
    throw new Error('Verification code must be exactly 6 digits.');
  }

  const path = `users/${uid}/testNumbers`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    label,
    phoneNumber,
    verificationCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (notes.length > 0) {
    payload.notes = notes;
  }

  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'testNumbers'), payload);
    return {
      id: docRef.id,
      ownerId: uid,
      label,
      phoneNumber,
      verificationCode,
      notes: notes.length > 0 ? notes : undefined,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTestNumber(
  uid: string,
  entryId: string,
  input: { label: string; phoneNumber: string; verificationCode: string; notes?: string }
): Promise<void> {
  const label = truncate(input.label, MAX_LABEL_LENGTH);
  const phoneNumber = input.phoneNumber.trim();
  const verificationCode = input.verificationCode.trim();
  const notes = input.notes ? truncate(input.notes, MAX_NOTES_LENGTH) : '';

  if (!label) throw new Error('Enter a label for this test number.');
  if (!PHONE_PATTERN.test(phoneNumber)) {
    throw new Error('Phone number must be valid E.164 format (e.g. +16505553434).');
  }
  if (!CODE_PATTERN.test(verificationCode)) {
    throw new Error('Verification code must be exactly 6 digits.');
  }

  const path = `users/${uid}/testNumbers/${entryId}`;
  const ref = doc(db, 'users', uid, 'testNumbers', entryId);
  try {
    await updateDoc(ref, {
      label,
      phoneNumber,
      verificationCode,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTestNumber(uid: string, entryId: string): Promise<void> {
  const path = `users/${uid}/testNumbers/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'testNumbers', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listVerificationLogs(uid: string): Promise<VerificationLog[]> {
  const path = `users/${uid}/verificationLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'verificationLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const method =
        data.method === 'firebase_test_number' ? 'firebase_test_number' : 'firebase_phone_auth';
      const outcome =
        data.outcome === 'verified'
          ? 'verified'
          : data.outcome === 'code_sent'
            ? 'code_sent'
            : 'failed';
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? ''),
        phoneNumber: String(data.phoneNumber ?? ''),
        method,
        outcome,
        errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createVerificationLog(
  uid: string,
  input: {
    phoneNumber: string;
    method: 'firebase_phone_auth' | 'firebase_test_number';
    outcome: 'code_sent' | 'verified' | 'failed';
    errorCode?: string;
  }
): Promise<void> {
  if (!PHONE_PATTERN.test(input.phoneNumber)) return;

  const path = `users/${uid}/verificationLogs`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    phoneNumber: input.phoneNumber,
    method: input.method,
    outcome: input.outcome,
    createdAt: serverTimestamp(),
  };
  if (input.errorCode && input.errorCode.trim().length > 0) {
    payload.errorCode = truncate(input.errorCode, MAX_ERROR_CODE_LENGTH);
  }

  try {
    await addDoc(collection(db, 'users', uid, 'verificationLogs'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteVerificationLog(uid: string, logId: string): Promise<void> {
  const path = `users/${uid}/verificationLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'verificationLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
