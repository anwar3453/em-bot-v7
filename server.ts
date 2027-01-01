import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  ALL_EXNESS_PAIRS,
  PAIR_META,
  DEFAULT_BOT_SETTINGS,
  type BotSettings,
  type SupportedPair,
  type CandlePoint,
  type MarketScanResult,
  type AccountSnapshot,
  type OpenPosition,
  type TradeRecord,
  type TradeNotification,
  type BotOperatingState,
} from './src/types/trading.ts';
import { calculateEMA, calculateLotSize, evaluateSignal } from './src/lib/indicators.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MT5_HEARTBEAT_TIMEOUT_MS = 90_000;

// In-memory state (real MT5 EA overrides demo state when connected via authenticated bridge)
interface BridgeState {
  liveConnectedAt: number | null;
  liveAccount: Partial<AccountSnapshot> | null;
  livePositions: OpenPosition[];
  liveHistory: TradeRecord[];
  liveQuotes: Partial<Record<SupportedPair, { bid: number; ask: number }>>;
  pendingCommands: Array<{ id: string; command: string; payload?: Record<string, unknown>; createdAt: string }>;
  botEnabled: boolean;
  botState: BotOperatingState;
  lastError: string | null;
  demoBalance: number;
  demoDailyBaseline: number;
  demoPositions: OpenPosition[];
  demoHistory: TradeRecord[];
  notifications: TradeNotification[];
  candleHistory: Record<SupportedPair, CandlePoint[]>;
  ticketSeq: number;
  activeSettings: BotSettings;
  lastAutoOpenAt: number;
}

function seedCandles(symbol: SupportedPair): CandlePoint[] {
  const meta = PAIR_META[symbol];
  const points: CandlePoint[] = [];
  const rawCloses: number[] = [];
  const now = Date.now();

  if (symbol === 'XAUUSD') {
    // Trajectory calibrated directly to the user's attached Exness MT5 XAUUSD M1 chart
    // Peak ~3611.6 → pullback ~3602.2 → retest ~3604.6 → current candle O:3602.384 H:3602.851 L:3602.106 C:3602.709
    const closes = [
      3598.900, 3599.650, 3600.420, 3601.180, 3600.740, 3601.620, 3602.340, 3602.880,
      3602.190, 3601.840, 3602.410, 3603.250, 3604.100, 3605.380, 3606.840, 3608.150,
      3609.720, 3611.580, 3610.820, 3609.460, 3608.640, 3609.120, 3608.280, 3609.840,
      3610.620, 3609.780, 3609.150, 3608.920, 3607.840, 3606.510, 3605.120, 3603.880,
      3602.940, 3602.260, 3602.680, 3603.520, 3604.480, 3604.120, 3603.640, 3603.950,
      3604.380, 3604.620, 3604.240, 3603.810, 3603.420, 3602.980, 3602.384, 3602.709,
    ];
    for (let idx = 0; idx < closes.length; idx++) {
      const t = new Date(now - (closes.length - idx) * 60_000);
      const isLast = idx === closes.length - 1;
      const open = isLast ? 3602.384 : idx === 0 ? 3598.400 : closes[idx - 1];
      const close = closes[idx];
      const high = isLast ? 3602.851 : Number((Math.max(open, close) + 0.42 + (idx % 3) * 0.14).toFixed(meta.digits));
      const low = isLast ? 3602.106 : Number((Math.min(open, close) - 0.36 - (idx % 2) * 0.16).toFixed(meta.digits));
      rawCloses.push(close);
      points.push({
        time: t.toISOString().slice(11, 16),
        open: Number(open.toFixed(meta.digits)),
        high,
        low,
        close: Number(close.toFixed(meta.digits)),
        ema5: close,
        ema9: close,
        ema21: close,
        ema50: close,
      });
    }
  } else {
    let price = meta.defaultPrice;
    const count = 48;
    for (let i = count; i >= 1; i--) {
      const t = new Date(now - i * 60_000);
      const wave = Math.sin((count - i) * 0.24 + symbol.length) * meta.atrBaseline * 0.42;
      const step = (Math.random() - 0.5) * meta.atrBaseline * 0.52 + wave * 0.35;
      const open = price;
      const close = Number((open + step).toFixed(meta.digits));
      const wick = meta.atrBaseline * (0.18 + Math.random() * 0.3);
      const high = Number((Math.max(open, close) + wick).toFixed(meta.digits));
      const low = Number((Math.min(open, close) - wick).toFixed(meta.digits));
      rawCloses.push(close);
      points.push({
        time: t.toISOString().slice(11, 16),
        open,
        high,
        low,
        close,
        ema5: close,
        ema9: close,
        ema21: close,
        ema50: close,
      });
      price = close;
    }
  }

  const ema5Arr = calculateEMA(rawCloses, 5);
  const ema9Arr = calculateEMA(rawCloses, 9);
  const ema21Arr = calculateEMA(rawCloses, 21);
  const ema50Arr = calculateEMA(rawCloses, 50);
  return points.map((p, idx) => ({
    ...p,
    ema5: Number(ema5Arr[idx].toFixed(meta.digits)),
    ema9: Number(ema9Arr[idx].toFixed(meta.digits)),
    ema21: Number(ema21Arr[idx].toFixed(meta.digits)),
    ema50: Number(ema50Arr[idx].toFixed(meta.digits)),
  }));
}

