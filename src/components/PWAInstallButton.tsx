import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl gold-button-surface font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-95 ${
          compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-4 py-2.5 text-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install Android App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#17191F] text-[#E5C158] font-medium whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#1F222A] transition-colors ${
            compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-4 py-2.5 text-sm min-h-[44px]'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Install App</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#111216] border border-[#D4AF37]/25 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold font-display text-[#F4F1EA]">
                  Install EM BOT on Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F1EA] hover:bg-[#1F222A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                1. Open your browser menu or Share icon.<br />
                2. Select <strong className="text-[#F4F1EA]">Add to Home Screen</strong> or <strong className="text-[#F4F1EA]">Install App</strong>.<br />
                3. Launch EM BOT full screen like a native mobile trading terminal.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#1F222A] text-[#F4F1EA] text-sm font-medium hover:bg-[#2C303B] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
