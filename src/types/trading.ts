export type ConnectionMode = 'LIVE_MT5' | 'DEMO_MODE';

export type SignalDirection = 'BUY' | 'SELL' | 'HOLD';

export type MarketTrend = 'BULLISH' | 'BEARISH' | 'RANGING';

export type SpreadRating = 'EXCELLENT' | 'GOOD' | 'WIDE' | 'BLOCKED';

export type BotOperatingState = 'RUNNING' | 'PAUSED' | 'STOPPED' | 'EMERGENCY_STOPPED' | 'DRAWDOWN_LOCKED';

export type AppTab = 'dashboard' | 'scanner' | 'history' | 'control' | 'settings';

export type SupportedPair =
  | 'XAUUSD'
  | 'BTCUSD'
  | 'ETHUSD'
  | 'EURUSD'
  | 'GBPUSD'
  | 'USDJPY'
  | 'GBPJPY'
  | 'AUDUSD'
  | 'USDCAD'
  | 'US30';

export const ALL_EXNESS_PAIRS: SupportedPair[] = [
  'XAUUSD',
  'BTCUSD',
  'ETHUSD',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'GBPJPY',
  'AUDUSD',
  'USDCAD',
  'US30',
];

export const PAIR_META: Record<
  SupportedPair,
  {
    name: string;
    category: 'Metals' | 'Crypto' | 'Forex' | 'Indices';
    digits: number;
    pipSize: number;
    pointSize: number;
    contractSize: number;
    defaultPrice: number;
    typicalSpreadPips: number;
    maxRecommendedSpreadPips: number;
    atrBaseline: number;
  }
> = {
  // Calibrated directly to user's Exness MT5 XAUUSD M1 quote: Bid 3602.709 / Ask 3602.849 (spread 0.140 = 1.4 pips / 140 pts)
  XAUUSD: {
    name: 'Gold / US Dollar',
    category: 'Metals',
    digits: 3,
    pipSize: 0.1,
    pointSize: 0.001,
    contractSize: 100,
    defaultPrice: 3602.709,
    typicalSpreadPips: 1.4,
    maxRecommendedSpreadPips: 2.5,
    atrBaseline: 1.45,
  },
  BTCUSD: { name: 'Bitcoin / US Dollar', category: 'Crypto', digits: 2, pipSize: 1.0, pointSize: 0.01, contractSize: 1, defaultPrice: 96420.0, typicalSpreadPips: 18.0, maxRecommendedSpreadPips: 35.0, atrBaseline: 185.0 },
  ETHUSD: { name: 'Ethereum / US Dollar', category: 'Crypto', digits: 2, pipSize: 0.1, pointSize: 0.01, contractSize: 1, defaultPrice: 3428.4, typicalSpreadPips: 12.0, maxRecommendedSpreadPips: 25.0, atrBaseline: 9.8 },
  EURUSD: { name: 'Euro / US Dollar', category: 'Forex', digits: 5, pipSize: 0.0001, pointSize: 0.00001, contractSize: 100000, defaultPrice: 1.04285, typicalSpreadPips: 0.6, maxRecommendedSpreadPips: 1.8, atrBaseline: 0.00042 },
  GBPUSD: { name: 'Pound / US Dollar', category: 'Forex', digits: 5, pipSize: 0.0001, pointSize: 0.00001, contractSize: 100000, defaultPrice: 1.2546, typicalSpreadPips: 0.8, maxRecommendedSpreadPips: 2.2, atrBaseline: 0.00056 },
  USDJPY: { name: 'US Dollar / Yen', category: 'Forex', digits: 3, pipSize: 0.01, pointSize: 0.001, contractSize: 100000, defaultPrice: 156.82, typicalSpreadPips: 0.7, maxRecommendedSpreadPips: 2.0, atrBaseline: 0.082 },
  GBPJPY: { name: 'Pound / Yen', category: 'Forex', digits: 3, pipSize: 0.01, pointSize: 0.001, contractSize: 100000, defaultPrice: 196.74, typicalSpreadPips: 1.4, maxRecommendedSpreadPips: 2.8, atrBaseline: 0.115 },
  AUDUSD: { name: 'Aussie / US Dollar', category: 'Forex', digits: 5, pipSize: 0.0001, pointSize: 0.00001, contractSize: 100000, defaultPrice: 0.6251, typicalSpreadPips: 0.8, maxRecommendedSpreadPips: 2.0, atrBaseline: 0.00038 },
  USDCAD: { name: 'US Dollar / CAD', category: 'Forex', digits: 5, pipSize: 0.0001, pointSize: 0.00001, contractSize: 100000, defaultPrice: 1.4372, typicalSpreadPips: 0.9, maxRecommendedSpreadPips: 2.2, atrBaseline: 0.00044 },
  US30: { name: 'Dow Jones 30', category: 'Indices', digits: 1, pipSize: 1.0, pointSize: 0.1, contractSize: 1, defaultPrice: 42865.0, typicalSpreadPips: 2.0, maxRecommendedSpreadPips: 4.5, atrBaseline: 42.0 },
};

export interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  ema5: number;
  ema9: number;
  ema21: number;
  ema50: number;
}

export interface MarketScanResult {
  symbol: SupportedPair;
  bid: number;
  ask: number;
  spreadPips: number;
  spreadPoints: number;
  spreadRating: SpreadRating;
  spreadAllowed: boolean;
  signal: SignalDirection;
  trend: MarketTrend;
  macroTrend: MarketTrend;
  m1Confirmed: boolean;
  ribbonAligned: boolean;
  ema5: number;
  ema9: number;
  ema21: number;
  ema50: number;
  rsi14: number;
  atr14: number;
  volatilityLabel: 'LOW' | 'NORMAL' | 'HIGH';
  signalStrength: number; // 0..100 confluence score
  minRequiredStrength: number;
  confluenceChecks: string[];
  reason: string;
  updatedAt: string;
  candles: CandlePoint[];
}

export interface AccountSnapshot {
  mode: ConnectionMode;
  mt5Connected: boolean;
  broker: string;
  server: string;
  accountNumberMasked: string;
  leverage: string;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number;
  dailyPnl: number;
  dailyPnlPercent: number;
  totalOpenTrades: number;
  winningTrades: number;
  losingTrades: number;
  botEnabled: boolean;
  botState: BotOperatingState;
  lastHeartbeatAt: string | null;
  lastError: string | null;
  latencyMs: number | null;
}

export interface OpenPosition {
  id: string;
  ticket: string;
  symbol: SupportedPair;
  direction: 'BUY' | 'SELL';
  lots: number;
  openPrice: number;
  currentPrice: number;
  sl: number;
  tp: number;
  pnl: number;
  breakevenActive: boolean;
  trailingActive: boolean;
  openedAt: string;
  source: ConnectionMode;
}

export interface TradeRecord {
  id: string;
  ownerId?: string;
  ticket: string;
  symbol: SupportedPair;
  direction: 'BUY' | 'SELL';
  lots: number;
  entryPrice: number;
  exitPrice: number;
  sl: number;
  tp: number;
  pnl: number;
  pips: number;
  openedAt: string;
  closedAt: string;
  strategy: string;
  source: ConnectionMode;
  closeReason: 'TP' | 'SL' | 'TRAILING_STOP' | 'BREAKEVEN' | 'MANUAL' | 'EMERGENCY_STOP' | 'AUTO_PROFIT';
}

export interface StrategyConfig {
  emaCrossover: boolean;
  ema50TrendFilter: boolean;
  rsiConfirmation: boolean;
  atrVolatilityFilter: boolean;
  m1StructureConfirmation: boolean;
  duplicateEntryGuard: boolean;
}

export interface BotSettings {
  autoLotSizing: boolean;
  fixedLotSize: number;
  riskPercent: number;
  autoTpPips: number;
  autoSlPips: number;
  autoBreakeven: boolean;
  breakevenTriggerPips: number;
  trailingStopEnabled: boolean;
  trailingStopPips: number;
  maxOpenTrades: number; // enforced 1..10 globally
  maxPositionsPerPair: number; // enforced 1..3 per trading pair
  scanIntervalSeconds: number; // default 30
  autoProfitClosing: boolean;
  autoProfitTargetUsd: number;
  maxDailyDrawdownPercent: number;
  spreadFilterEnabled: boolean;
  maxSpreadPips: number; // default 2.5 pips (blocks wide MT5 spreads)
  minSignalStrength: number; // default 80 (80-90 high-selectivity confluence gate)
  selectedPairs: SupportedPair[];
  strategies: StrategyConfig;
  language: 'EN' | 'OM';
}

export interface TradeNotification {
  id: string;
  title: string;
  message: string;
  level: 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
  createdAt: string;
  symbol?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  role: 'trader';
  photoURL?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export const DEFAULT_BOT_SETTINGS: BotSettings = {
  autoLotSizing: true,
  fixedLotSize: 0.1,
  riskPercent: 1.0,
  autoTpPips: 35,
  autoSlPips: 18,
  autoBreakeven: true,
  breakevenTriggerPips: 10,
  trailingStopEnabled: true,
  trailingStopPips: 8,
  maxOpenTrades: 6,
  maxPositionsPerPair: 3,
  scanIntervalSeconds: 30,
  autoProfitClosing: true,
  autoProfitTargetUsd: 150,
  maxDailyDrawdownPercent: 3.0,
  spreadFilterEnabled: true,
  maxSpreadPips: 2.5,
  minSignalStrength: 80,
  selectedPairs: ['XAUUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY'],
  strategies: {
    emaCrossover: true,
    ema50TrendFilter: true,
    rsiConfirmation: true,
    atrVolatilityFilter: true,
    m1StructureConfirmation: true,
    duplicateEntryGuard: true,
  },
  language: 'EN',
};