function initializeDemoHistory(): TradeRecord[] {
  const now = Date.now();
  const samples: Array<{
    symbol: SupportedPair;
    direction: 'BUY' | 'SELL';
    lots: number;
    pips: number;
    pnl: number;
    hoursAgo: number;
    strategy: string;
    closeReason: TradeRecord['closeReason'];
  }> = [
    { symbol: 'XAUUSD', direction: 'BUY', lots: 0.1, pips: 35, pnl: 35.0, hoursAgo: 1.4, strategy: 'EMA 9/21 + RSI', closeReason: 'TP' },
    { symbol: 'EURUSD', direction: 'SELL', lots: 0.2, pips: 22, pnl: 44.0, hoursAgo: 3.1, strategy: 'M1 Structure', closeReason: 'TRAILING_STOP' },
    { symbol: 'BTCUSD', direction: 'BUY', lots: 0.05, pips: -19, pnl: -19.0, hoursAgo: 5.5, strategy: 'EMA 9/21', closeReason: 'SL' },
    { symbol: 'GBPUSD', direction: 'SELL', lots: 0.15, pips: 28, pnl: 42.0, hoursAgo: 9.2, strategy: 'EMA + ATR', closeReason: 'TP' },
    { symbol: 'USDJPY', direction: 'BUY', lots: 0.1, pips: 12, pnl: 7.8, hoursAgo: 26, strategy: 'RSI Confirm', closeReason: 'BREAKEVEN' },
    { symbol: 'XAUUSD', direction: 'SELL', lots: 0.1, pips: 41, pnl: 41.0, hoursAgo: 34, strategy: 'EMA 9/21 + RSI', closeReason: 'TP' },
    { symbol: 'ETHUSD', direction: 'BUY', lots: 0.2, pips: -15, pnl: -30.0, hoursAgo: 52, strategy: 'M1 Structure', closeReason: 'SL' },
    { symbol: 'GBPJPY', direction: 'SELL', lots: 0.1, pips: 32, pnl: 20.8, hoursAgo: 120, strategy: 'EMA + ATR', closeReason: 'AUTO_PROFIT' },
  ];

  return samples.map((s, idx) => {
    const meta = PAIR_META[s.symbol];
    const entry = meta.defaultPrice;
    const delta = s.direction === 'BUY' ? s.pips * meta.pipSize : -s.pips * meta.pipSize;
    const exit = Number((entry + delta).toFixed(meta.digits));
    const closeTime = new Date(now - s.hoursAgo * 3_600_000);
    const openTime = new Date(closeTime.getTime() - (18 + idx * 7) * 60_000);
    return {
      id: `demo-hist-${idx + 1}`,
      ticket: `DM-${842100 + idx}`,
      symbol: s.symbol,
      direction: s.direction,
      lots: s.lots,
      entryPrice: entry,
      exitPrice: exit,
      sl: Number((entry + (s.direction === 'BUY' ? -20 : 20) * meta.pipSize).toFixed(meta.digits)),
      tp: Number((entry + (s.direction === 'BUY' ? 35 : -35) * meta.pipSize).toFixed(meta.digits)),
      pnl: s.pnl,
      pips: s.pips,
      openedAt: openTime.toISOString(),
      closedAt: closeTime.toISOString(),
      strategy: s.strategy,
      source: 'DEMO_MODE',
      closeReason: s.closeReason,
    };
  });
}

const initialCandles = {} as Record<SupportedPair, CandlePoint[]>;
for (const sym of ALL_EXNESS_PAIRS) {
  initialCandles[sym] = seedCandles(sym);
}

const state: BridgeState = {
  liveConnectedAt: null,
  liveAccount: null,
  livePositions: [],
  liveHistory: [],
  liveQuotes: {},
  pendingCommands: [],
  botEnabled: false,
  botState: 'PAUSED',
  lastError: null,
  demoBalance: 10000.0,
  demoDailyBaseline: 10000.0,
  demoPositions: [],
  demoHistory: initializeDemoHistory(),
  notifications: [
    {
      id: 'notif-boot',
      title: 'DEMO MODE Active',
      message: 'Connect your Exness MT5 Expert Advisor via Robot Control to switch to live account telemetry.',
      level: 'INFO',
      createdAt: new Date().toISOString(),
    },
  ],
  candleHistory: initialCandles,
  ticketSeq: 901200,
  activeSettings: { ...DEFAULT_BOT_SETTINGS },
  lastAutoOpenAt: 0,
};

function pushNotification(
  title: string,
  message: string,
  level: TradeNotification['level'],
  symbol?: string
) {
  state.notifications.unshift({
    id: `n-${crypto.randomUUID().slice(0, 8)}`,
    title,
    message,
    level,
    symbol,
    createdAt: new Date().toISOString(),
  });
  if (state.notifications.length > 40) {
    state.notifications.length = 40;
  }
}

function isLiveMt5(): boolean {
  return state.liveConnectedAt !== null && Date.now() - state.liveConnectedAt < MT5_HEARTBEAT_TIMEOUT_MS;
}

function getPipValuePerLot(symbol: SupportedPair): number {
  return symbol === 'XAUUSD'
    ? 10
    : symbol === 'BTCUSD'
    ? 1
    : symbol === 'ETHUSD'
    ? 0.1
    : symbol === 'US30'
    ? 1
    : symbol.endsWith('JPY')
    ? 6.5
    : 10;
}

function closeDemoPositionInternal(
  pos: OpenPosition,
  closeReason: TradeRecord['closeReason'],
  exitPriceOverride?: number
): TradeRecord {
  const meta = PAIR_META[pos.symbol];
  const exitPrice = exitPriceOverride ?? pos.currentPrice;
  const pips = Number(
    ((pos.direction === 'BUY' ? exitPrice - pos.openPrice : pos.openPrice - exitPrice) / meta.pipSize).toFixed(1)
  );
  const pnl = Number((pips * getPipValuePerLot(pos.symbol) * pos.lots).toFixed(2));
  state.demoBalance = Number((state.demoBalance + pnl).toFixed(2));
  const record: TradeRecord = {
    id: `demo-cls-${crypto.randomUUID().slice(0, 8)}`,
    ticket: pos.ticket,
    symbol: pos.symbol,
    direction: pos.direction,
    lots: pos.lots,
    entryPrice: pos.openPrice,
    exitPrice,
    sl: pos.sl,
    tp: pos.tp,
    pnl,
    pips,
    openedAt: pos.openedAt,
    closedAt: new Date().toISOString(),
    strategy: 'EMA 5/9/21 + RSI',
    source: 'DEMO_MODE',
    closeReason,
  };
  state.demoHistory.unshift(record);
  pushNotification(
    `DEMO ${closeReason.replace('_', ' ')} · ${pos.symbol}`,
    `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)} (${pips >= 0 ? '+' : ''}${pips} pips)`,
    pnl >= 0 ? 'SUCCESS' : 'WARNING',
    pos.symbol
  );
  return record;
}

