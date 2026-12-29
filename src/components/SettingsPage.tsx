import { useState, useEffect } from 'react';
import type { User } from 'firebase/auth';
import { Check, LogOut, MailCheck, RotateCcw, Save } from 'lucide-react';
import {
  ALL_EXNESS_PAIRS,
  DEFAULT_BOT_SETTINGS,
  PAIR_META,
  type BotSettings,
  type SupportedPair,
} from '../types/trading';
import { sendEmailVerification } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';
import { TRADER_AVATAR_SRC } from './BrandMark';

interface SettingsPageProps {
  settings: BotSettings;
  user: User | null;
  saving: boolean;
  onChange: (next: BotSettings) => void;
  onSave: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenAuth: () => void;
}

export function SettingsPage({
  settings,
  user,
  saving,
  onChange,
  onSave,
  onSignOut,
  onOpenAuth,
}: SettingsPageProps) {
  const [savedToast, setSavedToast] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const togglePair = (pair: SupportedPair) => {
    const exists = settings.selectedPairs.includes(pair);
    if (exists && settings.selectedPairs.length <= 1) return;
    const nextPairs = exists
      ? settings.selectedPairs.filter((p) => p !== pair)
      : [...settings.selectedPairs, pair].slice(0, 10);
    onChange({ ...settings, selectedPairs: nextPairs });
  };

  const handleSave = async () => {
    await onSave();
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2400);
  };

  const handleResetDefaults = () => {
    onChange({ ...DEFAULT_BOT_SETTINGS, language: settings.language });
  };

  const handleResendVerification = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      setVerifyNotice('Verification link sent to your email address.');
    } catch {
      setVerifyNotice('Please wait a moment before requesting another verification email.');
    }
  };

  const strategiesList: Array<{ key: keyof BotSettings['strategies']; label: string; desc: string }> = [
    { key: 'emaCrossover', label: 'EMA 5 / 9 / 21 Ribbon Crossover', desc: 'Requires EMA 5 > 9 > 21 (BUY) or EMA 5 < 9 < 21 (SELL) with slope separation.' },
    { key: 'ema50TrendFilter', label: 'EMA 50 Macro Trend Filter', desc: 'Blocks low-probability counter-trend scalps against EMA 50.' },
    { key: 'rsiConfirmation', label: 'RSI (14) Sweet-Spot Confirmation', desc: 'Accepts healthy momentum (50–68 BUY / 32–50 SELL) and skips stretched spikes.' },
    { key: 'atrVolatilityFilter', label: 'ATR Volatility Filter', desc: 'Skips dead chop and extreme news-spike conditions.' },
    { key: 'm1StructureConfirmation', label: 'M1 Candle Body Structure', desc: 'Requires strong M1 closing candle confirmation before entry.' },
    {
      key: 'duplicateEntryGuard',
      label: 'Direction Alignment Guard',
      desc: `Allows up to ${settings.maxPositionsPerPair} aligned position(s) per pair and blocks opposite-side chaos.`,
    },
  ];

  const om = settings.language === 'OM';

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Top Quick Save Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold font-display text-[#F4F1EA]">
            {om ? 'Qindaa’ina EM BOT' : 'Trading Settings'}
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            {om
              ? 'Lot size, risk %, TP/SL, breakeven, trailing stop fi pair Exness asitti jijjiiraa.'
              : 'Adjust lot sizing, risk limits, TP/SL, breakeven, trailing stop, and selected Exness pairs.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-xs font-medium text-[#C2C0BA] hover:text-[#F4F1EA] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{om ? 'Deebisi' : 'Reset'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[42px] px-5 rounded-xl gold-button-surface text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {savedToast ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>
              {saving
                ? om ? 'Olkaa’aa jira...' : 'Saving...'
                : savedToast
                ? om ? 'Olkaa’ameera!' : 'Saved!'
                : om ? 'Olkaa’i (Save)' : 'Save Settings'}
            </span>
          </button>
        </div>
      </div>

      {/* Trader Profile & Verification */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
        <div className="flex items-center gap-4">
          {user?.photoURL || !avatarFailed ? (
            <img
              src={user?.photoURL || TRADER_AVATAR_SRC}
              alt="Trader profile avatar"
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-14 h-14 rounded-2xl object-cover border border-[#D4AF37]/30 shrink-0 bg-[#17191F]"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[#17191F] border border-[#D4AF37]/30 flex items-center justify-center text-lg font-bold text-[#E5C158] shrink-0">
              {(user?.displayName || 'EM').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-base font-semibold font-display text-[#F4F1EA] truncate">
              {user ? user.displayName || user.email?.split('@')[0] : 'Demo Practice Trader'}
            </h3>
            <div className="text-xs text-[#A1A1AA] truncate">
              {user ? user.email : 'Sign in to sync settings and trade history across devices.'}
            </div>
            {user && (
              <div className={`text-xs font-medium ${user.emailVerified ? 'text-emerald-400' : 'text-[#E5C158]'}`}>
                {user.emailVerified ? 'Email verified' : 'Email verification pending'}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton compact />
          {user && !user.emailVerified && (
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-xs font-medium text-[#E5C158] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MailCheck className="w-3.5 h-3.5" />
              <span>Verify Email</span>
            </button>
          )}
          {user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-xs font-medium text-[#C2C0BA] hover:text-red-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-4 rounded-xl gold-button-surface text-xs font-semibold cursor-pointer"
            >
              Sign In / Register
            </button>
          )}
        </div>
      </section>

      {verifyNotice && (
        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F0D57C]">
          {verifyNotice}
        </div>
      )}

      {/* Risk & Lot Sizing Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
              {om ? 'Lot Size fi Riskii' : 'Lot Sizing & Risk Limits'}
            </h3>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.07]">
              <button
                type="button"
                onClick={() => onChange({ ...settings, autoLotSizing: true })}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  settings.autoLotSizing ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                }`}
              >
                Auto
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, autoLotSizing: false })}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  !settings.autoLotSizing ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA]'
                }`}
              >
                Fixed
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <NumberField
              label={om ? 'Riskii % Daldala Tokkotti' : 'Risk % Per Trade'}
              value={settings.riskPercent}
              min={0.1}
              max={10}
              step={0.1}
              suffix="%"
              disabled={!settings.autoLotSizing}
              onChange={(v) => onChange({ ...settings, riskPercent: v })}
            />
            <NumberField
              label={om ? 'Lot Size Dhaabbataa' : 'Fixed Lot Size'}
              value={settings.fixedLotSize}
              min={0.01}
              max={5}
              step={0.01}
              suffix="lots"
              disabled={settings.autoLotSizing}
              onChange={(v) => onChange({ ...settings, fixedLotSize: v })}
            />
          </div>

          {settings.autoLotSizing ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#71717A]">Quick Risk:</span>
              {[0.5, 1, 1.5, 2, 3].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, riskPercent: preset })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num border cursor-pointer transition-colors ${
                    settings.riskPercent === preset
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#F0D57C]'
                      : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:text-[#F4F1EA]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#71717A]">Quick Lot:</span>
              {[0.01, 0.05, 0.1, 0.2, 0.5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, fixedLotSize: preset })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num border cursor-pointer transition-colors ${
                    settings.fixedLotSize === preset
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#F0D57C]'
                      : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:text-[#F4F1EA]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#F4F1EA]/[0.06]">
            <NumberField
              label={om ? 'Position Baay’ina Olaanaa' : 'Max Open Trades (Global)'}
              value={settings.maxOpenTrades}
              min={1}
              max={10}
              step={1}
              suffix="/ 10"
              onChange={(v) => onChange({ ...settings, maxOpenTrades: Math.min(10, Math.max(1, Math.round(v))) })}
            />
            <NumberField
              label={om ? 'Pair Tokko Irraa (1–3)' : 'Max Positions / Pair'}
              value={settings.maxPositionsPerPair}
              min={1}
              max={3}
              step={1}
              suffix="/ 3"
              onChange={(v) => onChange({ ...settings, maxPositionsPerPair: Math.min(3, Math.max(1, Math.round(v))) })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#71717A]">Global:</span>
              {[3, 6, 9, 10].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, maxOpenTrades: preset })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num border cursor-pointer transition-colors ${
                    settings.maxOpenTrades === preset
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#F0D57C]'
                      : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:text-[#F4F1EA]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#71717A]">Per Pair:</span>
              {[1, 2, 3].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, maxPositionsPerPair: preset })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num border cursor-pointer transition-colors ${
                    settings.maxPositionsPerPair === preset
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#F0D57C]'
                      : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:text-[#F4F1EA]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[#F4F1EA]/[0.06]">
            <NumberField
              label={om ? 'Drawdown Guyyaa Olaanaa' : 'Max Daily Drawdown'}
              value={settings.maxDailyDrawdownPercent}
              min={0.5}
              max={25}
              step={0.5}
              suffix="%"
              onChange={(v) => onChange({ ...settings, maxDailyDrawdownPercent: v })}
            />
          </div>

          <div className="space-y-4 pt-3 border-t border-[#F4F1EA]/[0.06]">
            <ToggleRow
              label={om ? 'Eegumsa Spread MT5 (Spread Filter)' : 'MT5 Spread Rating Filter'}
              description={om ? 'Yoo spread ol ka’e trade akka hin banamne dhoorka.' : 'Blocks entries automatically whenever live spread exceeds your limit.'}
              checked={settings.spreadFilterEnabled}
              onToggle={() => onChange({ ...settings, spreadFilterEnabled: !settings.spreadFilterEnabled })}
            />
            <div className="grid grid-cols-2 gap-4">
              <NumberField
                label={om ? 'Spread Olaanaa (pips)' : 'Max Allowed Spread'}
                value={settings.maxSpreadPips}
                min={0.3}
                max={50}
                step={0.1}
                suffix="pips"
                disabled={!settings.spreadFilterEnabled}
                onChange={(v) => onChange({ ...settings, maxSpreadPips: v })}
              />
              <NumberField
                label={om ? 'Sadarkaa Mirkaneessaa %' : 'Min Signal Confluence'}
                value={settings.minSignalStrength}
                min={60}
                max={95}
                step={1}
                suffix="%"
                onChange={(v) => onChange({ ...settings, minSignalStrength: Math.min(95, Math.max(60, Math.round(v))) })}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#71717A]">{om ? 'Selectivity:' : 'A+ Gate:'}</span>
              {[75, 80, 85, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...settings, minSignalStrength: preset })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num border cursor-pointer transition-colors ${
                    settings.minSignalStrength === preset
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/50 text-[#F0D57C]'
                      : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:text-[#F4F1EA]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#71717A] leading-relaxed">
              {om
                ? 'Hubachiisa: 80%–90% kun qulqullina filannoo siiginaalaa (entry filter) cimaa dha; gabaa dhugaa keessatti win rate %80–90 mirkanaa’aa eenyullee waadaa hin galu, garuu riskii fi kasaaraa gadi buusa.'
                : 'Note: 80%–90% is a strict multi-factor entry filter score that skips weak setups to protect capital—no robot can guarantee an 80–90% real-market win rate.'}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-5">
          <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
            {om ? 'TP / SL, Breakeven fi Trailing' : 'TP / SL, Breakeven & Trailing'}
          </h3>

          <div className="grid grid-cols-2 gap-4">
            <NumberField
              label="Auto Take Profit"
              value={settings.autoTpPips}
              min={5}
              max={1000}
              step={5}
              suffix="pips"
              onChange={(v) => onChange({ ...settings, autoTpPips: v })}
            />
            <NumberField
              label="Auto Stop Loss"
              value={settings.autoSlPips}
              min={5}
              max={500}
              step={5}
              suffix="pips"
              onChange={(v) => onChange({ ...settings, autoSlPips: v })}
            />
            <NumberField
              label="Breakeven Trigger"
              value={settings.breakevenTriggerPips}
              min={2}
              max={200}
              step={1}
              suffix="pips"
              disabled={!settings.autoBreakeven}
              onChange={(v) => onChange({ ...settings, breakevenTriggerPips: v })}
            />
            <NumberField
              label="Trailing Stop Distance"
              value={settings.trailingStopPips}
              min={2}
              max={200}
              step={1}
              suffix="pips"
              disabled={!settings.trailingStopEnabled}
              onChange={(v) => onChange({ ...settings, trailingStopPips: v })}
            />
            <NumberField
              label="Scan Interval"
              value={settings.scanIntervalSeconds}
              min={10}
              max={300}
              step={5}
              suffix="sec"
              onChange={(v) => onChange({ ...settings, scanIntervalSeconds: Math.max(10, Math.round(v)) })}
            />
            <NumberField
              label="Auto Profit Close Target"
              value={settings.autoProfitTargetUsd}
              min={10}
              max={100000}
              step={10}
              suffix="USD"
              disabled={!settings.autoProfitClosing}
              onChange={(v) => onChange({ ...settings, autoProfitTargetUsd: v })}
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-[#F4F1EA]/[0.06]">
            <ToggleRow
              label={`Automatic Breakeven (+${settings.breakevenTriggerPips} pips)`}
              description="Moves SL to entry price after target pips are secured."
              checked={settings.autoBreakeven}
              onToggle={() => onChange({ ...settings, autoBreakeven: !settings.autoBreakeven })}
            />
            <ToggleRow
              label={`Trailing Stop (${settings.trailingStopPips} pips)`}
              description="Follows price to lock in expanding profits automatically."
              checked={settings.trailingStopEnabled}
              onToggle={() => onChange({ ...settings, trailingStopEnabled: !settings.trailingStopEnabled })}
            />
            <ToggleRow
              label="Automatic Profit Closing"
              description="Closes all open positions when daily profit target is hit."
              checked={settings.autoProfitClosing}
              onToggle={() => onChange({ ...settings, autoProfitClosing: !settings.autoProfitClosing })}
            />
          </div>
        </section>
      </div>

      {/* Exness Trading Pairs Selector */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
              {om ? 'Pair Exness Filataman' : 'Selected Exness Trading Pairs'}
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Choose up to 10 instruments scanned every {settings.scanIntervalSeconds} seconds.
            </p>
          </div>
          <span className="text-xs font-mono-num text-[#E5C158]">{settings.selectedPairs.length} / 10</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {ALL_EXNESS_PAIRS.map((pair) => {
            const active = settings.selectedPairs.includes(pair);
            return (
              <button
                key={pair}
                type="button"
                onClick={() => togglePair(pair)}
                className={`min-h-[52px] rounded-xl px-3.5 py-2.5 text-left border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#F4F1EA]'
                    : 'bg-[#09090B] border-[#F4F1EA]/[0.08] text-[#A1A1AA] hover:border-[#F4F1EA]/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{pair}</span>
                  {active && <Check className="w-3.5 h-3.5 text-[#E5C158]" />}
                </div>
                <div className="text-[11px] text-[#71717A]">{PAIR_META[pair].category}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Individual Strategies */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
          {om ? 'Tooftaalee Mirkaneessaa' : 'Strategy Confirmation Modules'}
        </h3>
        <div className="divide-y divide-[#F4F1EA]/[0.06]">
          {strategiesList.map((item) => (
            <div key={item.key} className="py-3 first:pt-0 last:pb-0">
              <ToggleRow
                label={item.label}
                description={item.desc}
                checked={settings.strategies[item.key]}
                onToggle={() =>
                  onChange({
                    ...settings,
                    strategies: {
                      ...settings.strategies,
                      [item.key]: !settings.strategies[item.key],
                    },
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>

      {/* Footer Info & Language Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#71717A]">
          <span>Version 7.0</span>
          <span aria-hidden="true">·</span>
          <span>
            {om
              ? "Appichi mobile irraa EM BOT MT5 to'achuu, chart scan gochuu fi history ilaaluuf tajaajila."
              : 'Trade Smart – Trade With Discipline.'}
          </span>
          <button
            type="button"
            onClick={() => onChange({ ...settings, language: om ? 'EN' : 'OM' })}
            className="text-[#E5C158] hover:underline cursor-pointer font-medium"
          >
            {om ? 'Switch to English' : 'Afaan Oromoo'}
          </button>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="min-h-[48px] px-6 rounded-xl gold-button-surface text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {savedToast ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>
            {saving
              ? om ? 'Olkaa’aa jira...' : 'Saving...'
              : savedToast
              ? om ? 'Qindaa’inni Olkaa’ameera!' : 'Settings Saved!'
              : om ? 'Qindaa’ina Olkaa’i' : 'Save Settings'}
          </span>
        </button>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <div className="text-sm font-medium text-[#F4F1EA]">{label}</div>
        <div className="text-xs text-[#71717A]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 cursor-pointer flex items-center ${
          checked ? 'bg-[#D4AF37] justify-end' : 'bg-[#2C303B] justify-start'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-[#09090B] block shadow" />
      </button>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitValue = (raw: string) => {
    const parsed = Number(raw);
    if (raw.trim() === '' || Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="space-y-1.5">
      <label className="text-xs text-[#A1A1AA] block">{label}</label>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          value={draft}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            const nextRaw = e.target.value;
            setDraft(nextRaw);
            const parsed = Number(nextRaw);
            if (nextRaw.trim() !== '' && !Number.isNaN(parsed) && parsed >= min && parsed <= max) {
              onChange(parsed);
            }
          }}
          onBlur={() => commitValue(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitValue(draft);
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="w-full min-h-[44px] rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.1] px-3.5 pr-12 text-sm font-mono-num text-[#F4F1EA] focus:outline-none focus:border-[#D4AF37] disabled:opacity-45"
        />
        <span className="text-[11px] text-[#71717A] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
          {suffix}
        </span>
      </div>
    </div>
  );
}
