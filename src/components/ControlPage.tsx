import { useState } from 'react';
import {
  Play,
  Pause,
  Square,
  OctagonAlert,
  RefreshCw,
  Copy,
  Check,
  Bell,
  ShieldAlert,
  Terminal,
  Download,
} from 'lucide-react';
import type { AccountSnapshot, BotSettings, TradeNotification } from '../types/trading';
import { buildMt5EaTemplate } from '../lib/mql5Template';

interface ControlPageProps {
  account: AccountSnapshot;
  settings: BotSettings;
  notifications: TradeNotification[];
  bridgeConfigured: boolean;
  busy: boolean;
  onCommand: (command: 'START' | 'PAUSE' | 'STOP' | 'EMERGENCY_STOP' | 'SYNC' | 'TOGGLE_BOT', enabled?: boolean) => Promise<void>;
}

export function ControlPage({
  account,
  settings,
  notifications,
  bridgeConfigured,
  busy,
  onCommand,
}: ControlPageProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showMq5, setShowMq5] = useState(true);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = `${origin}/api/mt5/ea/sync`;
  const eaCode = buildMt5EaTemplate(webhookUrl, settings);

  const downloadMq5 = () => {
    const blob = new Blob([eaCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'EM_BOT_Bridge.mq5';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyText = async (text: string, type: 'url' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="space-y-6">
      {/* MT5 Connection Status & Remote Controls */}
      <section className="rounded-2xl border border-[#D4AF37]/20 bg-[#111216] p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={
                  account.mt5Connected
                    ? 'text-emerald-400 font-semibold'
                    : 'text-[#E5C158] font-semibold'
                }
              >
                {account.mt5Connected ? 'MT5 Expert Advisor Connected' : 'DEMO MODE · Waiting for MT5 EA'}
              </span>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="text-[#A1A1AA]">{account.server}</span>
            </div>
            <h2 className="text-xl font-bold font-display text-[#F4F1EA]">Robot Control Center</h2>
            <p className="text-sm text-[#A1A1AA]">
              Start, pause, stop, and monitor EM BOT securely without ever storing MT5 passwords or API secrets in the mobile app.
            </p>
          </div>
          <div className="text-left sm:text-right text-xs text-[#A1A1AA] font-mono-num shrink-0">
            <div>Status: <span className="text-[#F4F1EA]">{account.botState.replace('_', ' ')}</span></div>
            <div>
              Bridge Secret:{' '}
              <span className={bridgeConfigured ? 'text-emerald-400' : 'text-[#E5C158]'}>
                {bridgeConfigured ? 'Configured on server' : 'Not set yet'}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCommand('START')}
            className="min-h-[48px] rounded-xl gold-button-surface text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>Start</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCommand('PAUSE')}
            className="min-h-[48px] rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-[#E5C158] text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#1F222A] cursor-pointer disabled:opacity-50"
          >
            <Pause className="w-4 h-4" />
            <span>Pause</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCommand('STOP')}
            className="min-h-[48px] rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-[#F4F1EA] text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#1F222A] cursor-pointer disabled:opacity-50"
          >
            <Square className="w-4 h-4" />
            <span>Stop</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCommand('SYNC')}
            className="min-h-[48px] rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-[#F4F1EA] text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-[#1F222A] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            <span>Sync Account</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCommand('EMERGENCY_STOP')}
            className="col-span-2 lg:col-span-1 min-h-[48px] rounded-xl bg-red-600/20 border border-red-500/45 text-red-300 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-red-600/30 cursor-pointer disabled:opacity-50"
          >
            <OctagonAlert className="w-4 h-4" />
            <span>Emergency Stop</span>
          </button>
        </div>

        {account.lastError && !account.mt5Connected && (
          <div className="rounded-xl border border-[#D4AF37]/25 bg-[#D4AF37]/[0.06] px-4 py-3 flex items-start gap-2.5 text-xs text-[#E5C158] leading-relaxed">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Connection Diagnostic:</strong> {account.lastError} All values shown are simulated DEMO MODE practice figures until your Exness MT5 Expert Advisor sends an authenticated heartbeat.
            </div>
          </div>
        )}
      </section>

      {/* Secure MT5 Bridge Integration Guide */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold font-display text-[#F4F1EA]">EM BOT v7.0 — Full MT5 Expert Advisor</h3>
            <p className="text-xs text-[#A1A1AA]">
              Includes the full M1 scanner (EMA 5/9/21 + EMA 50 + RSI 14 + ATR 14), Spread Filter, {settings.maxPositionsPerPair} positions/pair, BE/Trailing, HUD panel &amp; remote sync — pre-filled with your current Settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            <button
              type="button"
              onClick={downloadMq5}
              className="min-h-[40px] px-4 rounded-xl gold-button-surface text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .mq5</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMq5((v) => !v)}
              className="min-h-[40px] px-4 rounded-xl bg-[#17191F] border border-[#D4AF37]/30 text-xs font-medium text-[#E5C158] inline-flex items-center gap-2 hover:bg-[#1F222A] cursor-pointer whitespace-nowrap"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{showMq5 ? 'Hide Code' : 'View Code'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex-1 rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.08] px-4 py-3 text-xs font-mono-num text-[#C2C0BA] truncate">
            POST {webhookUrl}
          </div>
          <button
            type="button"
            onClick={() => void copyText(webhookUrl, 'url')}
            className="min-h-[42px] px-4 rounded-xl bg-[#17191F] border border-[#F4F1EA]/[0.1] text-xs font-medium text-[#F4F1EA] inline-flex items-center justify-center gap-2 hover:border-[#D4AF37]/35 cursor-pointer whitespace-nowrap"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedUrl ? 'Copied' : 'Copy Endpoint'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#F4F1EA]/[0.06] text-xs text-[#A1A1AA]">
          <div>
            <div className="font-semibold text-[#F4F1EA] mb-1">1. MT5 Desktop / VPS</div>
            Copy or download <span className="font-mono-num text-[#E5C158]">EM_BOT_Bridge.mq5</span> into <span className="font-mono-num text-[#C2C0BA]">MQL5/Experts</span> and compile (F7) in MetaEditor.
          </div>
          <div>
            <div className="font-semibold text-[#F4F1EA] mb-1">2. Whitelist Bridge URL</div>
            In MT5 → Tools → Options → Expert Advisors, enable Algo Trading and add the endpoint URL above if syncing remotely.
          </div>
          <div>
            <div className="font-semibold text-[#F4F1EA] mb-1">3. Test on DEMO First</div>
            Attach to any M1 chart on an Exness DEMO account. The Black &amp; Gold scanner HUD appears directly on the chart.
          </div>
        </div>

        {showMq5 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#C2C0BA]">
                EM_BOT_Bridge.mq5 · {settings.selectedPairs.length} pairs · Gate {settings.minSignalStrength}% · Max {settings.maxPositionsPerPair}/pair
              </span>
              <button
                type="button"
                onClick={() => void copyText(eaCode, 'code')}
                className="text-xs text-[#E5C158] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied code' : 'Copy MQL5'}</span>
              </button>
            </div>
            <pre className="rounded-xl bg-[#09090B] border border-[#F4F1EA]/[0.08] p-4 text-[11px] leading-relaxed font-mono-num text-[#C2C0BA] overflow-x-auto max-h-80">
              {eaCode}
            </pre>
          </div>
        )}
      </section>

      {/* Live Trade Notifications Feed */}
      <section className="rounded-2xl border border-[#F4F1EA]/[0.07] bg-[#111216] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#F4F1EA]/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#E5C158]" />
            <h3 className="text-base font-semibold font-display text-[#F4F1EA]">Live Trade Notifications</h3>
          </div>
          <span className="text-xs text-[#71717A] font-mono-num">{notifications.length} events</span>
        </div>

        <div className="divide-y divide-[#F4F1EA]/[0.05]">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#71717A]">No notifications yet.</div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="px-5 sm:px-6 py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        n.level === 'CRITICAL'
                          ? 'text-red-400'
                          : n.level === 'SUCCESS'
                          ? 'text-emerald-400'
                          : n.level === 'WARNING'
                          ? 'text-[#E5C158]'
                          : 'text-[#F4F1EA]'
                      }`}
                    >
                      {n.title}
                    </span>
                    {n.symbol && <span className="text-xs font-mono-num text-[#71717A]">· {n.symbol}</span>}
                  </div>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">{n.message}</p>
                </div>
                <span className="text-xs font-mono-num text-[#71717A] shrink-0">
                  {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
