import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Play,
  Pause,
  OctagonAlert,
  Power,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  Pencil,
  Sliders,
  X,
} from 'lucide-react';
import {
  ALL_EXNESS_PAIRS,
  PAIR_META,
  type AccountSnapshot,
  type BotSettings,
  type OpenPosition,
  type SupportedPair,
  type TradeRecord,
} from '../types/trading';
import { formatPrice } from '../lib/indicators';
import { EM_BOT_HERO_SRC } from './BrandMark';

interface DashboardPageProps {
  account: AccountSnapshot;
  positions: OpenPosition[];
  history: TradeRecord[];
  settings: BotSettings;
  busy: boolean;
  onCommand: (command: 'START' | 'PAUSE' | 'STOP' | 'EMERGENCY_STOP' | 'SYNC' | 'TOGGLE_BOT', enabled?: boolean) => Promise<void>;
  onClosePosition: (id: string) => Promise<void>;
  onOpenDemoOrder: (
    symbol: SupportedPair,
    direction: 'BUY' | 'SELL',
    overrides?: { slPips: number; tpPips: number; autoLotSizing: boolean; fixedLotSize: number; riskPercent: number }
  ) => Promise<void>;
  onModifyPosition: (
    id: string,
    updates: { sl?: number; tp?: number; breakevenActive?: boolean; trailingActive?: boolean }
  ) => Promise<void>;
  onNavigateScanner: () => void;
  onNavigateSettings: () => void;
}

