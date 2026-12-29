import { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  LayoutDashboard,
  CandlestickChart,
  History,
  Sliders,
  Cpu,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  auth,
  signOut,
  testFirestoreConnection,
  syncUserProfile,
  loadUserBotSettings,
  saveUserBotSettings,
  saveTradeRecordToCloud,
  loadCloudTradeHistory,
} from './lib/firebase';
import {
  DEFAULT_BOT_SETTINGS,
  type AccountSnapshot,
  type AppTab,
  type BotSettings,
  type MarketScanResult,
  type OpenPosition,
  type SupportedPair,
  type TradeNotification,
  type TradeRecord,
} from './types/trading';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandMark } from './components/BrandMark';
import { AuthView } from './components/AuthView';
import { DashboardPage } from './components/DashboardPage';
import { ScannerPage } from './components/ScannerPage';
import { HistoryPage } from './components/HistoryPage';
import { ControlPage } from './components/ControlPage';
import { SettingsPage } from './components/SettingsPage';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const INITIAL_ACCOUNT: AccountSnapshot = {
  mode: 'DEMO_MODE',
  mt5Connected: false,
  broker: 'Simulated Practice',
  server: 'DEMO-LOCAL',
  accountNumberMasked: 'DEMO-0000',
  leverage: '1:500',
  currency: 'USD',
  balance: 10000,
  equity: 10000,
  margin: 0,
  freeMargin: 10000,
  marginLevel: 0,
  dailyPnl: 0,
  dailyPnlPercent: 0,
  totalOpenTrades: 0,
  winningTrades: 0,
  losingTrades: 0,
  botEnabled: false,
  botState: 'PAUSED',
  lastHeartbeatAt: null,
  lastError: 'Connecting to EM BOT bridge...',
  latencyMs: null,
};

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'scanner', label: 'Scanner', icon: CandlestickChart },
  { id: 'history', label: 'History', icon: History },
  { id: 'control', label: 'Control', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: Sliders },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showAuthScreen, setShowAuthScreen] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [account, setAccount] = useState<AccountSnapshot>(INITIAL_ACCOUNT);
  const [positions, setPositions] = useState<OpenPosition[]>([]);
  const [history, setHistory] = useState<TradeRecord[]>([]);
  const [notifications, setNotifications] = useState<TradeNotification[]>([]);
  const [bridgeConfigured, setBridgeConfigured] = useState(false);

  const [settings, setSettings] = useState<BotSettings>(() => {
    try {
      const saved = localStorage.getItem('em_bot_settings_v7');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<BotSettings>;
        return {
          ...DEFAULT_BOT_SETTINGS,
          ...parsed,
          strategies: {
            ...DEFAULT_BOT_SETTINGS.strategies,
            ...(parsed.strategies ?? {}),
          },
          maxOpenTrades: Math.min(10, Math.max(1, Number(parsed.maxOpenTrades ?? DEFAULT_BOT_SETTINGS.maxOpenTrades))),
          maxPositionsPerPair: Math.min(3, Math.max(1, Math.round(Number(parsed.maxPositionsPerPair ?? DEFAULT_BOT_SETTINGS.maxPositionsPerPair)))),
          minSignalStrength: Math.min(95, Math.max(60, Number(parsed.minSignalStrength ?? DEFAULT_BOT_SETTINGS.minSignalStrength))),
          maxSpreadPips: Math.min(50, Math.max(0.3, Number(parsed.maxSpreadPips ?? DEFAULT_BOT_SETTINGS.maxSpreadPips))),
          spreadFilterEnabled:
            typeof parsed.spreadFilterEnabled === 'boolean'
              ? parsed.spreadFilterEnabled
              : DEFAULT_BOT_SETTINGS.spreadFilterEnabled,
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_BOT_SETTINGS;
  });

  const [scans, setScans] = useState<MarketScanResult[]>([]);
  const [lastScannedAt, setLastScannedAt] = useState<string | null>(null);
  const [secondsToNextScan, setSecondsToNextScan] = useState<number>(30);
  const [scannerPaused, setScannerPaused] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const selectedPairsRef = useRef(settings.selectedPairs);
  selectedPairsRef.current = settings.selectedPairs;

  // Test Firestore connectivity once on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Firebase auth listener & cloud hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setShowAuthScreen(false);
        if (nextUser.emailVerified) {
          const online = await testFirestoreConnection();
          if (!online) return;
          try {
            await syncUserProfile(nextUser);
            const cloudSettings = await loadUserBotSettings(nextUser.uid);
            if (cloudSettings) {
              setSettings(cloudSettings);
              localStorage.setItem('em_bot_settings_v7', JSON.stringify(cloudSettings));
            }
            const cloudHistory = await loadCloudTradeHistory(nextUser.uid);
            if (cloudHistory.length > 0) {
              setHistory((prev) => {
                const map = new Map<string, TradeRecord>();
                for (const item of [...cloudHistory, ...prev]) {
                  map.set(item.ticket, item);
                }
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.closedAt).getTime() - new Date(a.closedAt).getTime()
                );
              });
            }
          } catch (err) {
            console.warn('Cloud hydration skipped:', err);
          }
        }
      }
    });
    return unsub;
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/mt5/status');
      if (!res.ok) throw new Error('Unable to reach EM BOT server.');
      const data = await res.json();
      setAccount(data.account);
      setPositions(data.positions);
      setHistory(data.history);
      setNotifications(data.notifications);
      setBridgeConfigured(Boolean(data.bridgeConfigured));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Connection error');
    }
  }, []);

  const runScan = useCallback(async () => {
    setScanning(true);
    try {
      const pairsParam = encodeURIComponent(selectedPairsRef.current.join(','));
      const res = await fetch(`/api/mt5/scanner?pairs=${pairsParam}`);
      if (!res.ok) throw new Error('Chart scan request failed.');
      const data = await res.json();
      setScans(data.results);
      setLastScannedAt(data.scannedAt);
      setSecondsToNextScan(settings.scanIntervalSeconds);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Scanner error');
    } finally {
      setScanning(false);
    }
  }, [settings.scanIntervalSeconds]);

  const pushSettingsToServer = useCallback(async (nextSettings: BotSettings) => {
    try {
      await fetch('/api/mt5/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextSettings),
      });
    } catch {
      // ignore offline sync errors
    }
  }, []);

  // Initial load + periodic status sync every 6 seconds
  useEffect(() => {
    void pushSettingsToServer(settings);
    void fetchStatus();
    void runScan();
    const statusTimer = setInterval(() => {
      void fetchStatus();
    }, 6_000);
    return () => clearInterval(statusTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchStatus, runScan, pushSettingsToServer]);

  // 30-second countdown auto-scanner timer
  useEffect(() => {
    if (scannerPaused) return;
    const tick = setInterval(() => {
      setSecondsToNextScan((prev) => {
        if (prev <= 1) {
          void runScan();
          return settings.scanIntervalSeconds;
        }
        return prev - 1;
      });
    }, 1_000);
    return () => clearInterval(tick);
  }, [scannerPaused, runScan, settings.scanIntervalSeconds]);

  const handleCommand = async (
    command: 'START' | 'PAUSE' | 'STOP' | 'EMERGENCY_STOP' | 'SYNC' | 'TOGGLE_BOT',
    enabled?: boolean
  ) => {
    setBusy(true);
    setBannerError(null);
    try {
      const res = await fetch('/api/mt5/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Command failed.');
      setAccount(data.account);
      setPositions(data.positions);
      setHistory(data.history);
      setNotifications(data.notifications);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to execute bot command.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceDemoOrder = async (
    symbol: SupportedPair,
    direction: 'BUY' | 'SELL',
    overrides?: { slPips: number; tpPips: number; autoLotSizing: boolean; fixedLotSize: number; riskPercent: number }
  ) => {
    setBannerError(null);
    try {
      const res = await fetch('/api/mt5/demo/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          direction,
          slPips: overrides?.slPips ?? settings.autoSlPips,
          tpPips: overrides?.tpPips ?? settings.autoTpPips,
          riskPercent: overrides?.riskPercent ?? settings.riskPercent,
          autoLotSizing: overrides?.autoLotSizing ?? settings.autoLotSizing,
          fixedLotSize: overrides?.fixedLotSize ?? settings.fixedLotSize,
          maxOpenTrades: settings.maxOpenTrades,
          maxPositionsPerPair: settings.maxPositionsPerPair,
          duplicateEntryGuard: overrides ? false : settings.strategies.duplicateEntryGuard,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Order rejected.');
      setAccount(data.account);
      setPositions(data.positions);
      setNotifications(data.notifications);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Demo order failed.');
    }
  };

  const handleModifyPosition = async (
    id: string,
    updates: { sl?: number; tp?: number; breakevenActive?: boolean; trailingActive?: boolean }
  ) => {
    setBusy(true);
    setBannerError(null);
    try {
      const res = await fetch('/api/mt5/demo/modify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update position.');
      setAccount(data.account);
      setPositions(data.positions);
      setNotifications(data.notifications);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Modify position error.');
    } finally {
      setBusy(false);
    }
  };

  const handleClosePosition = async (id: string) => {
    setBusy(true);
    setBannerError(null);
    try {
      const res = await fetch('/api/mt5/demo/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to close position.');
      setAccount(data.account);
      setPositions(data.positions);
      setHistory(data.history);
      setNotifications(data.notifications);
      if (user?.emailVerified && data.closed) {
        void saveTradeRecordToCloud(user.uid, data.closed);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Close position error.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setBannerError(null);
    try {
      localStorage.setItem('em_bot_settings_v7', JSON.stringify(settings));
      await pushSettingsToServer(settings);
      if (user?.emailVerified) {
        await saveUserBotSettings(user.uid, settings);
      }
      setSecondsToNextScan(settings.scanIntervalSeconds);
      void runScan();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSyncHistoryToCloud = async () => {
    if (!user?.emailVerified) return;
    setCloudSyncing(true);
    setBannerError(null);
    try {
      const slice = history.slice(0, 20);
      await Promise.all(slice.map((t) => saveTradeRecordToCloud(user.uid, t)));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to sync history.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setShowAuthScreen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#F4F1EA] flex flex-col items-center justify-center gap-4">
        <BrandMark size="lg" />
        <div className="text-sm text-[#E5C158] font-medium tracking-wide">Loading EM BOT v7.0...</div>
      </div>
    );
  }

  if (showAuthScreen) {
    return (
      <ErrorBoundary>
        <AuthView
          onContinueDemo={() => setShowAuthScreen(false)}
          onAuthSuccess={() => setShowAuthScreen(false)}
        />
      </ErrorBoundary>
    );
  }

  const pageTitle = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Dashboard';

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#09090B] text-[#F4F1EA] flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 border-r border-[#F4F1EA]/[0.07] bg-[#0D0E12] px-5 py-6 justify-between">
          <div className="space-y-8">
            <div className="flex items-center gap-3">
              <BrandMark size="md" />
              <div>
                <div className="text-base font-bold font-display tracking-tight text-[#F4F1EA]">EM BOT</div>
                <div className="text-[11px] text-[#E5C158]">Version 7.0</div>
              </div>
            </div>

            <nav className="space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#D4AF37]/15 text-[#F0D57C] border border-[#D4AF37]/30'
                        : 'text-[#A1A1AA] hover:text-[#F4F1EA] hover:bg-[#17191F] border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4 pt-6 border-t border-[#F4F1EA]/[0.07]">
            <div className="space-y-1 text-xs">
              <div className="text-[#71717A]">Connection Mode</div>
              <div className={`font-semibold ${account.mt5Connected ? 'text-emerald-400' : 'text-[#E5C158]'}`}>
                {account.mt5Connected ? 'MT5 Live Connected' : 'DEMO MODE'}
              </div>
              <div className="text-[#71717A] leading-relaxed">
                Trade Smart – Trade With Discipline.
              </div>
            </div>
            <PWAInstallButton compact />
            {!user && (
              <button
                type="button"
                onClick={() => setShowAuthScreen(true)}
                className="w-full min-h-[42px] rounded-xl border border-[#D4AF37]/35 text-xs font-semibold text-[#E5C158] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
          {/* Compact Top Header (<= 56px on mobile for 15% sticky budget) */}
          <header className="sticky top-0 z-30 h-14 lg:h-16 px-4 sm:px-6 lg:px-8 border-b border-[#F4F1EA]/[0.07] bg-[#09090B]/90 backdrop-blur-md flex items-center justify-between gap-4 pt-safe">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden">
                <BrandMark size="sm" />
              </div>
              <div className="truncate">
                <span className="lg:hidden text-sm font-bold font-display text-[#F4F1EA] mr-2">EM BOT</span>
                <span className="text-sm lg:text-base font-semibold font-display text-[#F4F1EA] lg:text-[#F4F1EA]">
                  <span className="hidden lg:inline">{pageTitle}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  account.mt5Connected ? 'text-emerald-400' : 'text-[#E5C158]'
                }`}
              >
                {account.mt5Connected ? 'MT5 Live' : 'DEMO MODE'}
              </span>
              {!user ? (
                <button
                  type="button"
                  onClick={() => setShowAuthScreen(true)}
                  className="px-3.5 py-2 rounded-xl gold-button-surface text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Sign In
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="text-xs text-[#C2C0BA] hover:text-[#E5C158] truncate max-w-[140px] cursor-pointer"
                >
                  {user.displayName || user.email?.split('@')[0]}
                </button>
              )}
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10 space-y-5">
            {bannerError && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-200">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span className="truncate">{bannerError}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setBannerError(null)}
                  className="text-red-300 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardPage
                account={account}
                positions={positions}
                history={history}
                settings={settings}
                busy={busy}
                onCommand={handleCommand}
                onClosePosition={handleClosePosition}
                onOpenDemoOrder={handlePlaceDemoOrder}
                onModifyPosition={handleModifyPosition}
                onNavigateScanner={() => setActiveTab('scanner')}
                onNavigateSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'scanner' && (
              <ScannerPage
                account={account}
                positions={positions}
                scans={scans}
                lastScannedAt={lastScannedAt}
                secondsToNextScan={secondsToNextScan}
                scannerPaused={scannerPaused}
                scanning={scanning}
                settings={settings}
                onScanNow={runScan}
                onTogglePause={() => setScannerPaused((p) => !p)}
                onPlaceDemoOrder={handlePlaceDemoOrder}
              />
            )}

            {activeTab === 'history' && (
              <HistoryPage
                history={history}
                isVerifiedUser={Boolean(user?.emailVerified)}
                onSyncHistoryToCloud={handleSyncHistoryToCloud}
                cloudSyncing={cloudSyncing}
              />
            )}

            {activeTab === 'control' && (
              <ControlPage
                account={account}
                settings={settings}
                notifications={notifications}
                bridgeConfigured={bridgeConfigured}
                busy={busy}
                onCommand={handleCommand}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPage
                settings={settings}
                user={user}
                saving={savingSettings}
                onChange={setSettings}
                onSave={handleSaveSettings}
                onSignOut={handleSignOut}
                onOpenAuth={() => setShowAuthScreen(true)}
              />
            )}
          </main>
        </div>

        {/* Fixed Mobile Bottom Tab Bar (Thumb-zone ergonomic navigation) */}
        <nav
          aria-label="Primary navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#0D0E12]/95 backdrop-blur-md border-t border-[#F4F1EA]/[0.08] grid grid-cols-5 items-center"
        >
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#E5C158]' : 'text-[#71717A] hover:text-[#C2C0BA]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight">{label}</span>
              </button>
            );
          })}
        </nav>

        <OfflineIndicator />
      </div>
    </ErrorBoundary>
  );
}
