import { useState, useMemo, useRef, type PointerEvent } from 'react';
import {
  RefreshCw,
  Pause,
  Play,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ScanLine,
} from 'lucide-react';
import type {
  AccountSnapshot,
  BotSettings,
  CandlePoint,
  MarketScanResult,
  OpenPosition,
  SupportedPair,
} from '../types/trading';
import { PAIR_META } from '../types/trading';
import { formatPrice } from '../lib/indicators';

interface ScannerPageProps {
  account: AccountSnapshot;
  positions: OpenPosition[];
  scans: MarketScanResult[];
  lastScannedAt: string | null;
  secondsToNextScan: number;
  scannerPaused: boolean;
  scanning: boolean;
  settings: BotSettings;
  onScanNow: () => Promise<void>;
  onTogglePause: () => void;
  onPlaceDemoOrder: (symbol: SupportedPair, direction: 'BUY' | 'SELL') => Promise<void>;
}

export function ScannerPage({
  account,
  positions,
  scans,
  lastScannedAt,
  secondsToNextScan,
  scannerPaused,
  scanning,
  settings,
  onScanNow,
  onTogglePause,
  onPlaceDemoOrder,
}: ScannerPageProps) {
  const [selectedSymbol, setSelectedSymbol] = useState<SupportedPair>(scans[0]?.symbol ?? 'XAUUSD');
  const [signalFilter, setSignalFilter] = useState<'ALL' | 'BUY' | 'SELL' | 'HOLD'>('ALL');
  const [ordering, setOrdering] = useState(false);

  const filteredScans = useMemo(() => {
    if (signalFilter === 'ALL') return scans;
    return scans.filter((s) => s.signal === signalFilter);
  }, [scans, signalFilter]);

  const activeScan =
    scans.find((s) => s.symbol === selectedSymbol) ?? scans[0] ?? null;

  const buyCount = scans.filter((s) => s.signal === 'BUY').length;
  const sellCount = scans.filter((s) => s.signal === 'SELL').length;
  const openCountByPair = useMemo(() => {
    const map = new Map<SupportedPair, number>();
    for (const p of positions) {
      map.set(p.symbol, (map.get(p.symbol) ?? 0) + 1);
    }
    return map;
  }, [positions]);

  const scanProgressPct = scannerPaused
    ? 0
    : Math.min(
        100,
        Math.max(
          0,
          ((settings.scanIntervalSeconds - secondsToNextScan) / Math.max(1, settings.scanIntervalSeconds)) * 100
        )
      );

  const handleOrder = async (symbol: SupportedPair, direction: 'BUY' | 'SELL') => {
    setOrdering(true);
    try {
      await onPlaceDemoOrder(symbol, direction);
    } finally {
      setOrdering(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Scanner Control Strip with live countdown progress bar */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] overflow-hidden">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold font-display text-[#F4F1EA]">Market Chart Scanner</h2>
              {scanning && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
                  <ScanLine className="w-3.5 h-3.5 animate-pulse" />
                  <span>Scanning M1...</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#A1A1AA]">
              <span className="font-mono-num text-[#E5C158]">
                {scanning
                  ? `Scanning ${scans.length} pairs now`
                  : scannerPaused
                  ? 'Paused'
                  : `Next scan in ${secondsToNextScan}s`}
              </span>
              <span aria-hidden="true">·</span>
              <span>EMA 5 / 9 / 21</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-mono-num">{buyCount} BUY</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-400 font-mono-num">{sellCount} SELL</span>
              {lastScannedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    Updated {new Date(lastScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePause}
              className="min-h-[42px] px-4 rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-xs font-medium text-[#F4F1EA] inline-flex items-center gap-2 hover:border-[#D4AF37]/30 cursor-pointer whitespace-nowrap"
            >
              {scannerPaused ? <Play className="w-3.5 h-3.5 text-[#E5C158]" /> : <Pause className="w-3.5 h-3.5 text-[#E5C158]" />}
              <span>{scannerPaused ? 'Resume Auto' : 'Pause Auto'}</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void onScanNow()}
              className="min-h-[42px] px-4 rounded-xl gold-button-surface text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning...' : 'Scan Now'}</span>
            </button>
          </div>
        </div>
        {/* Visible live scan progress strip */}
        <div className="h-1 w-full bg-[#1F222A] relative overflow-hidden">
          {scanning ? (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#E5C158] to-transparent animate-em-scan-sweep" />
          ) : (
            <div
              className="h-full bg-gradient-to-r from-[#B38F24] to-[#E5C158] transition-all duration-1000 ease-linear"
              style={{ width: `${scanProgressPct}%` }}
            />
          )}
        </div>
      </section>

      {/* Active Pair Deep-Dive Candlestick Chart */}
      {activeScan && (
        <section className="rounded-2xl border border-[#D4AF37]/20 bg-[#111216] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-baseline gap-3">
                <h3 className="text-2xl font-bold font-display text-[#F4F1EA]">{activeScan.symbol}</h3>
                <span className="text-xs text-[#A1A1AA]">{PAIR_META[activeScan.symbol].name} · M1</span>
                <span
                  className={`text-sm font-semibold inline-flex items-center gap-1 ${
                    activeScan.signal === 'BUY'
                      ? 'text-emerald-400'
                      : activeScan.signal === 'SELL'
                      ? 'text-red-400'
                      : 'text-[#E5C158]'
                  }`}
                >
                  {activeScan.signal === 'BUY' && <ArrowUpRight className="w-4 h-4" />}
                  {activeScan.signal === 'SELL' && <ArrowDownRight className="w-4 h-4" />}
                  {activeScan.signal === 'HOLD' && <Minus className="w-4 h-4" />}
                  {activeScan.signal}
                </span>
                <span className="text-xs font-mono-num text-[#A1A1AA]">
                  Open {openCountByPair.get(activeScan.symbol) ?? 0}/{settings.maxPositionsPerPair}
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA]">{activeScan.reason}</p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-xs text-[#71717A]">Bid / Ask</div>
                <div className="font-mono-num text-base font-semibold text-[#F4F1EA]">
                  {formatPrice(activeScan.bid, activeScan.symbol)}{' '}
                  <span className="text-[#52525B]">/</span>{' '}
                  {formatPrice(activeScan.ask, activeScan.symbol)}
                </div>
                <div className="text-xs font-mono-num flex items-center gap-1.5">
                  <span className="text-[#A1A1AA]">
                    Spread {(activeScan.ask - activeScan.bid).toFixed(PAIR_META[activeScan.symbol].digits)} · {activeScan.spreadPips.toFixed(1)}p ({activeScan.spreadPoints ?? 0} pts)
                  </span>
                  <span
                    className={`font-semibold ${
                      activeScan.spreadRating === 'EXCELLENT'
                        ? 'text-emerald-400'
                        : activeScan.spreadRating === 'GOOD'
                        ? 'text-[#E5C158]'
                        : activeScan.spreadRating === 'WIDE'
                        ? 'text-amber-400'
                        : 'text-red-400'
                    }`}
                  >
                    {activeScan.spreadRating}
                  </span>
                </div>
              </div>

              {!account.mt5Connected && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={ordering}
                    onClick={() => void handleOrder(activeScan.symbol, 'BUY')}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Demo BUY
                  </button>
                  <button
                    type="button"
                    disabled={ordering}
                    onClick={() => void handleOrder(activeScan.symbol, 'SELL')}
                    className="min-h-[42px] px-4 rounded-xl bg-red-600/90 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Demo SELL
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Inline EMA Ribbon Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-num text-[#A1A1AA]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] bg-[#F5D061] inline-block rounded-full" />
              <span className="text-[#F5D061]">EMA 5</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] bg-[#38BDF8] inline-block rounded-full" />
              <span className="text-[#38BDF8]">EMA 9</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] bg-[#C084FC] inline-block rounded-full" />
              <span className="text-[#C084FC]">EMA 21</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] border-t border-dashed border-[#94A3B8] inline-block" />
              <span className="text-[#94A3B8]">EMA 50</span>
            </span>
            <span className="text-[#52525B] hidden sm:inline">·</span>
            <span className="text-[#71717A] hidden sm:inline">Tap or hover candles to inspect OHLC</span>
          </div>

          {/* True OHLC Candlestick + EMA 5 / 9 / 21 / 50 Chart */}
          <CandlestickChart
            symbol={activeScan.symbol}
            candles={activeScan.candles}
            scanning={scanning}
          />

          {/* Indicator Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4 pt-4 border-t border-[#F4F1EA]/[0.07] text-xs">
            <div>
              <div className="text-[#71717A]">M1 / Macro</div>
              <div className="mt-0.5 font-semibold text-[#F4F1EA]">
                {activeScan.trend} <span className="text-[#52525B]">/</span>{' '}
                <span className="text-purple-300">{activeScan.macroTrend}</span>
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">EMA 5</div>
              <div className="mt-0.5 font-mono-num font-semibold text-[#F5D061]">
                {formatPrice(activeScan.ema5 ?? activeScan.ema9, activeScan.symbol)}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">EMA 9</div>
              <div className="mt-0.5 font-mono-num font-semibold text-[#38BDF8]">
                {formatPrice(activeScan.ema9, activeScan.symbol)}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">EMA 21</div>
              <div className="mt-0.5 font-mono-num font-semibold text-[#C084FC]">
                {formatPrice(activeScan.ema21, activeScan.symbol)}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">EMA 50</div>
              <div className="mt-0.5 font-mono-num font-semibold text-[#94A3B8]">
                {formatPrice(activeScan.ema50 ?? activeScan.ema21, activeScan.symbol)}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">RSI (14)</div>
              <div
                className={`mt-0.5 font-mono-num font-semibold ${
                  activeScan.rsi14 > 72 ? 'text-red-400' : activeScan.rsi14 < 28 ? 'text-emerald-400' : 'text-[#F4F1EA]'
                }`}
              >
                {activeScan.rsi14.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">ATR (14)</div>
              <div className="mt-0.5 font-mono-num font-semibold text-[#F4F1EA]">
                {formatPrice(activeScan.atr14, activeScan.symbol)} · {activeScan.volatilityLabel}
              </div>
            </div>
            <div>
              <div className="text-[#71717A]">Confluence</div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-[#1F222A] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      activeScan.signalStrength >= (activeScan.minRequiredStrength ?? settings.minSignalStrength)
                        ? 'bg-emerald-400'
                        : 'bg-[#E5C158]'
                    }`}
                    style={{ width: `${activeScan.signalStrength}%` }}
                  />
                </div>
                <span className="font-mono-num font-semibold text-[#F4F1EA]">
                  {activeScan.signalStrength}%
                </span>
              </div>
            </div>
          </div>

          {activeScan.confluenceChecks && activeScan.confluenceChecks.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[#F4F1EA]/[0.05] text-[11px] text-[#A1A1AA]">
              <span className="text-[#71717A]">Checks:</span>
              {activeScan.confluenceChecks.map((chk, idx) => (
                <span
                  key={chk}
                  className={
                    chk.includes('PASS') || chk.includes('Aligned')
                      ? 'text-emerald-400'
                      : chk.includes('BLOCKED') || chk.includes('Counter') || chk.includes('Stretched') || chk.includes('Chop')
                      ? 'text-red-400'
                      : 'text-[#C2C0BA]'
                  }
                >
                  {idx > 0 && <span className="text-[#3F3F46] mr-3">·</span>}
                  {chk}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Filter Bar + Pair Table */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#F4F1EA]/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold font-display text-[#F4F1EA]">Exness Pairs Watchlist</h3>
            <p className="text-xs text-[#71717A]">
              {account.mt5Connected
                ? 'Live quotes received from MT5 Expert Advisor'
                : `DEMO MODE · EMA 5/9/21 ribbon · Up to ${settings.maxPositionsPerPair} positions/pair · Min Gate ${settings.minSignalStrength}%`}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.07] self-start">
            {(['ALL', 'BUY', 'SELL', 'HOLD'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSignalFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  signalFilter === f ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA] hover:text-[#F4F1EA]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#F4F1EA]/[0.05]">
          {filteredScans.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#71717A]">
              No trading pairs currently match the {signalFilter} filter.
            </div>
          ) : (
            filteredScans.map((row) => {
              const isSelected = activeScan?.symbol === row.symbol;
              const pairOpen = openCountByPair.get(row.symbol) ?? 0;
              return (
                <button
                  key={row.symbol}
                  type="button"
                  onClick={() => setSelectedSymbol(row.symbol)}
                  className={`relative w-full text-left px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors cursor-pointer overflow-hidden ${
                    isSelected ? 'bg-[#D4AF37]/[0.06]' : 'hover:bg-[#17191F]/70'
                  }`}
                >
                  {scanning && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#D4AF37]/[0.08] to-transparent animate-em-scan-sweep"
                    />
                  )}
                  <div className="relative flex items-center justify-between sm:justify-start gap-4 min-w-[200px]">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#F4F1EA]">{row.symbol}</span>
                        <span className="text-[11px] font-mono-num text-[#71717A]">
                          {pairOpen}/{settings.maxPositionsPerPair}
                        </span>
                      </div>
                      <div className="text-xs text-[#71717A]">
                        {PAIR_META[row.symbol].category} · {scanning ? 'Scanning M1...' : row.ribbonAligned ? 'Ribbon aligned' : 'Scanning M1'}
                      </div>
                    </div>
                    <div className="sm:hidden text-right">
                      <div className="font-mono-num text-sm font-semibold text-[#F4F1EA]">
                        {formatPrice(row.bid, row.symbol)}
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          row.signal === 'BUY'
                            ? 'text-emerald-400'
                            : row.signal === 'SELL'
                            ? 'text-red-400'
                            : 'text-[#E5C158]'
                        }`}
                      >
                        {row.signal} · {row.signalStrength}%
                      </div>
                    </div>
                  </div>

                  <div className="relative grid grid-cols-4 sm:flex sm:items-center gap-4 sm:gap-7 text-xs">
                    <div className="hidden sm:block text-right">
                      <div className="text-[#71717A]">Bid Price</div>
                      <div className="font-mono-num text-sm font-semibold text-[#F4F1EA]">
                        {formatPrice(row.bid, row.symbol)}
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[#71717A]">Spread</div>
                      <div
                        className={`font-mono-num font-medium ${
                          row.spreadRating === 'EXCELLENT'
                            ? 'text-emerald-400'
                            : row.spreadRating === 'GOOD'
                            ? 'text-[#E5C158]'
                            : row.spreadRating === 'WIDE'
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        {row.spreadPips.toFixed(1)}p · {row.spreadRating}
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[#71717A]">Trend</div>
                      <div className="font-medium text-[#C2C0BA]">{row.trend}</div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[#71717A]">RSI 14</div>
                      <div className="font-mono-num text-[#F4F1EA]">{row.rsi14.toFixed(1)}</div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[#71717A]">ATR</div>
                      <div className="font-mono-num text-[#F4F1EA]">{row.volatilityLabel}</div>
                    </div>
                    <div className="hidden sm:block text-right min-w-[78px]">
                      <div className="text-[#71717A]">Signal</div>
                      <div
                        className={`font-semibold ${
                          row.signal === 'BUY'
                            ? 'text-emerald-400'
                            : row.signal === 'SELL'
                            ? 'text-red-400'
                            : 'text-[#E5C158]'
                        }`}
                      >
                        {row.signal} {row.signalStrength}%
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

function CandlestickChart({
  symbol,
  candles,
  scanning,
}: {
  symbol: SupportedPair;
  candles: CandlePoint[];
  scanning: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 920;
  const height = 290;
  const padTop = 18;
  const padBottom = 26;
  const padLeft = 10;
  const padRight = 76;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minPrice, maxPrice, priceRange } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const c of candles) {
      min = Math.min(min, c.low, c.ema5 ?? c.ema9, c.ema9, c.ema21, c.ema50 ?? c.ema21);
      max = Math.max(max, c.high, c.ema5 ?? c.ema9, c.ema9, c.ema21, c.ema50 ?? c.ema21);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { minPrice: 0, maxPrice: 1, priceRange: 1 };
    }
    const pad = Math.max((max - min) * 0.08, PAIR_META[symbol].pipSize * 2);
    return { minPrice: min - pad, maxPrice: max + pad, priceRange: max - min + pad * 2 };
  }, [candles, symbol]);

  const toY = (val: number) => padTop + ((maxPrice - val) / Math.max(priceRange, 1e-8)) * plotH;
  const stepX = plotW / Math.max(candles.length, 1);
  const candleBodyW = Math.max(4, Math.min(13, stepX * 0.62));

  const buildPath = (getter: (c: CandlePoint) => number) =>
    candles
      .map((c, idx) => {
        const x = padLeft + idx * stepX + stepX / 2;
        const y = toY(getter(c));
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const ema5Path = useMemo(() => buildPath((c) => c.ema5 ?? c.ema9), [candles, minPrice, maxPrice]);
  const ema9Path = useMemo(() => buildPath((c) => c.ema9), [candles, minPrice, maxPrice]);
  const ema21Path = useMemo(() => buildPath((c) => c.ema21), [candles, minPrice, maxPrice]);
  const ema50Path = useMemo(() => buildPath((c) => c.ema50 ?? c.ema21), [candles, minPrice, maxPrice]);

  const latest = candles[candles.length - 1];
  const inspected = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : latest;
  const yTicks = Array.from({ length: 5 }, (_, idx) => maxPrice - (priceRange / 4) * idx);
  const xTickStep = Math.max(1, Math.floor(candles.length / 5));

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || candles.length === 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width - padLeft;
    const idx = Math.floor(relX / stepX);
    if (idx >= 0 && idx < candles.length) {
      setHoverIdx(idx);
    } else {
      setHoverIdx(null);
    }
  };

  return (
    <div className="relative rounded-xl border border-[#F4F1EA]/[0.07] bg-[#0B0C10] overflow-hidden select-none">
      {/* Live OHLC readout bar */}
      {inspected && (
        <div className="px-3.5 py-2 border-b border-[#F4F1EA]/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[#71717A]">{inspected.time}</span>
            <span>
              <span className="text-[#71717A]">O </span>
              <span className="text-[#F4F1EA]">{formatPrice(inspected.open, symbol)}</span>
            </span>
            <span>
              <span className="text-[#71717A]">H </span>
              <span className="text-emerald-400">{formatPrice(inspected.high, symbol)}</span>
            </span>
            <span>
              <span className="text-[#71717A]">L </span>
              <span className="text-red-400">{formatPrice(inspected.low, symbol)}</span>
            </span>
            <span>
              <span className="text-[#71717A]">C </span>
              <span className={inspected.close >= inspected.open ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                {formatPrice(inspected.close, symbol)}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-[10px]">
            <span className="text-[#F5D061]">E5 {formatPrice(inspected.ema5 ?? inspected.ema9, symbol)}</span>
            <span className="text-[#38BDF8]">E9 {formatPrice(inspected.ema9, symbol)}</span>
            <span className="text-[#C084FC]">E21 {formatPrice(inspected.ema21, symbol)}</span>
          </div>
        </div>
      )}

      {/* Active scanning overlay beam */}
      {scanning && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[#E5C158]/20 to-transparent animate-em-scan-sweep" />
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-[#09090B]/85 border border-[#D4AF37]/40 px-2.5 py-1 text-[11px] font-medium text-[#E5C158]">
            <ScanLine className="w-3.5 h-3.5 animate-pulse" />
            <span>Scanning candles &amp; EMA 5/9/21...</span>
          </div>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[250px] sm:h-[300px] block touch-pan-y cursor-crosshair"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIdx(null)}
        role="img"
        aria-label={`${symbol} M1 candlestick chart with EMA 5, EMA 9, EMA 21, and EMA 50`}
      >
        {/* Horizontal Grid & Right Price Axis */}
        {yTicks.map((tick, idx) => {
          const y = toY(tick);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="rgba(244,241,234,0.06)"
                strokeDasharray="3 4"
              />
              <text
                x={width - padRight + 8}
                y={y + 4}
                fill="#71717A"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatPrice(tick, symbol)}
              </text>
            </g>
          );
        })}

        {/* Vertical Time Ticks */}
        {candles.map((c, idx) => {
          if (idx % xTickStep !== 0 && idx !== candles.length - 1) return null;
          const x = padLeft + idx * stepX + stepX / 2;
          return (
            <g key={`t-${idx}`}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={height - padBottom}
                stroke="rgba(244,241,234,0.035)"
              />
              <text
                x={x}
                y={height - 8}
                fill="#71717A"
                fontSize="10"
                textAnchor="middle"
                fontFamily="JetBrains Mono, monospace"
              >
                {c.time}
              </text>
            </g>
          );
        })}

        {/* Crosshair vertical highlight */}
        {hoverIdx !== null && candles[hoverIdx] && (
          <line
            x1={padLeft + hoverIdx * stepX + stepX / 2}
            y1={padTop}
            x2={padLeft + hoverIdx * stepX + stepX / 2}
            y2={height - padBottom}
            stroke="rgba(229,193,88,0.4)"
            strokeDasharray="2 3"
          />
        )}

        {/* OHLC Candlesticks */}
        {candles.map((c, idx) => {
          const cx = padLeft + idx * stepX + stepX / 2;
          const bullish = c.close >= c.open;
          const color = bullish ? '#10B981' : '#EF4444';
          const highY = toY(c.high);
          const lowY = toY(c.low);
          const openY = toY(c.open);
          const closeY = toY(c.close);
          const bodyTop = Math.min(openY, closeY);
          const bodyH = Math.max(2, Math.abs(closeY - openY));
          return (
            <g key={`c-${idx}`} opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.65}>
              <line x1={cx} y1={highY} x2={cx} y2={lowY} stroke={color} strokeWidth={1.35} />
              <rect
                x={cx - candleBodyW / 2}
                y={bodyTop}
                width={candleBodyW}
                height={bodyH}
                rx={1.2}
                fill={bullish ? color : '#EF4444'}
                stroke={color}
                strokeWidth={0.5}
              />
            </g>
          );
        })}

        {/* EMA 50 Dashed Macro Line */}
        <path d={ema50Path} fill="none" stroke="#94A3B8" strokeWidth={1.3} strokeDasharray="5 3" />
        {/* EMA 21 Slow Ribbon */}
        <path d={ema21Path} fill="none" stroke="#C084FC" strokeWidth={1.7} />
        {/* EMA 9 Mid Ribbon */}
        <path d={ema9Path} fill="none" stroke="#38BDF8" strokeWidth={1.7} />
        {/* EMA 5 Fast Trigger Ribbon */}
        <path d={ema5Path} fill="none" stroke="#F5D061" strokeWidth={1.85} />

        {/* Live Price Horizontal Line + Tag */}
        {latest && (
          <g>
            <line
              x1={padLeft}
              y1={toY(latest.close)}
              x2={width - padRight}
              y2={toY(latest.close)}
              stroke={latest.close >= latest.open ? '#10B981' : '#EF4444'}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.75}
            />
            <rect
              x={width - padRight + 2}
              y={toY(latest.close) - 9}
              width={padRight - 6}
              height={18}
              rx={4}
              fill={latest.close >= latest.open ? '#10B981' : '#EF4444'}
            />
            <text
              x={width - padRight + (padRight - 2) / 2}
              y={toY(latest.close) + 3.5}
              fill="#09090B"
              fontSize="10.5"
              fontWeight="700"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatPrice(latest.close, symbol)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