function tryAutoOpenDemoTrade(forceImmediate = false): boolean {
  if (isLiveMt5() || !state.botEnabled || state.botState !== 'RUNNING') return false;
  const s = state.activeSettings;
  const hardCap = Math.min(10, Math.max(1, s.maxOpenTrades));
  const perPairCap = Math.min(3, Math.max(1, s.maxPositionsPerPair ?? 3));
  if (state.demoPositions.length >= hardCap) return false;
  if (!forceImmediate && Date.now() - state.lastAutoOpenAt < 8_000) return false;

  const snap = getAccountSnapshot();
  if (-snap.dailyPnlPercent >= s.maxDailyDrawdownPercent) {
    state.botEnabled = false;
    state.botState = 'DRAWDOWN_LOCKED';
    pushNotification(
      'Drawdown Protection Triggered',
      `Daily loss reached ${(-snap.dailyPnlPercent).toFixed(2)}% (limit ${s.maxDailyDrawdownPercent.toFixed(1)}%). Bot locked.`,
      'CRITICAL'
    );
    return false;
  }

  const candidates: Array<{ symbol: SupportedPair; direction: 'BUY' | 'SELL'; strength: number; reason: string; openOnPair: number }> = [];
  for (const sym of s.selectedPairs) {
    const symPositions = state.demoPositions.filter((p) => p.symbol === sym);
    if (symPositions.length >= perPairCap) continue;

    // Avoid firing stacked positions in the exact same instant unless forced
    if (!forceImmediate && symPositions.length > 0) {
      const latestOpenMs = Math.max(...symPositions.map((p) => new Date(p.openedAt).getTime()));
      if (Date.now() - latestOpenMs < 12_000) continue;
    }

    const symMeta = PAIR_META[sym];
    const evalOut = evaluateSignal(sym, state.candleHistory[sym], s.strategies, {
      spreadPips: symMeta.typicalSpreadPips,
      maxSpreadPips: s.maxSpreadPips,
      spreadFilterEnabled: s.spreadFilterEnabled,
      minSignalStrength: s.minSignalStrength,
    });
    if (evalOut.signal === 'BUY' || evalOut.signal === 'SELL') {
      // With duplicate guard ON, allow up to maxPositionsPerPair (1-3) aligned in the SAME direction only
      if (
        s.strategies.duplicateEntryGuard &&
        symPositions.some((p) => p.direction !== evalOut.signal)
      ) {
        continue;
      }
      candidates.push({
        symbol: sym,
        direction: evalOut.signal,
        strength: evalOut.signalStrength,
        reason: evalOut.reason,
        openOnPair: symPositions.length,
      });
    }
  }

  if (candidates.length === 0) return false;
  candidates.sort((a, b) => b.strength - a.strength || a.openOnPair - b.openOnPair);
  const best = candidates[0];
  const meta = PAIR_META[best.symbol];
  const current = state.candleHistory[best.symbol][state.candleHistory[best.symbol].length - 1].close;
  const lots = calculateLotSize(snap.equity, s.riskPercent, s.autoSlPips, best.symbol, s.autoLotSizing, s.fixedLotSize);
  const sl = Number((current + (best.direction === 'BUY' ? -s.autoSlPips : s.autoSlPips) * meta.pipSize).toFixed(meta.digits));
  const tp = Number((current + (best.direction === 'BUY' ? s.autoTpPips : -s.autoTpPips) * meta.pipSize).toFixed(meta.digits));
  const ticket = `DM-${++state.ticketSeq}`;

  state.demoPositions.unshift({
    id: `pos-${crypto.randomUUID().slice(0, 8)}`,
    ticket,
    symbol: best.symbol,
    direction: best.direction,
    lots,
    openPrice: current,
    currentPrice: current,
    sl,
    tp,
    pnl: 0,
    breakevenActive: false,
    trailingActive: false,
    openedAt: new Date().toISOString(),
    source: 'DEMO_MODE',
  });
  state.lastAutoOpenAt = Date.now();
  pushNotification(
    `Auto ${best.direction} · ${best.symbol} (${best.openOnPair + 1}/${perPairCap})`,
    `${lots.toFixed(2)} lots @ ${current.toFixed(meta.digits)} (Strength ${best.strength}% · ${best.reason})`,
    'SUCCESS',
    best.symbol
  );
  return true;
}

function advanceDemoMarketTick() {
  const wavePhase = Date.now() / 60_000;
  for (const sym of ALL_EXNESS_PAIRS) {
    const meta = PAIR_META[sym];
    const series = state.candleHistory[sym];
    const last = series[series.length - 1];
    // Realistic M1 trend-wave swing + random noise (keeps both wins and losses honest)
    const swingBias = Math.sin(wavePhase * 0.45 + sym.charCodeAt(0) * 0.7) * meta.atrBaseline * 0.22;
    const noise = (Math.random() - 0.5) * meta.atrBaseline * 0.48;
    const drift = swingBias + noise;
    const close = Number(Math.max(meta.pipSize * 10, last.close + drift).toFixed(meta.digits));
    const open = last.close;
    const wick = meta.atrBaseline * (0.14 + Math.random() * 0.26);
    const high = Number((Math.max(open, close) + wick).toFixed(meta.digits));
    const low = Number((Math.min(open, close) - wick).toFixed(meta.digits));

    series.push({
      time: new Date().toISOString().slice(11, 16),
      open,
      high,
      low,
      close,
      ema5: close,
      ema9: close,
      ema21: close,
      ema50: close,
    });
    if (series.length > 48) {
      series.shift();
    }

    const closes = series.map((c) => c.close);
    const ema5 = calculateEMA(closes, 5);
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);
    const ema50 = calculateEMA(closes, 50);
    for (let i = 0; i < series.length; i++) {
      series[i].ema5 = Number(ema5[i].toFixed(meta.digits));
      series[i].ema9 = Number(ema9[i].toFixed(meta.digits));
      series[i].ema21 = Number(ema21[i].toFixed(meta.digits));
      series[i].ema50 = Number(ema50[i].toFixed(meta.digits));
    }
  }

  const s = state.activeSettings;
  const remaining: OpenPosition[] = [];

  for (const pos of state.demoPositions) {
    const meta = PAIR_META[pos.symbol];
    const current = state.candleHistory[pos.symbol][state.candleHistory[pos.symbol].length - 1].close;
    pos.currentPrice = current;
    const diffPips =
      pos.direction === 'BUY' ? (current - pos.openPrice) / meta.pipSize : (pos.openPrice - current) / meta.pipSize;
    pos.pnl = Number((diffPips * getPipValuePerLot(pos.symbol) * pos.lots).toFixed(2));

    const hitTp = pos.direction === 'BUY' ? current >= pos.tp : current <= pos.tp;
    const hitSl = pos.direction === 'BUY' ? current <= pos.sl : current >= pos.sl;
    if (hitTp) {
      closeDemoPositionInternal(pos, 'TP', current);
      continue;
    }
    if (hitSl) {
      const reason = pos.trailingActive ? 'TRAILING_STOP' : pos.breakevenActive ? 'BREAKEVEN' : 'SL';
      closeDemoPositionInternal(pos, reason, current);
      continue;
    }

    if (s.autoBreakeven && diffPips >= s.breakevenTriggerPips && !pos.breakevenActive) {
      pos.breakevenActive = true;
      pos.sl = pos.openPrice;
    }
    if (s.trailingStopEnabled && diffPips >= s.trailingStopPips + 4) {
      pos.trailingActive = true;
      const trailSl = Number(
        (current + (pos.direction === 'BUY' ? -s.trailingStopPips : s.trailingStopPips) * meta.pipSize).toFixed(meta.digits)
      );
      if ((pos.direction === 'BUY' && trailSl > pos.sl) || (pos.direction === 'SELL' && trailSl < pos.sl)) {
        pos.sl = trailSl;
      }
    }

    remaining.push(pos);
  }
  state.demoPositions = remaining;

  if (s.autoProfitClosing && state.demoPositions.length > 0) {
    const floatingTotal = state.demoPositions.reduce((sum, p) => sum + p.pnl, 0);
    if (floatingTotal >= s.autoProfitTargetUsd) {
      const toClose = [...state.demoPositions];
      state.demoPositions = [];
      for (const pos of toClose) {
        closeDemoPositionInternal(pos, 'AUTO_PROFIT');
      }
    }
  }

  tryAutoOpenDemoTrade(false);
}

