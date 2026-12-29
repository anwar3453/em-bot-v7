import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  deleteDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_BOT_SETTINGS,
  type BotSettings,
  type TradeRecord,
} from '../types/trading';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code).toLowerCase() : '';
  const message =
    'message' in error ? String((error as { message?: unknown }).message).toLowerCase() : '';
  return (
    code === 'unavailable' ||
    message.includes('client is offline') ||
    message.includes('could not reach cloud firestore backend') ||
    message.includes('network request failed') ||
    message.includes('failed to fetch')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionCheckPromise: Promise<boolean> | null = null;

export function testFirestoreConnection(): Promise<boolean> {
  if (connectionCheckPromise) return connectionCheckPromise;
  connectionCheckPromise = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return true;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code).toLowerCase()
          : '';
      // Default-deny rules reject test/connection with permission-denied, which proves Firestore is online.
      if (code === 'permission-denied') {
        return true;
      }
      if (isOfflineOrUnavailableError(error)) {
        console.warn('Firestore backend temporarily unreachable; continuing with local cache.');
        return false;
      }
      return true;
    }
  })();
  return connectionCheckPromise;
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'EM Trader').slice(0, 80);
  const email = (user.email || 'trader@embot.app').slice(0, 160);
  try {
    if (!exists) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        emailVerified: Boolean(user.emailVerified),
        role: 'trader',
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          displayName,
          emailVerified: Boolean(user.emailVerified),
          ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function loadUserBotSettings(uid: string): Promise<BotSettings | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const settingsPath = `users/${uid}/botSettings/config`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'botSettings', 'config'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ...DEFAULT_BOT_SETTINGS,
      ...data,
      strategies: {
        ...DEFAULT_BOT_SETTINGS.strategies,
        ...(data.strategies ?? {}),
      },
      spreadFilterEnabled:
        typeof data.spreadFilterEnabled === 'boolean'
          ? data.spreadFilterEnabled
          : DEFAULT_BOT_SETTINGS.spreadFilterEnabled,
      maxSpreadPips: Math.min(50, Math.max(0.3, Number(data.maxSpreadPips ?? DEFAULT_BOT_SETTINGS.maxSpreadPips))),
      minSignalStrength: Math.min(95, Math.max(60, Number(data.minSignalStrength ?? DEFAULT_BOT_SETTINGS.minSignalStrength))),
      maxOpenTrades: Math.min(10, Math.max(1, Number(data.maxOpenTrades ?? DEFAULT_BOT_SETTINGS.maxOpenTrades))),
      maxPositionsPerPair: Math.min(3, Math.max(1, Math.round(Number(data.maxPositionsPerPair ?? DEFAULT_BOT_SETTINGS.maxPositionsPerPair)))),
    } as BotSettings;
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return null;
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }
}

export async function saveUserBotSettings(uid: string, settings: BotSettings): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const settingsPath = `users/${uid}/botSettings/config`;
  try {
    const sanitizedPairs = settings.selectedPairs.slice(0, 10);
    await setDoc(doc(db, 'users', uid, 'botSettings', 'config'), {
      ownerId: uid,
      autoLotSizing: Boolean(settings.autoLotSizing),
      fixedLotSize: Math.max(0.01, Math.min(5.0, Number(settings.fixedLotSize))),
      riskPercent: Math.max(0.1, Math.min(10.0, Number(settings.riskPercent))),
      autoTpPips: Math.max(5, Math.min(1000, Number(settings.autoTpPips))),
      autoSlPips: Math.max(5, Math.min(500, Number(settings.autoSlPips))),
      autoBreakeven: Boolean(settings.autoBreakeven),
      breakevenTriggerPips: Math.max(2, Math.min(200, Number(settings.breakevenTriggerPips))),
      trailingStopEnabled: Boolean(settings.trailingStopEnabled),
      trailingStopPips: Math.max(2, Math.min(200, Number(settings.trailingStopPips))),
      maxOpenTrades: Math.max(1, Math.min(10, Math.round(settings.maxOpenTrades))),
      maxPositionsPerPair: Math.max(1, Math.min(3, Math.round(settings.maxPositionsPerPair ?? 3))),
      scanIntervalSeconds: Math.max(10, Math.min(300, Math.round(settings.scanIntervalSeconds))),
      autoProfitClosing: Boolean(settings.autoProfitClosing),
      autoProfitTargetUsd: Math.max(10, Math.min(100000, Number(settings.autoProfitTargetUsd))),
      maxDailyDrawdownPercent: Math.max(0.5, Math.min(25.0, Number(settings.maxDailyDrawdownPercent))),
      spreadFilterEnabled: Boolean(settings.spreadFilterEnabled),
      maxSpreadPips: Math.max(0.3, Math.min(50.0, Number(settings.maxSpreadPips))),
      minSignalStrength: Math.max(60, Math.min(95, Math.round(settings.minSignalStrength))),
      selectedPairs: sanitizedPairs.length > 0 ? sanitizedPairs : ['XAUUSD'],
      strategies: {
        emaCrossover: Boolean(settings.strategies.emaCrossover),
        ema50TrendFilter: Boolean(settings.strategies.ema50TrendFilter),
        rsiConfirmation: Boolean(settings.strategies.rsiConfirmation),
        atrVolatilityFilter: Boolean(settings.strategies.atrVolatilityFilter),
        m1StructureConfirmation: Boolean(settings.strategies.m1StructureConfirmation),
        duplicateEntryGuard: Boolean(settings.strategies.duplicateEntryGuard),
      },
      language: settings.language === 'OM' ? 'OM' : 'EN',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }
}

export async function saveTradeRecordToCloud(uid: string, trade: TradeRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const safeId = trade.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `users/${uid}/tradeHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'tradeHistory', safeId), {
      ownerId: uid,
      ticket: trade.ticket.slice(0, 40),
      symbol: trade.symbol,
      direction: trade.direction,
      lots: Math.max(0.01, Math.min(100, trade.lots)),
      entryPrice: Math.max(0, trade.entryPrice),
      exitPrice: Math.max(0, trade.exitPrice),
      sl: Math.max(0, trade.sl),
      tp: Math.max(0, trade.tp),
      pnl: trade.pnl,
      pips: trade.pips,
      openedAt: trade.openedAt.slice(0, 40),
      closedAt: trade.closedAt.slice(0, 40),
      strategy: trade.strategy.slice(0, 60),
      source: trade.source,
      closeReason: trade.closeReason,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadCloudTradeHistory(uid: string): Promise<TradeRecord[]> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
  const colPath = `users/${uid}/tradeHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tradeHistory'),
      where('ownerId', '==', uid),
      orderBy('closedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TradeRecord, 'id'>) }));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function deleteCloudTradeRecord(uid: string, tradeId: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const path = `users/${uid}/tradeHistory/${tradeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tradeHistory', tradeId));
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
};
