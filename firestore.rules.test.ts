/**
 * EM BOT – Firestore Security Rules Verification Spec
 * Maps the 12 adversarial payloads from security_spec.md.
 * Run against Firebase Emulator with @firebase/rules-unit-testing if installed locally.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read of /users/alice', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'User bob reading /users/alice (PII leak)', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'User bob listing /users collection', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'User alice setting role: admin on create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'User alice injecting ghost field isVerified: true', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Setting maxOpenTrades: 50 above global cap 10', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Identity spoofing ownerId: bob in botSettings', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Unbounded selectedPairs array (>10 items)', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Spoofed updatedAt timestamp instead of request.time', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Oversized symbol string poisoning tradeHistory', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Updating immutable tradeHistory pnl or ticket', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Unverified email user writing botSettings', expected: 'PERMISSION_DENIED' },
] as const;