// Tick simulated demo quotes gently every 5 seconds
setInterval(advanceDemoMarketTick, 5_000);

function getAccountSnapshot(): AccountSnapshot {
  const live = isLiveMt5();
  if (live && state.liveAccount) {
    return {
      mode: 'LIVE_MT5',
      mt5Connected: true,
      broker: state.liveAccount.broker ?? 'Exness',
      server: state.liveAccount.server ?? 'Exness-MT5Real',
      accountNumberMasked: state.liveAccount.accountNumberMasked ?? '••••••',
      leverage: state.liveAccount.leverage ?? '1:2000',
      currency: state.liveAccount.currency ?? 'USD',
      balance: state.liveAccount.balance ?? 0,
      equity: state.liveAccount.equity ?? 0,
      margin: state.liveAccount.margin ?? 0,
      freeMargin: state.liveAccount.freeMargin ?? 0,
      marginLevel: state.liveAccount.marginLevel ?? 0,
      dailyPnl: state.liveAccount.dailyPnl ?? 0,
      dailyPnlPercent: state.liveAccount.dailyPnlPercent ?? 0,
      totalOpenTrades: state.livePositions.length,
      winningTrades: state.liveHistory.filter((t) => t.pnl > 0).length,
      losingTrades: state.liveHistory.filter((t) => t.pnl <= 0).length,
      botEnabled: state.botEnabled,
      botState: state.botState,
      lastHeartbeatAt: state.liveConnectedAt ? new Date(state.liveConnectedAt).toISOString() : null,
      lastError: state.lastError,
      latencyMs: state.liveAccount.latencyMs ?? 42,
    };
  }

  const floating = state.demoPositions.reduce((s, p) => s + p.pnl, 0);
  const closedTodayPnl = state.demoHistory
    .filter((t) => Date.now() - new Date(t.closedAt).getTime() < 24 * 3_600_000)
    .reduce((s, t) => s + t.pnl, 0);
  const equity = Number((state.demoBalance + floating).toFixed(2));
  const usedMargin = Number((state.demoPositions.reduce((s, p) => s + p.lots * 240, 0)).toFixed(2));
  const freeMargin = Number(Math.max(0, equity - usedMargin).toFixed(2));
  const marginLevel = usedMargin > 0 ? Number(((equity / usedMargin) * 100).toFixed(1)) : 0;
  const dailyPnl = Number((closedTodayPnl + floating).toFixed(2));

  return {
    mode: 'DEMO_MODE',
    mt5Connected: false,
    broker: 'Simulated Practice',
    server: 'DEMO-LOCAL',
    accountNumberMasked: 'DEMO-0000',
    leverage: '1:500',
    currency: 'USD',
    balance: Number(state.demoBalance.toFixed(2)),
    equity,
    margin: usedMargin,
    freeMargin,
    marginLevel,
    dailyPnl,
    dailyPnlPercent: Number(((dailyPnl / state.demoDailyBaseline) * 100).toFixed(2)),
    totalOpenTrades: state.demoPositions.length,
    winningTrades: state.demoHistory.filter((t) => t.pnl > 0).length,
    losingTrades: state.demoHistory.filter((t) => t.pnl <= 0).length,
    botEnabled: state.botEnabled,
    botState: state.botState,
    lastHeartbeatAt: state.liveConnectedAt ? new Date(state.liveConnectedAt).toISOString() : null,
    lastError: state.lastError ?? 'No authenticated MT5 Expert Advisor heartbeat detected.',
    latencyMs: null,
  };
}

function secureCompare(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function requireEaAuth(req: Request, res: Response, next: NextFunction) {
  const secret = process.env.MT5_BRIDGE_SECRET;
  if (!secret || secret.trim().length < 12) {
    res.status(503).json({
      error: 'MT5_BRIDGE_SECRET is not configured on the server. Set it in your environment secrets to accept live MT5 EA traffic.',
    });
    return;
  }
  const authHeader = req.headers.authorization ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authentication header.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!secureCompare(token, secret.trim())) {
    res.status(403).json({ error: 'Invalid MT5 bridge credentials.' });
    return;
  }
  next();
}

function maskAccountNumber(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9]/g, '');
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

// Validation schemas
const EaSyncSchema = z.object({
  broker: z.string().min(1).max(60),
  server: z.string().min(1).max(60),
  accountNumber: z.string().min(1).max(32),
  currency: z.string().min(2).max(8).default('USD'),
  leverage: z.string().min(2).max(16).default('1:2000'),
  balance: z.number().finite().min(0).max(100_000_000),
  equity: z.number().finite().min(0).max(100_000_000),
  margin: z.number().finite().min(0).max(100_000_000).default(0),
  freeMargin: z.number().finite().min(0).max(100_000_000),
  totalOpenTrades: z.number().int().min(0).max(100).optional(),
  dailyPnl: z.number().finite().optional(),
  botEnabled: z.boolean().optional(),
  botState: z.enum(['RUNNING', 'PAUSED', 'STOPPED', 'EMERGENCY_STOPPED', 'DRAWDOWN_LOCKED']).optional(),
  latencyMs: z.number().finite().min(0).max(10000).optional(),
  positions: z
    .array(
      z.object({
        ticket: z.string().min(1).max(40),
        symbol: z.string().min(3).max(20),
        direction: z.enum(['BUY', 'SELL']),
        lots: z.number().finite().min(0.01).max(100),
        openPrice: z.number().finite().positive(),
        currentPrice: z.number().finite().positive(),
        sl: z.number().finite().min(0),
        tp: z.number().finite().min(0),
        pnl: z.number().finite(),
      })
    )
    .max(100)
    .optional(),
  quotes: z
    .array(
      z.object({
        symbol: z.string().min(3).max(20),
        bid: z.number().finite().positive(),
        ask: z.number().finite().positive(),
      })
    )
    .max(30)
    .optional(),
});

