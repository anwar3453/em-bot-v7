import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { Download, Search, CloudUpload } from 'lucide-react';
import type { TradeRecord } from '../types/trading';
import { formatPrice } from '../lib/indicators';

interface HistoryPageProps {
  history: TradeRecord[];
  isVerifiedUser: boolean;
  onSyncHistoryToCloud: () => Promise<void>;
  cloudSyncing: boolean;
}

type PeriodFilter = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ALL';

export function HistoryPage({
  history,
  isVerifiedUser,
  onSyncHistoryToCloud,
  cloudSyncing,
}: HistoryPageProps) {
  const [period, setPeriod] = useState<PeriodFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');

  const periodFiltered = useMemo(() => {
    const now = Date.now();
    return history.filter((t) => {
      if (period === 'ALL') return true;
      const ageMs = now - new Date(t.closedAt).getTime();
      if (period === 'DAILY') return ageMs <= 24 * 3_600_000;
      if (period === 'WEEKLY') return ageMs <= 7 * 24 * 3_600_000;
      return ageMs <= 30 * 24 * 3_600_000;
    });
  }, [history, period]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodFiltered.filter((t) => {
      if (sideFilter !== 'ALL' && t.direction !== sideFilter) return false;
      if (outcomeFilter === 'WIN' && t.pnl <= 0) return false;
      if (outcomeFilter === 'LOSS' && t.pnl > 0) return false;
      if (q) {
        return (
          t.symbol.toLowerCase().includes(q) ||
          t.ticket.toLowerCase().includes(q) ||
          t.strategy.toLowerCase().includes(q) ||
          t.closeReason.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [periodFiltered, searchQuery, sideFilter, outcomeFilter]);

  const stats = useMemo(() => {
    const totalProfit = periodFiltered.reduce((s, t) => s + t.pnl, 0);
    const wins = periodFiltered.filter((t) => t.pnl > 0);
    const losses = periodFiltered.filter((t) => t.pnl <= 0);
    const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
    const winRate = periodFiltered.length > 0 ? (wins.length / periodFiltered.length) * 100 : 0;
    const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;
    return {
      totalProfit: Number(totalProfit.toFixed(2)),
      winCount: wins.length,
      lossCount: losses.length,
      winRate: Number(winRate.toFixed(1)),
      profitFactor: Number(profitFactor.toFixed(2)),
      count: periodFiltered.length,
    };
  }, [periodFiltered]);

  const chartData = useMemo(() => {
    return [...filtered]
      .slice(0, 14)
      .reverse()
      .map((t) => ({ label: t.symbol, pnl: t.pnl, ticket: t.ticket }));
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = ['Ticket', 'Symbol', 'Direction', 'Lots', 'Entry', 'Exit', 'PnL', 'Pips', 'OpenedAt', 'ClosedAt', 'Strategy', 'Source', 'CloseReason'];
    const rows = filtered.map((t) =>
      [t.ticket, t.symbol, t.direction, t.lots, t.entryPrice, t.exitPrice, t.pnl, t.pips, t.openedAt, t.closedAt, `"${t.strategy}"`, t.source, t.closeReason].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `em-bot-history-${period.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Period Selector & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111216] border border-[#F4F1EA]/[0.07] self-start">
          {(['DAILY', 'WEEKLY', 'MONTHLY', 'ALL'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                period === p ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA] hover:text-[#F4F1EA]'
              }`}
            >
              {p === 'ALL' ? 'All Time' : p.charAt(0) + p.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isVerifiedUser && (
            <button
              type="button"
              disabled={cloudSyncing || history.length === 0}
              onClick={() => void onSyncHistoryToCloud()}
              className="min-h-[40px] px-4 rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-xs font-medium text-[#E5C158] inline-flex items-center gap-2 hover:bg-[#1F222A] cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{cloudSyncing ? 'Saving...' : 'Sync to Cloud'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-xs font-medium text-[#F4F1EA] inline-flex items-center gap-2 hover:border-[#D4AF37]/35 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5">
          <div className="text-xs text-[#A1A1AA]">Total Net Profit</div>
          <div
            className={`mt-1.5 text-2xl font-bold font-mono-num ${
              stats.totalProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {stats.totalProfit >= 0 ? '+' : ''}${stats.totalProfit.toFixed(2)}
          </div>
          <div className="text-xs text-[#71717A] font-mono-num">{stats.count} closed trades</div>
        </div>
        <div className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5">
          <div className="text-xs text-[#A1A1AA]">Win Rate</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#E5C158]">{stats.winRate}%</div>
          <div className="text-xs text-[#71717A] font-mono-num">
            {stats.winCount} won / {stats.lossCount} lost
          </div>
        </div>
        <div className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5">
          <div className="text-xs text-[#A1A1AA]">Profit Factor</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#F4F1EA]">{stats.profitFactor}</div>
          <div className="text-xs text-[#71717A]">Gross win / gross loss</div>
        </div>
        <div className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5">
          <div className="text-xs text-[#A1A1AA]">Best Filter</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#F4F1EA]">{filtered.length}</div>
          <div className="text-xs text-[#71717A]">Matching records shown</div>
        </div>
      </div>

      {/* Profit / Loss Bar Chart */}
      {chartData.length > 0 && (
        <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-3">
          <h3 className="text-base font-semibold font-display text-[#F4F1EA]">Recent Trade Outcomes</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(244,241,234,0.06)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#71717A', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  tickFormatter={(v: number) => `$${v}`}
                />
                <ReferenceLine y={0} stroke="rgba(244,241,234,0.2)" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#17191F',
                    border: '1px solid rgba(212,175,55,0.28)',
                    borderRadius: '12px',
                    color: '#F4F1EA',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => [`$${Number(value).toFixed(2)}`, 'P&L']}
                />
                <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.ticket} fill={entry.pnl >= 0 ? '#10B981' : '#EF4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Search, Filters & Records Table */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F4F1EA]/[0.06] flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pair, ticket, strategy, or exit reason..."
              className="w-full min-h-[42px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.09] pl-10 pr-4 text-sm text-[#F4F1EA] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.07]">
              {(['ALL', 'BUY', 'SELL'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSideFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    sideFilter === s ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.07]">
              {(['ALL', 'WIN', 'LOSS'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOutcomeFilter(o)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    outcomeFilter === o ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#71717A]">
            No trade records match your selected period or search query.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F4F1EA]/[0.06] text-xs text-[#71717A]">
                  <th className="py-3 px-5 font-medium">Pair / Ticket</th>
                  <th className="py-3 px-3 font-medium">Side</th>
                  <th className="py-3 px-3 font-medium text-right">Lots</th>
                  <th className="py-3 px-3 font-medium text-right">Entry</th>
                  <th className="py-3 px-3 font-medium text-right">Exit</th>
                  <th className="py-3 px-3 font-medium">Opened / Closed</th>
                  <th className="py-3 px-3 font-medium">Strategy</th>
                  <th className="py-3 px-5 font-medium text-right">P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F1EA]/[0.05] text-sm">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-[#17191F]/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#F4F1EA]">{t.symbol}</div>
                      <div className="text-xs text-[#71717A] font-mono-num">
                        {t.ticket} · {t.source === 'LIVE_MT5' ? 'MT5' : 'DEMO'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`text-xs font-semibold ${
                          t.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {t.direction}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#F4F1EA]">{t.lots.toFixed(2)}</td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#C2C0BA]">
                      {formatPrice(t.entryPrice, t.symbol)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono-num text-[#F4F1EA]">
                      {formatPrice(t.exitPrice, t.symbol)}
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#A1A1AA] font-mono-num whitespace-nowrap">
                      <div>{new Date(t.openedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                      <div className="text-[#71717A]">{new Date(t.closedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[#C2C0BA]">
                      <div>{t.strategy}</div>
                      <div className="text-[#71717A]">{t.closeReason.replace('_', ' ')}</div>
                    </td>
                    <td
                      className={`py-3.5 px-5 text-right font-mono-num font-semibold whitespace-nowrap ${
                        t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      <div>{t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}</div>
                      <div className="text-xs font-normal text-[#71717A]">
                        {t.pips >= 0 ? '+' : ''}{t.pips} pips
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
