import {
  PAIR_META,
  type SupportedPair,
  type SignalDirection,
  type MarketTrend,
  type SpreadRating,
  type CandlePoint,
  type BotSettings,
} from '../types/trading.ts';

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function calculateRSI(closes: number[], period = 14): number {
  if (closes.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 99;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function calculateATR(candles: Array<{ high: number; low: number; close: number }>, period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  const start = Math.max(1, candles.length - period);
  for (let i = start; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  if (trs.length === 0) return 0;
  return trs.reduce((sum, v) => sum + v, 0) / trs.length;
}

export function calculateLotSize(
  equity: number,
  riskPercent: number,
  slPips: number,
  symbol: SupportedPair,
  autoLotSizing: boolean,
  fixedLotSize: number
): number {
  if (!autoLotSizing) {
    return Math.max(0.01, Math.min(5.0, Number(fixedLotSize.toFixed(2))));
  }
  const safeEquity = Math.max(100, equity);
  const safeSl = Math.max(5, slPips);
  const riskUsd = safeEquity * (Math.max(0.1, Math.min(10, riskPercent)) / 100);
  const pipValuePerLot =
    symbol === 'XAUUSD'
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
  const rawLots = riskUsd / (safeSl * pipValuePerLot);
  return Math.max(0.01, Math.min(2.5, Number(rawLots.toFixed(2))));
}

export function formatPrice(price: number, symbol: SupportedPair): string {
  return price.toFixed(PAIR_META[symbol].digits);
}

export function getSpreadRating(
  symbol: SupportedPair,
  spreadPips: number,
  userMaxSpreadPips: number,
  spreadFilterEnabled: boolean
): {
  rating: SpreadRating;
  allowed: boolean;
  spreadPoints: number;
  effectiveLimitPips: number;
  scoreImpact: number;
} {
  const meta = PAIR_META[symbol];
  const spreadPoints = Math.round((spreadPips * meta.pipSize) / meta.pointSize);
  // Crypto & indices have structurally larger pip scales, so preserve their safe ceiling
  const effectiveLimitPips =
    meta.category === 'Crypto' || meta.category === 'Indices'
      ? Math.max(userMaxSpreadPips, meta.maxRecommendedSpreadPips)
      : userMaxSpreadPips;

  if (spreadFilterEnabled && spreadPips > effectiveLimitPips) {
    return {
      rating: 'BLOCKED',
      allowed: false,
      spreadPoints,
      effectiveLimitPips,
      scoreImpact: -25,
    };
  }

  const ratio = spreadPips / Math.max(0.1, effectiveLimitPips);
  if (ratio <= 0.6) {
    return { rating: 'EXCELLENT', allowed: true, spreadPoints, effectiveLimitPips, scoreImpact: 12 };
  }
  if (ratio <= 0.85) {
    return { rating: 'GOOD', allowed: true, spreadPoints, effectiveLimitPips, scoreImpact: 7 };
  }
  return { rating: 'WIDE', allowed: true, spreadPoints, effectiveLimitPips, scoreImpact: -6 };
}

export function evaluateSignal(
  symbol: SupportedPair,
  candles: CandlePoint[],
  strategies?: BotSettings['strategies'],
  options?: {
    spreadPips?: number;
    maxSpreadPips?: number;
    spreadFilterEnabled?: boolean;
    minSignalStrength?: number;
  }
): {
  signal: SignalDirection;
  trend: MarketTrend;
  macroTrend: MarketTrend;
  m1Confirmed: boolean;
  ema5: number;
  ema9: number;
  ema21: number;
  ema50: number;
  ribbonAligned: boolean;
  rsi14: number;
  atr14: number;
  volatilityLabel: 'LOW' | 'NORMAL' | 'HIGH';
  signalStrength: number;
  minRequiredStrength: number;
  spreadRating: SpreadRating;
  spreadAllowed: boolean;
  spreadPoints: number;
  confluenceChecks: string[];
  reason: string;
} {
  const meta = PAIR_META[symbol];
  const closes = candles.map((c) => c.close);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? last;
  const ema5 = last.ema5 ?? last.ema9;
  const prevEma5 = prev.ema5 ?? prev.ema9;
  const ema9 = last.ema9;
  const ema21 = last.ema21;
  const ema50 = last.ema50 ?? ema21;
  const rsi14 = calculateRSI(closes, 14);
  const atr14 = calculateATR(candles, 14);

  const spreadPips = options?.spreadPips ?? meta.typicalSpreadPips;
  const maxSpreadPips = options?.maxSpreadPips ?? meta.maxRecommendedSpreadPips;
  const spreadFilterEnabled = options?.spreadFilterEnabled ?? true;
  const minRequiredStrength = Math.max(60, Math.min(95, options?.minSignalStrength ?? 80));

  const spreadInfo = getSpreadRating(symbol, spreadPips, maxSpreadPips, spreadFilterEnabled);

  const ratio = atr14 / Math.max(meta.atrBaseline, 1e-8);
  const volatilityLabel: 'LOW' | 'NORMAL' | 'HIGH' = ratio < 0.65 ? 'LOW' : ratio > 1.55 ? 'HIGH' : 'NORMAL';

  // Primary triple-EMA ribbon (EMA 5 / EMA 9 / EMA 21)
  const bullRibbon = ema5 > ema9 && ema9 > ema21;
  const bearRibbon = ema5 < ema9 && ema9 < ema21;
  const ribbonAligned = bullRibbon || bearRibbon;
  const ribbonGap = Math.abs(ema5 - ema21);
  const minGap = meta.pipSize * 0.35;
  const ema5Slope = ema5 - prevEma5;

  const crossedUp = prevEma5 <= prev.ema9 && ema5 > ema9 && ema5 >= ema21;
  const crossedDown = prevEma5 >= prev.ema9 && ema5 < ema9 && ema5 <= ema21;

  let trend: MarketTrend = 'RANGING';
  if ((bullRibbon && ribbonGap >= minGap && ema5Slope >= -meta.pointSize * 5) || crossedUp) {
    trend = 'BULLISH';
  } else if ((bearRibbon && ribbonGap >= minGap && ema5Slope <= meta.pointSize * 5) || crossedDown) {
    trend = 'BEARISH';
  }

  let macroTrend: MarketTrend = 'RANGING';
  if (last.close > ema50 && ema21 >= ema50 - meta.pipSize * 0.5) macroTrend = 'BULLISH';
  else if (last.close < ema50 && ema21 <= ema50 + meta.pipSize * 0.5) macroTrend = 'BEARISH';

  const candleBody = Math.abs(last.close - last.open);
  const candleRange = Math.max(meta.pointSize, last.high - last.low);
  const strongBody = candleBody / candleRange >= 0.38;

  const m1BullishCandle = last.close > last.open && last.close >= prev.close && strongBody;
  const m1BearishCandle = last.close < last.open && last.close <= prev.close && strongBody;

  let score = 26;
  const reasons: string[] = [];
  const confluenceChecks: string[] = [];

  // 1. Live Spread Quality Rating
  score += spreadInfo.scoreImpact;
  if (spreadInfo.rating === 'EXCELLENT') {
    confluenceChecks.push('Spread PASS (Excellent)');
    reasons.push(`Spread ${spreadPips.toFixed(1)}p (${spreadInfo.spreadPoints} pts) EXCELLENT`);
  } else if (spreadInfo.rating === 'GOOD') {
    confluenceChecks.push('Spread PASS (Good)');
    reasons.push(`Spread ${spreadPips.toFixed(1)}p GOOD`);
  } else if (spreadInfo.rating === 'BLOCKED') {
    confluenceChecks.push('Spread BLOCKED');
    reasons.push(`Spread ${spreadPips.toFixed(1)}p > limit ${spreadInfo.effectiveLimitPips.toFixed(1)}p`);
  } else {
    confluenceChecks.push('Spread WIDE (Caution)');
    reasons.push(`Spread ${spreadPips.toFixed(1)}p wide`);
  }

  // 2. Triple EMA 5 / 9 / 21 Ribbon Alignment & Crossover
  if (strategies?.emaCrossover !== false) {
    if ((crossedUp || crossedDown) && ribbonAligned) {
      score += 28;
      confluenceChecks.push('EMA 5/9/21 Cross PASS');
      reasons.push(crossedUp ? 'EMA 5 crossed above EMA 9 > 21' : 'EMA 5 crossed below EMA 9 < 21');
    } else if (ribbonAligned && ribbonGap >= minGap) {
      score += 24;
      confluenceChecks.push('EMA 5/9/21 Ribbon PASS');
      reasons.push(bullRibbon ? 'EMA 5 > 9 > 21 bullish stack' : 'EMA 5 < 9 < 21 bearish stack');
    } else if (crossedUp || crossedDown) {
      score += 18;
      confluenceChecks.push('EMA 5/9 Cross (Building)');
      reasons.push(crossedUp ? 'EMA 5 crossed above EMA 9' : 'EMA 5 crossed below EMA 9');
    } else {
      score -= 8;
      confluenceChecks.push('EMA 5/9/21 Flat Chop');
    }
  }

  // 3. EMA 50 Macro Trend Filter (prevents counter-trend low-probability entries)
  if (strategies?.ema50TrendFilter !== false) {
    if (trend !== 'RANGING' && macroTrend === trend) {
      score += 14;
      confluenceChecks.push('EMA 50 Macro PASS');
      reasons.push(`Aligned with EMA 50 ${macroTrend.toLowerCase()}`);
    } else if (trend !== 'RANGING' && macroTrend !== 'RANGING' && macroTrend !== trend) {
      score -= 14;
      confluenceChecks.push('EMA 50 Counter-Trend');
      reasons.push('Counter to EMA 50 macro trend');
    }
  }

  // 4. RSI (14) Momentum Sweet-Spot Confirmation
  if (strategies?.rsiConfirmation !== false) {
    if (trend === 'BULLISH' && rsi14 >= 50 && rsi14 <= 68) {
      score += 14;
      confluenceChecks.push(`RSI ${rsi14} PASS`);
      reasons.push(`RSI ${rsi14} bullish zone`);
    } else if (trend === 'BEARISH' && rsi14 <= 50 && rsi14 >= 32) {
      score += 14;
      confluenceChecks.push(`RSI ${rsi14} PASS`);
      reasons.push(`RSI ${rsi14} bearish zone`);
    } else if (rsi14 > 72 || rsi14 < 28) {
      score -= 12;
      confluenceChecks.push(`RSI ${rsi14} Stretched`);
      reasons.push(`RSI ${rsi14} overextended`);
    }
  }

  // 5. ATR Volatility Filter
  if (strategies?.atrVolatilityFilter !== false) {
    if (volatilityLabel === 'NORMAL') {
      score += 10;
      confluenceChecks.push('ATR Optimal PASS');
    } else if (volatilityLabel === 'HIGH') {
      score += 2;
      confluenceChecks.push('ATR Elevated');
      reasons.push('ATR elevated');
    } else {
      score -= 10;
      confluenceChecks.push('ATR Low Chop');
      reasons.push('ATR subdued');
    }
  }

  // 6. M1 Candle Body & Structure Confirmation
  const m1Confirmed =
    (trend === 'BULLISH' && m1BullishCandle) || (trend === 'BEARISH' && m1BearishCandle);
  if (strategies?.m1StructureConfirmation !== false) {
    if (m1Confirmed) {
      score += 10;
      confluenceChecks.push('M1 Structure PASS');
      reasons.push('Strong M1 close confirmed');
    } else {
      confluenceChecks.push('M1 Waiting Close');
    }
  }

  const signalStrength = Math.max(10, Math.min(96, Math.round(score)));
  let signal: SignalDirection = 'HOLD';
  if (spreadInfo.allowed && trend === 'BULLISH' && signalStrength >= minRequiredStrength) {
    signal = 'BUY';
  } else if (spreadInfo.allowed && trend === 'BEARISH' && signalStrength >= minRequiredStrength) {
    signal = 'SELL';
  }

  const finalReason =
    signal === 'HOLD' && signalStrength < minRequiredStrength
      ? `Confluence ${signalStrength}% below ${minRequiredStrength}% gate — ${reasons.slice(0, 2).join(' · ') || 'waiting for EMA 5/9/21 setup'}`
      : reasons.length > 0
      ? reasons.join(' · ')
      : 'Awaiting stronger EMA 5/9/21 M1 confirmation';

  return {
    signal,
    trend,
    macroTrend,
    m1Confirmed,
    ribbonAligned,
    ema5: Number(ema5.toFixed(meta.digits)),
    ema9: Number(ema9.toFixed(meta.digits)),
    ema21: Number(ema21.toFixed(meta.digits)),
    ema50: Number(ema50.toFixed(meta.digits)),
    rsi14,
    atr14: Number(atr14.toFixed(meta.digits)),
    volatilityLabel,
    signalStrength,
    minRequiredStrength,
    spreadRating: spreadInfo.rating,
    spreadAllowed: spreadInfo.allowed,
    spreadPoints: spreadInfo.spreadPoints,
    confluenceChecks,
    reason: finalReason,
  };
}