const BotCommandSchema = z.object({
  command: z.enum(['START', 'PAUSE', 'STOP', 'EMERGENCY_STOP', 'SYNC', 'TOGGLE_BOT']),
  enabled: z.boolean().optional(),
});

const DemoOrderSchema = z.object({
  symbol: z.enum(ALL_EXNESS_PAIRS as [SupportedPair, ...SupportedPair[]]),
  direction: z.enum(['BUY', 'SELL']),
  slPips: z.number().finite().min(5).max(500).default(20),
  tpPips: z.number().finite().min(5).max(1000).default(35),
  riskPercent: z.number().finite().min(0.1).max(10).default(1.5),
  autoLotSizing: z.boolean().default(true),
  fixedLotSize: z.number().finite().min(0.01).max(5).default(0.05),
  maxOpenTrades: z.number().int().min(1).max(10).default(10),
  maxPositionsPerPair: z.number().int().min(1).max(3).default(3),
  duplicateEntryGuard: z.boolean().default(true),
});

const ClosePositionSchema = z.object({
  id: z.string().min(1).max(64),
});

const ModifyPositionSchema = z.object({
  id: z.string().min(1).max(64),
  sl: z.number().finite().positive().optional(),
  tp: z.number().finite().positive().optional(),
  breakevenActive: z.boolean().optional(),
  trailingActive: z.boolean().optional(),
});

const BotSettingsSchema = z.object({
  autoLotSizing: z.boolean(),
  fixedLotSize: z.number().finite().min(0.01).max(5),
  riskPercent: z.number().finite().min(0.1).max(10),
  autoTpPips: z.number().finite().min(5).max(1000),
  autoSlPips: z.number().finite().min(5).max(500),
  autoBreakeven: z.boolean(),
  breakevenTriggerPips: z.number().finite().min(2).max(200),
  trailingStopEnabled: z.boolean(),
  trailingStopPips: z.number().finite().min(2).max(200),
  maxOpenTrades: z.number().int().min(1).max(10),
  maxPositionsPerPair: z.number().int().min(1).max(3).default(3),
  scanIntervalSeconds: z.number().int().min(10).max(300),
  autoProfitClosing: z.boolean(),
  autoProfitTargetUsd: z.number().finite().min(10).max(100000),
  maxDailyDrawdownPercent: z.number().finite().min(0.5).max(25),
  spreadFilterEnabled: z.boolean().default(true),
  maxSpreadPips: z.number().finite().min(0.3).max(50).default(2.5),
  minSignalStrength: z.number().int().min(60).max(95).default(80),
  selectedPairs: z.array(z.enum(ALL_EXNESS_PAIRS as [SupportedPair, ...SupportedPair[]])).min(1).max(10),
  strategies: z.object({
    emaCrossover: z.boolean(),
    ema50TrendFilter: z.boolean().default(true),
    rsiConfirmation: z.boolean(),
    atrVolatilityFilter: z.boolean(),
    m1StructureConfirmation: z.boolean(),
    duplicateEntryGuard: z.boolean(),
  }),
  language: z.enum(['EN', 'OM']),
});


const EXNESS_DEMO_ACCOUNT_ID = '11001419626';
let exnessAccessPointCache: { accountId: string; accessPoint: string; expiresAt: number } | null = null;

function loadExnessSigningKey(text: string): crypto.KeyObject {
  const input = text.trim();
  let key: crypto.KeyObject;
  if (input.startsWith('-----BEGIN PRIVATE KEY-----')) {
    key = crypto.createPrivateKey(input);
  } else {
    if (!/^[0-9a-fA-F]{128}$/.test(input)) {
      throw new Error('EXN_PRIVATE_KEY must be 128 hex characters or an unencrypted PKCS#8 PEM key.');
    }
    const raw = Buffer.from(input, 'hex');
    key = crypto.createPrivateKey({
      key: Buffer.concat([
        Buffer.from('302e020100300506032b657004220420', 'hex'),
        raw.subarray(0, 32),
      ]),
      format: 'der',
      type: 'pkcs8',
    });
    const publicJwk = crypto.createPublicKey(key).export({ format: 'jwk' });
    if (!Buffer.from(publicJwk.x ?? '', 'base64url').equals(raw.subarray(32))) {
      throw new Error('EXN_PRIVATE_KEY public half does not match its seed.');
    }
  }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Exness signing key must be Ed25519.');
  return key;
}

function exnessBaseUrl(value: string): string {
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      (parsed.pathname !== '' && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    throw new Error('Exness API host must be an HTTPS base URL without a path.');
  }
  return parsed.origin;
}

function exnessSignedGetHeaders(apiKey: string, privateKey: crypto.KeyObject, pathWithQuery: string) {
  const timestamp = Date.now();
  const payload = Buffer.from(JSON.stringify({
    api_key: apiKey,
    idempotency_key: '',
    timestamp,
    sign_version: 1,
    method: 'GET',
    path: pathWithQuery,
    body_hash: crypto.createHash('sha256').update(Buffer.alloc(0)).digest('base64url'),
  }), 'utf8');
  return {
    'EXN-API-KEY': apiKey,
    'EXN-IDEMPOTENCY-KEY': '',
    'EXN-TIMESTAMP': String(timestamp),
    'EXN-SIGN-VERSION': '1',
    'EXN-DATA': payload.toString('base64url'),
    'EXN-SIGN': crypto.sign(null, payload, privateKey).toString('base64url'),
    'User-Agent': 'EM-BOT/7.0',
    'Accept': 'application/json',
  };
}