export function DashboardPage({
  account,
  positions,
  history,
  settings,
  busy,
  onCommand,
  onClosePosition,
  onOpenDemoOrder,
  onModifyPosition,
  onNavigateScanner,
  onNavigateSettings,
}: DashboardPageProps) {
  const [confirmEmergency, setConfirmEmergency] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderSymbol, setOrderSymbol] = useState<SupportedPair>(settings.selectedPairs[0] ?? 'XAUUSD');
  const [orderSlPips, setOrderSlPips] = useState(String(settings.autoSlPips));
  const [orderTpPips, setOrderTpPips] = useState(String(settings.autoTpPips));
  const [orderFixedLot, setOrderFixedLot] = useState(String(settings.fixedLotSize));
  const [orderUseAutoLot, setOrderUseAutoLot] = useState(settings.autoLotSizing);

  const [editingPos, setEditingPos] = useState<OpenPosition | null>(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [editBe, setEditBe] = useState(false);
  const [editTrail, setEditTrail] = useState(false);

  const openOrderSheet = () => {
    setOrderSymbol(settings.selectedPairs[0] ?? 'XAUUSD');
    setOrderSlPips(String(settings.autoSlPips));
    setOrderTpPips(String(settings.autoTpPips));
    setOrderFixedLot(String(settings.fixedLotSize));
    setOrderUseAutoLot(settings.autoLotSizing);
    setShowOrderModal(true);
  };

  const openEditSheet = (pos: OpenPosition) => {
    setEditingPos(pos);
    setEditSl(formatPrice(pos.sl, pos.symbol));
    setEditTp(formatPrice(pos.tp, pos.symbol));
    setEditBe(pos.breakevenActive);
    setEditTrail(pos.trailingActive);
  };

  const handleSubmitOrder = async (direction: 'BUY' | 'SELL') => {
    const slPips = Math.max(5, Math.min(500, Number(orderSlPips) || settings.autoSlPips));
    const tpPips = Math.max(5, Math.min(1000, Number(orderTpPips) || settings.autoTpPips));
    const fixedLotSize = Math.max(0.01, Math.min(5, Number(orderFixedLot) || settings.fixedLotSize));
    await onOpenDemoOrder(orderSymbol, direction, {
      slPips,
      tpPips,
      autoLotSizing: orderUseAutoLot,
      fixedLotSize,
      riskPercent: settings.riskPercent,
    });
    setShowOrderModal(false);
  };

  const handleSubmitModify = async () => {
    if (!editingPos) return;
    const slNum = Number(editSl);
    const tpNum = Number(editTp);
    await onModifyPosition(editingPos.id, {
      sl: !Number.isNaN(slNum) && slNum > 0 ? slNum : undefined,
      tp: !Number.isNaN(tpNum) && tpNum > 0 ? tpNum : undefined,
      breakevenActive: editBe,
      trailingActive: editTrail,
    });
    setEditingPos(null);
  };

  const equitySeries = useMemo(() => {
    const ordered = [...history].reverse();
    let running = Math.max(100, account.balance - ordered.reduce((s, t) => s + t.pnl, 0));
    const pts = [{ label: 'Start', equity: Number(running.toFixed(2)) }];
    ordered.forEach((t, idx) => {
      running += t.pnl;
      pts.push({ label: t.symbol || `T${idx + 1}`, equity: Number(running.toFixed(2)) });
    });
    pts.push({ label: 'Now', equity: Number(account.equity.toFixed(2)) });
    return pts;
  }, [account.balance, account.equity, history]);

  const winCount = account.winningTrades;
  const lossCount = account.losingTrades;
  const totalClosed = winCount + lossCount;
  const winRate = totalClosed > 0 ? Math.round((winCount / totalClosed) * 100) : 0;
  const drawdownRatio = Math.max(0, -account.dailyPnlPercent);
  const drawdownPctOfLimit = Math.min(100, (drawdownRatio / Math.max(0.5, settings.maxDailyDrawdownPercent)) * 100);
  const om = settings.language === 'OM';

  return (
    <div className="space-y-6">
      {/* Hero Account & Bot Control Panel */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/20 bg-[#111216]">
        <img
          src={EM_BOT_HERO_SRC}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#09090B]/92 via-[#09090B]/80 to-[#111216]/88"
        />

        <div className="relative z-10 p-5 sm:p-7 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#C2C0BA]">
                <span className={account.mt5Connected ? 'text-emerald-400 font-medium' : 'text-[#E5C158] font-medium'}>
                  {account.mt5Connected ? 'MT5 Live Connected' : 'DEMO MODE · Practice Account'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{account.broker}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{account.accountNumberMasked}</span>
              </div>
              <div className="text-xs text-[#A1A1AA]">Account Balance ({account.currency})</div>
              <div className="text-3xl sm:text-5xl font-bold font-mono-num tracking-tight text-[#F4F1EA]">
                ${account.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs sm:text-sm">
                <span className="text-[#A1A1AA]">
                  Daily P&amp;L:{' '}
                  <strong className={`font-mono-num ${account.dailyPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {account.dailyPnl >= 0 ? '+' : ''}${account.dailyPnl.toFixed(2)} ({account.dailyPnlPercent >= 0 ? '+' : ''}
                    {account.dailyPnlPercent.toFixed(2)}%)
                  </strong>
                </span>
                <span aria-hidden="true" className="text-[#3F3F46]">/</span>
                <span className="text-[#A1A1AA]">
                  State: <strong className="text-[#F4F1EA]">{account.botState.replace('_', ' ')}</strong>
                </span>
              </div>
            </div>

            {/* Master Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCommand('TOGGLE_BOT', !account.botEnabled)}
                className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                  account.botEnabled
                    ? 'bg-[#D4AF37]/20 text-[#F0D57C] border border-[#D4AF37]/45'
                    : 'bg-[#1F222A] text-[#C2C0BA] border border-[#F4F1EA]/[0.1] hover:border-[#D4AF37]/30'
                }`}
              >
                <Power className="w-4 h-4 shrink-0" />
                <span>{account.botEnabled ? 'Bot ON' : 'Bot OFF'}</span>
              </button>

              {account.botState !== 'RUNNING' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onCommand('START')}
                  className="min-h-[46px] px-5 rounded-xl gold-button-surface text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>Start Bot</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onCommand('PAUSE')}
                  className="min-h-[46px] px-5 rounded-xl bg-[#1F222A] border border-[#D4AF37]/40 text-[#E5C158] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#2C303B] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Pause className="w-4 h-4 shrink-0" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmEmergency(true)}
                className="min-h-[46px] px-4 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-sm font-semibold inline-flex items-center gap-2 hover:bg-red-500/25 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <OctagonAlert className="w-4 h-4 shrink-0" />
                <span>Emergency Stop</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void onCommand('SYNC')}
                aria-label="Synchronize account information"
                className="min-h-[46px] min-w-[46px] rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-[#C2C0BA] hover:text-[#E5C158] hover:border-[#D4AF37]/30 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* 4-column core metric strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-5 border-t border-[#F4F1EA]/[0.08]">
            <div>
              <div className="text-xs text-[#A1A1AA]">Equity</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#F4F1EA]">
                ${account.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-[#71717A] font-mono-num">Lev {account.leverage}</div>
            </div>
            <div>
              <div className="text-xs text-[#A1A1AA]">Free Margin</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#F4F1EA]">
                ${account.freeMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-xs text-[#71717A] font-mono-num">
                Used ${account.margin.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#A1A1AA]">Open Trades</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#E5C158]">
                {account.totalOpenTrades} / {settings.maxOpenTrades}
              </div>
              <div className="text-xs text-[#71717A]">Global cap max 10</div>
            </div>
            <div>
              <div className="text-xs text-[#A1A1AA]">Win / Loss</div>
              <div className="mt-1 text-xl font-bold font-mono-num text-[#F4F1EA]">
                <span className="text-emerald-400">{winCount}W</span>
                <span className="text-[#52525B] mx-1.5">/</span>
                <span className="text-red-400">{lossCount}L</span>
              </div>
              <div className="text-xs text-[#71717A] font-mono-num">{winRate}% win rate</div>
            </div>
          </div>
        </div>
      </section>

      {/* Equity Chart & Risk Guard Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold font-display text-[#F4F1EA]">Equity Curve</h2>
              <p className="text-xs text-[#A1A1AA]">
                {account.mt5Connected ? 'Live MT5 equity trajectory' : 'Simulated practice equity trajectory (DEMO MODE)'}
              </p>
            </div>
            <div className="text-right text-xs text-[#A1A1AA] font-mono-num">
              <div>Scan {settings.scanIntervalSeconds}s</div>
              <div className="text-[#E5C158]">{settings.selectedPairs.length} pairs armed</div>
            </div>
          </div>
          <div className="h-56 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={equitySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldEquityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#D4AF37" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(244,241,234,0.06)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#71717A', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={(v: number) => `$${Math.round(v)}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#17191F',
                    border: '1px solid rgba(212,175,55,0.28)',
                    borderRadius: '12px',
                    color: '#F4F1EA',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [`$${Number(value).toFixed(2)}`, 'Equity']}
                />
                <Area type="monotone" dataKey="equity" stroke="#E5C158" strokeWidth={2} fill="url(#goldEquityFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h2 className="text-base font-semibold font-display text-[#F4F1EA]">Protection Status</h2>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A1A1AA]">Daily Drawdown Guard</span>
                <span className="font-mono-num text-[#F4F1EA]">
                  {drawdownRatio.toFixed(2)}% / {settings.maxDailyDrawdownPercent.toFixed(1)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#1F222A] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${drawdownPctOfLimit > 75 ? 'bg-red-500' : 'bg-[#D4AF37]'}`}
                  style={{ width: `${Math.max(4, drawdownPctOfLimit)}%` }}
                />
              </div>
            </div>

            <div className="divide-y divide-[#F4F1EA]/[0.06] text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Lot Sizing</span>
                <span className="font-mono-num text-[#F4F1EA]">
                  {settings.autoLotSizing ? `Auto (${settings.riskPercent}% risk)` : `Fixed ${settings.fixedLotSize.toFixed(2)}`}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Auto TP / SL</span>
                <span className="font-mono-num text-[#F4F1EA]">
                  {settings.autoTpPips} / {settings.autoSlPips} pips
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Breakeven Lock</span>
                <span className={settings.autoBreakeven ? 'text-emerald-400 font-medium' : 'text-[#71717A]'}>
                  {settings.autoBreakeven ? `ON (+${settings.breakevenTriggerPips}p)` : 'OFF'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Trailing Stop</span>
                <span className={settings.trailingStopEnabled ? 'text-emerald-400 font-medium' : 'text-[#71717A]'}>
                  {settings.trailingStopEnabled ? `ON (${settings.trailingStopPips}p)` : 'OFF'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">MT5 Spread Guard</span>
                <span className={settings.spreadFilterEnabled ? 'text-emerald-400 font-medium font-mono-num' : 'text-[#71717A]'}>
                  {settings.spreadFilterEnabled ? `ON · max ${settings.maxSpreadPips.toFixed(1)}p` : 'OFF'}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Confluence Gate</span>
                <span className="text-[#E5C158] font-medium font-mono-num">
                  Min {settings.minSignalStrength}% · EMA 5/9/21
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Per Pair Limit</span>
                <span className="text-[#F4F1EA] font-medium font-mono-num">
                  Up to {settings.maxPositionsPerPair} / pair
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-[#A1A1AA]">Duplicate Guard</span>
                <span className={settings.strategies.duplicateEntryGuard ? 'text-emerald-400 font-medium' : 'text-[#71717A]'}>
                  {settings.strategies.duplicateEntryGuard ? 'Active' : 'Disabled'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onNavigateSettings}
              className="min-h-[44px] rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-[#E5C158] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#1F222A] transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{om ? 'Settings Jijjiiri' : 'Edit Settings'}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateScanner}
              className="min-h-[44px] rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-[#F4F1EA] text-xs font-medium hover:border-[#D4AF37]/30 transition-colors cursor-pointer"
            >
              {om ? 'Scanner Bani' : 'Chart Scanner'}
            </button>
          </div>
        </section>
      </div>

      {/* Active Open Positions */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#F4F1EA]/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold font-display text-[#F4F1EA]">
              {om ? 'Position Banan' : 'Open Positions'}
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              {positions.length} active · Up to {settings.maxPositionsPerPair}/pair · Max {settings.maxOpenTrades} global
            </p>
          </div>
          {!account.mt5Connected && (
            <button
              type="button"
              onClick={openOrderSheet}
              className="min-h-[40px] px-4 rounded-xl gold-button-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer self-start whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{om ? 'Position Haaraa Bani' : 'Open Demo Position'}</span>
            </button>
          )}
        </div>

        {positions.length === 0 ? (
          <div className="p-8 text-center space-y-4">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-[#F4F1EA]">
                {om ? 'Amma position baname hin jiru.' : 'No open positions right now.'}
              </p>
              <p className="text-xs text-[#71717A] max-w-md mx-auto leading-relaxed">
                {om
                  ? 'Bot ON / Start Bot tuquun auto-trading jalqabsiisaa, yookiin armaan gaditti position demo ofiin banaa.'
                  : 'Click Start Bot to let EM BOT open positions automatically on strong signals, or open a practice DEMO position directly below.'}
              </p>
            </div>
            {!account.mt5Connected && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openOrderSheet}
                  className="min-h-[42px] px-5 rounded-xl gold-button-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{om ? 'Position Bani (BUY/SELL)' : 'Open Position Now'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onCommand('START')}
                  className="min-h-[42px] px-5 rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-xs font-semibold text-[#E5C158] hover:bg-[#1F222A] cursor-pointer"
                >
                  {om ? 'Start Bot (Auto)' : 'Start Auto Bot'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F4F1EA]/[0.06] text-xs text-[#71717A]">
                  <th className="py-3 px-5 font-medium">Pair</th>
                  <th className="py-3 px-3 font-medium">Side</th>
                  <th className="py-3 px-3 font-medium text-right">Lots</th>
                  <th className="py-3 px-3 font-medium text-right">Entry</th>
                  <th className="py-3 px-3 font-medium text-right">Current</th>
                  <th className="py-3 px-3 font-medium text-right">SL / TP</th>
                  <th className="py-3 px-3 font-medium text-right">Floating P&amp;L</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1EA]/[0.05] text-sm">
                {positions.map((pos) => (
                  <tr key={pos.id} className="hover:bg-[#17191F]/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#F4F1EA]">{pos.symbol}</div>
                      <div className="text-xs text-[#71717A] font-mono-num">
                        {pos.ticket}
                        {pos.breakevenActive ? ' · BE' : ''}
                        {pos.trailingActive ? ' · Trail' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          pos.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {pos.direction === 'BUY' ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {pos.direction}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#F4F1EA]">{pos.lots.toFixed(2)}</td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#C2C0BA]">
                      {formatPrice(pos.openPrice, pos.symbol)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#F4F1EA]">
                      {formatPrice(pos.currentPrice, pos.symbol)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-xs text-[#A1A1AA]">
                      {formatPrice(pos.sl, pos.symbol)} / {formatPrice(pos.tp, pos.symbol)}
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono-num font-semibold ${
                        pos.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {pos.pnl >= 0 ? '+' : ''}${pos.pnl.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {pos.source !== 'LIVE_MT5' && (
                          <button
                            type="button"
                            onClick={() => openEditSheet(pos)}
                            aria-label={`Edit ${pos.symbol} SL and TP`}
                            className="p-2 rounded-lg bg-[#1F222A] hover:bg-[#D4AF37]/20 hover:text-[#E5C158] text-[#C2C0BA] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || pos.source === 'LIVE_MT5'}
                          onClick={() => void onClosePosition(pos.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#1F222A] hover:bg-red-500/20 hover:text-red-300 text-xs font-medium text-[#C2C0BA] transition-colors cursor-pointer disabled:opacity-40"
                        >
                          Close
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Open Demo Position Sheet */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-[#D4AF37]/30 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
                  {om ? 'Position DEMO Bani' : 'Open Demo Position'}
                </h3>
                <p className="text-xs text-[#A1A1AA]">Practice trade · Uses live simulated M1 quotes</p>
              </div>
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                aria-label="Close order sheet"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F1EA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA] block">Trading Pair</label>
                <select
                  value={orderSymbol}
                  onChange={(e) => setOrderSymbol(e.target.value as SupportedPair)}
                  className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3.5 text-sm text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                >
                  {ALL_EXNESS_PAIRS.map((sym) => (
                    <option key={sym} value={sym}>
                      {sym} — {PAIR_META[sym].name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A1A1AA]">Lot Mode</span>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.07]">
                  <button
                    type="button"
                    onClick={() => setOrderUseAutoLot(true)}
                    className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                      orderUseAutoLot ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    Auto ({settings.riskPercent}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderUseAutoLot(false)}
                    className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                      !orderUseAutoLot ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    Fixed Lot
                  </button>
                </div>
              </div>

              {!orderUseAutoLot && (
                <div className="space-y-1.5">
                  <label className="text-xs text-[#A1A1AA] block">Fixed Lot Size</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step={0.01}
                    min={0.01}
                    max={5}
                    value={orderFixedLot}
                    onChange={(e) => setOrderFixedLot(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3.5 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-[#A1A1AA] block">Stop Loss (pips)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={500}
                    value={orderSlPips}
                    onChange={(e) => setOrderSlPips(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3.5 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[#A1A1AA] block">Take Profit (pips)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={1000}
                    value={orderTpPips}
                    onChange={(e) => setOrderTpPips(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3.5 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleSubmitOrder('BUY')}
                className="min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white cursor-pointer"
              >
                BUY {orderSymbol}
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitOrder('SELL')}
                className="min-h-[48px] rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
              >
                SELL {orderSymbol}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Open Position SL/TP Modal */}
      {editingPos && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#111216] border border-[#D4AF37]/30 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
                  Edit {editingPos.symbol} ({editingPos.direction})
                </h3>
                <p className="text-xs text-[#A1A1AA] font-mono-num">
                  Entry {formatPrice(editingPos.openPrice, editingPos.symbol)} · {editingPos.lots.toFixed(2)} lots
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                aria-label="Close edit sheet"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F1EA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA] block">Stop Loss Price</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={editSl}
                  onChange={(e) => setEditSl(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#A1A1AA] block">Take Profit Price</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={editTp}
                  onChange={(e) => setEditTp(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between cursor-pointer py-1">
                <span className="text-[#C2C0BA]">Lock Breakeven (move SL to entry)</span>
                <input
                  type="checkbox"
                  checked={editBe}
                  onChange={(e) => {
                    setEditBe(e.target.checked);
                    if (e.target.checked) setEditSl(formatPrice(editingPos.openPrice, editingPos.symbol));
                  }}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer py-1">
                <span className="text-[#C2C0BA]">Trailing Stop Active</span>
                <input
                  type="checkbox"
                  checked={editTrail}
                  onChange={(e) => setEditTrail(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEditingPos(null)}
                className="min-h-[44px] rounded-xl bg-[#1F222A] text-sm font-medium text-[#F4F1EA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitModify()}
                className="min-h-[44px] rounded-xl gold-button-surface text-sm font-semibold cursor-pointer"
              >
                Update Trade
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Emergency Stop Confirmation Modal */}
      {confirmEmergency && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#111216] border border-red-500/40 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-red-400">
                <OctagonAlert className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
                  Confirm Emergency Stop
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmEmergency(false)}
                aria-label="Cancel emergency stop"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F1EA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              This will immediately halt EM BOT trading execution
              {account.mt5Connected
                ? ' and queue a close-all command for your connected MT5 Expert Advisor.'
                : ` and close all ${positions.length} open DEMO MODE practice position${positions.length === 1 ? '' : 's'}.`}
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmEmergency(false)}
                className="min-h-[44px] rounded-xl bg-[#1F222A] text-sm font-medium text-[#F4F1EA] hover:bg-[#2C303B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEmergency(false);
                  void onCommand('EMERGENCY_STOP');
                }}
                className="min-h-[44px] rounded-xl bg-red-600 text-sm font-semibold text-white hover:bg-red-500 cursor-pointer"
              >
                Stop All Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
