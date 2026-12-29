import { useState } from 'react';
import { Bot } from 'lucide-react';

export const EM_BOT_LOGO_SRC = '/src/assets/images/em_bot_logo_1798048724995.jpg';
export const EM_BOT_HERO_SRC = '/src/assets/images/em_bot_hero_banner_1798048726001.jpg';
export const TRADER_AVATAR_SRC = '/src/assets/images/trader_avatar_1798048727320.jpg';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
}

export function BrandMark({ size = 'md' }: BrandMarkProps) {
  const [failed, setFailed] = useState(false);
  const dim = size === 'sm' ? 'w-9 h-9 rounded-lg' : size === 'lg' ? 'w-16 h-16 rounded-2xl' : 'w-11 h-11 rounded-xl';

  if (failed) {
    return (
      <div
        className={`${dim} bg-[#17191F] border border-[#D4AF37]/35 flex items-center justify-center shrink-0 text-[#E5C158]`}
      >
        <Bot className={size === 'lg' ? 'w-8 h-8' : 'w-5 h-5'} />
      </div>
    );
  }

  return (
    <img
      src={EM_BOT_LOGO_SRC}
      alt="EM BOT Futuristic Trading Robot Logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dim} object-cover shrink-0 border border-[#D4AF37]/30 bg-[#09090B]`}
    />
  );
}