async function exnessSignedGet(host: string, pathWithQuery: string, apiKey: string, privateKey: crypto.KeyObject) {
  const response = await fetch(host + pathWithQuery, {
    method: 'GET',
    headers: exnessSignedGetHeaders(apiKey, privateKey, pathWithQuery),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.text();
  let parsed: unknown;
  try { parsed = body ? JSON.parse(body) : {}; } catch { parsed = {}; }
  if (!response.ok) {
    const apiError = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
    throw new Error(`Exness request failed (HTTP ${response.status}${apiError.error_message ? `, ${String(apiError.error_message)}` : ''}).`);
  }
  return parsed as Record<string, unknown>;
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Scoped CORS headers (no wildcard '*' on API endpoints)
  const allowedOrigins = (process.env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Public health (no secrets or internals exposed)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: isLiveMt5() ? 'LIVE_MT5' : 'DEMO_MODE' });
  });

  // Exness Trader API: strictly read-only connection check for the linked DEMO account.
  app.get('/api/exness/demo/status', async (req, res) => {
    try {
      const expectedToken = process.env.EXN_STATUS_ACCESS_TOKEN;
      const suppliedToken = req.header('authorization')?.replace(/^Bearer\\s+/i, '') ?? '';
      if (!expectedToken || suppliedToken.length !== expectedToken.length ||
          !crypto.timingSafeEqual(Buffer.from(suppliedToken), Buffer.from(expectedToken))) {
        res.status(401).json({ ok: false, error: 'Unauthorized.' });
        return;
      }

      const apiKey = process.env.EXN_API_KEY;
      const privateKeyText = process.env.EXN_PRIVATE_KEY;
      const accountId = process.env.EXN_ACCOUNT_ID;
      const gatewayValue = process.env.EXN_DISCOVERY_BASE_URL;
      if (!apiKey || !privateKeyText || !accountId || !gatewayValue) {
        res.status(503).json({ ok: false, connected: false, error: 'Exness DEMO API secrets are not configured on the server.' });
        return;
      }
      if (accountId !== EXNESS_DEMO_ACCOUNT_ID) {
        res.status(403).json({ ok: false, connected: false, error: 'Safety lock: only the approved Exness DEMO account is allowed.' });
        return;
      }

      const privateKey = loadExnessSigningKey(privateKeyText);
      const gateway = exnessBaseUrl(gatewayValue);
      let accessPoint = exnessAccessPointCache?.accountId === accountId &&
        exnessAccessPointCache.expiresAt > Date.now()
        ? exnessAccessPointCache.accessPoint : '';

      if (!accessPoint) {
        const discovery = await exnessSignedGet(
          gateway,
          `/v1/trading/access-point?account_id=${accountId}`,
          apiKey,
          privateKey,
        );
        if (typeof discovery.access_point !== 'string') {
          throw new Error('Exness access-point discovery returned an invalid response.');
        }
        accessPoint = exnessBaseUrl(discovery.access_point);
        exnessAccessPointCache = { accountId, accessPoint, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
      }

      const account = await exnessSignedGet(
        accessPoint,
        `/v1/configuration/accounts/${accountId}/account`,
        apiKey,
        privateKey,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, connected: true, mode: 'EXNESS_DEMO_READ_ONLY', accountId, account });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Exness connection error.';
      res.status(502).json({ ok: false, connected: false, error: message });
    }
  });

  // MT5 EA authenticated telemetry ingestion
  app.post('/api/mt5/ea/sync', requireEaAuth, (req, res) => {
    const parsed = EaSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid MT5 telemetry payload.' });
      return;
    }
    const d = parsed.data;
    const prevLive = isLiveMt5();
    state.liveConnectedAt = Date.now();
    state.lastError = null;
    state.liveAccount = {
      broker: d.broker,
      server: d.server,
      accountNumberMasked: maskAccountNumber(d.accountNumber),
      currency: d.currency,
      leverage: d.leverage,
      balance: d.balance,
      equity: d.equity,
      margin: d.margin,
      freeMargin: d.freeMargin,
      marginLevel: d.margin > 0 ? Number(((d.equity / d.margin) * 100).toFixed(1)) : 0,
      dailyPnl: d.dailyPnl ?? 0,
      dailyPnlPercent: d.balance > 0 ? Number((((d.dailyPnl ?? 0) / d.balance) * 100).toFixed(2)) : 0,
      latencyMs: d.latencyMs ?? 38,
    };

    if (state.pendingCommands.length === 0) {
      if (typeof d.botEnabled === 'boolean') state.botEnabled = d.botEnabled;
      if (d.botState) state.botState = d.botState;
    }

    if (Array.isArray(d.positions)) {
      state.livePositions = d.positions.map((p) => {
        const matched = ALL_EXNESS_PAIRS.find((s) => p.symbol.toUpperCase().startsWith(s)) ?? 'XAUUSD';
        return {
          id: `mt5-${p.ticket}`,
          ticket: p.ticket,
          symbol: matched,
          direction: p.direction,
          lots: p.lots,
          openPrice: p.openPrice,
          currentPrice: p.currentPrice,
          sl: p.sl,
          tp: p.tp,
          pnl: p.pnl,
          breakevenActive: false,
          trailingActive: false,
          openedAt: new Date().toISOString(),
          source: 'LIVE_MT5',
        };
      });
    }

    if (Array.isArray(d.quotes)) {
      for (const q of d.quotes) {
        const matched = ALL_EXNESS_PAIRS.find((s) => q.symbol.toUpperCase().startsWith(s));
        if (matched && q.ask >= q.bid) {
          state.liveQuotes[matched] = { bid: q.bid, ask: q.ask };
        }
      }
    }

    if (!prevLive) {
      pushNotification(
        'MT5 Connected',
        `Live account synchronized (${d.broker} · ${maskAccountNumber(d.accountNumber)}).`,
        'SUCCESS'
      );
    }

    res.json({ ok: true, pendingCommands: state.pendingCommands.splice(0, 10) });
  });

  // MT5 EA authenticated command polling
  app.get('/api/mt5/ea/commands', requireEaAuth, (_req, res) => {
    const commands = state.pendingCommands.splice(0, 10);
    res.json({ commands, botEnabled: state.botEnabled, botState: state.botState });
  });

  // Dashboard snapshot for app UI
  app.get('/api/mt5/status', (_req, res) => {
    const live = isLiveMt5();
    res.json({
      account: getAccountSnapshot(),
      positions: live ? state.livePositions : state.demoPositions,
      history: live ? state.liveHistory : state.demoHistory,
      notifications: state.notifications.slice(0, 20),
      bridgeConfigured: Boolean(process.env.MT5_BRIDGE_SECRET && process.env.MT5_BRIDGE_SECRET.trim().length >= 12),
    });
  });

  // 30-second Market Chart Scanner endpoint
  app.get('/api/mt5/scanner', (req, res) => {
    const rawPairs = typeof req.query.pairs === 'string' ? req.query.pairs.split(',') : ALL_EXNESS_PAIRS;
    const validPairs = rawPairs.filter((p): p is SupportedPair =>
      (ALL_EXNESS_PAIRS as string[]).includes(p.trim())
    );
    const pairs = validPairs.length > 0 ? validPairs : ALL_EXNESS_PAIRS;

    const results: MarketScanResult[] = pairs.map((symbol) => {
      const meta = PAIR_META[symbol];
      const candles = state.candleHistory[symbol];
      const latestClose = candles[candles.length - 1].close;
      const liveQuote = isLiveMt5() ? state.liveQuotes[symbol] : undefined;
      const bid = liveQuote?.bid ?? Number(latestClose.toFixed(meta.digits));
      const ask = liveQuote?.ask ?? Number((latestClose + meta.typicalSpreadPips * meta.pipSize).toFixed(meta.digits));
      const liveSpreadPips = Number(((ask - bid) / meta.pipSize).toFixed(1));
      const evalOut = evaluateSignal(symbol, candles, state.activeSettings.strategies, {
        spreadPips: liveSpreadPips,
        maxSpreadPips: state.activeSettings.maxSpreadPips,
        spreadFilterEnabled: state.activeSettings.spreadFilterEnabled,
        minSignalStrength: state.activeSettings.minSignalStrength,
      });

      return {
        symbol,
        bid,
        ask,
        spreadPips: liveSpreadPips,
        spreadPoints: evalOut.spreadPoints,
        spreadRating: evalOut.spreadRating,
        spreadAllowed: evalOut.spreadAllowed,
        signal: evalOut.signal,
        trend: evalOut.trend,
        macroTrend: evalOut.macroTrend,
        m1Confirmed: evalOut.m1Confirmed,
        ribbonAligned: evalOut.ribbonAligned,
        ema5: evalOut.ema5,
        ema9: evalOut.ema9,
        ema21: evalOut.ema21,
        ema50: evalOut.ema50,
        rsi14: evalOut.rsi14,
        atr14: evalOut.atr14,
        volatilityLabel: evalOut.volatilityLabel,
        signalStrength: evalOut.signalStrength,
        minRequiredStrength: evalOut.minRequiredStrength,
        confluenceChecks: evalOut.confluenceChecks,
        reason: evalOut.reason,
        updatedAt: new Date().toISOString(),
        candles,
      };
    });

    res.json({
      mode: isLiveMt5() ? 'LIVE_MT5' : 'DEMO_MODE',
      scannedAt: new Date().toISOString(),
      results,
    });
  });

  // Remote Bot Control Commands
  app.post('/api/mt5/command', (req, res) => {
    const parsed = BotCommandSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bot command.' });
      return;
    }
    const { command, enabled } = parsed.data;
    const modeLabel = isLiveMt5() ? 'MT5 Live' : 'DEMO MODE';

    if (command === 'START') {
      state.botEnabled = true;
      state.botState = 'RUNNING';
      pushNotification('Bot Started', `EM BOT trading engine enabled (${modeLabel}).`, 'SUCCESS');
      if (!isLiveMt5()) {
        tryAutoOpenDemoTrade(true);
      }
    } else if (command === 'PAUSE') {
      state.botEnabled = false;
      state.botState = 'PAUSED';
      pushNotification('Bot Paused', `New entries paused (${modeLabel}). Open trades remain managed.`, 'WARNING');
    } else if (command === 'STOP') {
      state.botEnabled = false;
      state.botState = 'STOPPED';
      pushNotification('Bot Stopped', `EM BOT automated execution stopped (${modeLabel}).`, 'INFO');
    } else if (command === 'TOGGLE_BOT') {
      state.botEnabled = Boolean(enabled);
      state.botState = state.botEnabled ? 'RUNNING' : 'PAUSED';
      pushNotification(
        state.botEnabled ? 'Bot Enabled' : 'Bot Disabled',
        state.botEnabled ? `Autonomous scanning armed (${modeLabel}).` : `Autonomous scanning disarmed (${modeLabel}).`,
        state.botEnabled ? 'SUCCESS' : 'INFO'
      );
      if (state.botEnabled && !isLiveMt5()) {
        tryAutoOpenDemoTrade(true);
      }
    } else if (command === 'EMERGENCY_STOP') {
      state.botEnabled = false;
      state.botState = 'EMERGENCY_STOPPED';
      if (!isLiveMt5() && state.demoPositions.length > 0) {
        const closedCount = state.demoPositions.length;
        for (const pos of state.demoPositions) {
          state.demoBalance += pos.pnl;
          state.demoHistory.unshift({
            id: `demo-emg-${crypto.randomUUID().slice(0, 8)}`,
            ticket: pos.ticket,
            symbol: pos.symbol,
            direction: pos.direction,
            lots: pos.lots,
            entryPrice: pos.openPrice,
            exitPrice: pos.currentPrice,
            sl: pos.sl,
            tp: pos.tp,
            pnl: pos.pnl,
            pips: Number(
              (((pos.direction === 'BUY' ? pos.currentPrice - pos.openPrice : pos.openPrice - pos.currentPrice)) /
                PAIR_META[pos.symbol].pipSize).toFixed(1)
            ),
            openedAt: pos.openedAt,
            closedAt: new Date().toISOString(),
            strategy: 'EM BOT v7.0',
            source: 'DEMO_MODE',
            closeReason: 'EMERGENCY_STOP',
          });
        }
        state.demoPositions = [];
        pushNotification(
          'Emergency Stop Executed',
          `Closed ${closedCount} open demo trade${closedCount === 1 ? '' : 's'} and locked bot execution.`,
          'CRITICAL'
        );
      } else {
        pushNotification(
          'Emergency Stop Triggered',
          `Bot halted immediately (${modeLabel}). Close-all command queued for MT5 EA.`,
          'CRITICAL'
        );
      }
    } else if (command === 'SYNC') {
      pushNotification(
        'Sync Requested',
        isLiveMt5() ? 'MT5 account data refreshed.' : 'DEMO MODE refreshed. Waiting for MT5 EA heartbeat.',
        'INFO'
      );
    }

    if (isLiveMt5()) {
      state.pendingCommands.push({
        id: crypto.randomUUID(),
        command,
        payload: enabled !== undefined ? { enabled } : undefined,
        createdAt: new Date().toISOString(),
      });
    }

    res.json({
      ok: true,
      account: getAccountSnapshot(),
      positions: isLiveMt5() ? state.livePositions : state.demoPositions,
      history: isLiveMt5() ? state.liveHistory : state.demoHistory,
      notifications: state.notifications.slice(0, 20),
    });
  });

  // Demo practice trade execution (never executes fake trades on LIVE_MT5)
  app.post('/api/mt5/demo/order', (req, res) => {
    if (isLiveMt5()) {
      res.status(409).json({
        error: 'Live MT5 account is connected. Orders are queued exclusively via the authenticated MT5 EA.',
      });
      return;
    }
    const parsed = DemoOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order parameters.' });
      return;
    }
    const d = parsed.data;
    const hardCap = Math.min(10, d.maxOpenTrades);
    const perPairCap = Math.min(3, Math.max(1, d.maxPositionsPerPair ?? state.activeSettings.maxPositionsPerPair ?? 3));
    if (state.demoPositions.length >= hardCap) {
      res.status(409).json({ error: `Global max open trades limit reached (${hardCap}/10).` });
      return;
    }
    const openOnPair = state.demoPositions.filter((p) => p.symbol === d.symbol);
    if (openOnPair.length >= perPairCap) {
      res.status(409).json({ error: `Per-pair limit reached: ${d.symbol} already has ${openOnPair.length}/${perPairCap} open positions.` });
      return;
    }
    if (d.duplicateEntryGuard && openOnPair.some((p) => p.direction !== d.direction)) {
      res.status(409).json({ error: `Opposite-direction entry blocked: ${d.symbol} already has an open ${openOnPair[0].direction} position.` });
      return;
    }

    const meta = PAIR_META[d.symbol];
    const current = state.candleHistory[d.symbol][state.candleHistory[d.symbol].length - 1].close;
    const account = getAccountSnapshot();
    const lots = calculateLotSize(account.equity, d.riskPercent, d.slPips, d.symbol, d.autoLotSizing, d.fixedLotSize);
    const sl = Number((current + (d.direction === 'BUY' ? -d.slPips : d.slPips) * meta.pipSize).toFixed(meta.digits));
    const tp = Number((current + (d.direction === 'BUY' ? d.tpPips : -d.tpPips) * meta.pipSize).toFixed(meta.digits));
    const ticket = `DM-${++state.ticketSeq}`;

    const newPos: OpenPosition = {
      id: `pos-${crypto.randomUUID().slice(0, 8)}`,
      ticket,
      symbol: d.symbol,
      direction: d.direction,
      lots,
      openPrice: current,
      currentPrice: current,
      sl,
      tp,
      pnl: 0,
      breakevenActive: false,
      trailingActive: false,
      openedAt: new Date().toISOString(),
      source: 'DEMO_MODE',
    };

    state.demoPositions.unshift(newPos);
    pushNotification(
      `DEMO ${d.direction} Opened`,
      `${d.symbol} · ${lots.toFixed(2)} lots @ ${current.toFixed(meta.digits)} (SL ${sl.toFixed(meta.digits)}, TP ${tp.toFixed(meta.digits)})`,
      'SUCCESS',
      d.symbol
    );

    res.status(201).json({
      ok: true,
      position: newPos,
      account: getAccountSnapshot(),
      positions: state.demoPositions,
      notifications: state.notifications.slice(0, 20),
    });
  });

  // Sync active settings from UI to backend engine
  app.get('/api/mt5/settings', (_req, res) => {
    res.json({ settings: state.activeSettings });
  });

  app.post('/api/mt5/settings', (req, res) => {
    const parsed = BotSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bot settings payload.' });
      return;
    }
    state.activeSettings = parsed.data;
    pushNotification(
      'Settings Updated',
      `Applied ${parsed.data.autoLotSizing ? `Auto ${parsed.data.riskPercent}% risk` : `Fixed ${parsed.data.fixedLotSize} lot`} · TP ${parsed.data.autoTpPips}p / SL ${parsed.data.autoSlPips}p · Max ${parsed.data.maxOpenTrades} global / ${parsed.data.maxPositionsPerPair} per pair.`,
      'INFO'
    );
    res.json({
      ok: true,
      settings: state.activeSettings,
      notifications: state.notifications.slice(0, 20),
    });
  });

  // Modify open DEMO position SL/TP/Breakeven/Trailing
  app.post('/api/mt5/demo/modify', (req, res) => {
    if (isLiveMt5()) {
      res.status(409).json({ error: 'Live MT5 position updates must be sent through the MT5 EA.' });
      return;
    }
    const parsed = ModifyPositionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid position modification values.' });
      return;
    }
    const pos = state.demoPositions.find((p) => p.id === parsed.data.id);
    if (!pos) {
      res.status(404).json({ error: 'Position not found.' });
      return;
    }
    const digits = PAIR_META[pos.symbol].digits;
    if (parsed.data.sl !== undefined) pos.sl = Number(parsed.data.sl.toFixed(digits));
    if (parsed.data.tp !== undefined) pos.tp = Number(parsed.data.tp.toFixed(digits));
    if (parsed.data.breakevenActive !== undefined) {
      pos.breakevenActive = parsed.data.breakevenActive;
      if (parsed.data.breakevenActive && parsed.data.sl === undefined) {
        pos.sl = pos.openPrice;
      }
    }
    if (parsed.data.trailingActive !== undefined) {
      pos.trailingActive = parsed.data.trailingActive;
    }
    pushNotification(
      `Modified ${pos.symbol}`,
      `SL ${pos.sl.toFixed(digits)} · TP ${pos.tp.toFixed(digits)}${pos.breakevenActive ? ' · BE ON' : ''}${pos.trailingActive ? ' · Trail ON' : ''}`,
      'INFO',
      pos.symbol
    );
    res.json({
      ok: true,
      position: pos,
      account: getAccountSnapshot(),
      positions: state.demoPositions,
      notifications: state.notifications.slice(0, 20),
    });
  });

  app.post('/api/mt5/demo/close', (req, res) => {
    const parsed = ClosePositionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid position ID.' });
      return;
    }
    const idx = state.demoPositions.findIndex((p) => p.id === parsed.data.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Position not found.' });
      return;
    }
    const [pos] = state.demoPositions.splice(idx, 1);
    const record = closeDemoPositionInternal(pos, 'MANUAL');

    res.json({
      ok: true,
      closed: record,
      account: getAccountSnapshot(),
      positions: state.demoPositions,
      history: state.demoHistory,
      notifications: state.notifications.slice(0, 20),
    });
  });

  // Dev Vite middleware or production static files
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EM BOT server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start EM BOT server:', err);
  process.exit(1);
});
