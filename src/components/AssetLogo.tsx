import { useState } from 'react';
import { AssetCategory, AssetItem } from '../types/asset';
import { getSafeImageUrl, isValidEvmAddress } from '../utils/security';

interface AssetLogoProps {
  asset: AssetItem;
  sizeClass?: string;
}

const KNOWN_ICON_COLORS: Record<string, { bg: string; fg: string; text?: string }> = {
  BTC: { bg: '#F7931A', fg: '#FFFFFF' },
  ETH: { bg: '#627EEA', fg: '#FFFFFF' },
  BNB: { bg: '#F3BA2F', fg: '#FFFFFF' },
  SOL: { bg: '#0F172A', fg: '#14F195', text: 'SOL' },
  USDC: { bg: '#2775CA', fg: '#FFFFFF', text: '$' },
  FDUSD: { bg: '#10B981', fg: '#052E16', text: 'FD' },
  PAXG: { bg: '#CA8A04', fg: '#FFFFFF', text: 'AU' },
  ANBT: { bg: '#D97757', fg: '#18181B', text: 'A' },
  'BRK.B': { bg: '#1E3A8A', fg: '#FFFFFF', text: 'BH' },
};

const CATEGORY_FALLBACK_COLORS: Record<AssetCategory, string> = {
  [AssetCategory.CRYPTO]: '#4F46E5',
  [AssetCategory.DEFI]: '#0891B2',
  [AssetCategory.TRADFI]: '#B45309',
};

function FallbackSvgLogo({ asset, sizeClass }: { asset: AssetItem; sizeClass: string }) {
  const symbol = asset.symbol.toUpperCase();

  if (symbol === 'BTC') {
    return (
      <svg viewBox="0 0 36 36" className={sizeClass} aria-hidden="true">
        <circle cx="18" cy="18" r="18" fill="#F7931A" />
        <path
          d="M24.6 15.8c.4-2.4-1.5-3.7-4-4.6l.8-3.3-2-.5-.8 3.2c-.5-.1-1.1-.3-1.6-.4l.8-3.2-2-.5-.8 3.3c-.4-.1-.9-.2-1.3-.3l-2.8-.7-.5 2.1s1.5.3 1.4.4c.8.2 1 .7.9 1.2l-.9 3.8c.1 0 .1 0 .2.1h-.2l-1.3 5.3c-.1.2-.4.6-.9.5 0 0-1.4-.4-1.4-.4l-1 2.3 2.6.7c.5.1 1 .3 1.4.4l-.8 3.3 2 .5.8-3.3c.5.1 1.1.3 1.6.4l-.8 3.3 2 .5.8-3.3c3.4.6 6 .4 7.1-2.7.9-2.5 0-3.9-1.8-4.8 1.3-.3 2.3-1.2 2.5-3zm-4.5 6.3c-.6 2.5-4.8 1.1-6.2.8l1.1-4.4c1.4.3 5.7 1 5.1 3.6zm.6-6.4c-.6 2.3-4.1 1.1-5.2.8l1-4c1.1.3 4.8.8 4.2 3.2z"
          fill="#FFF"
        />
      </svg>
    );
  }

  if (symbol === 'ETH') {
    return (
      <svg viewBox="0 0 36 36" className={sizeClass} aria-hidden="true">
        <circle cx="18" cy="18" r="18" fill="#627EEA" />
        <path d="M18.5 7v8.1l6.9 3.1L18.5 7z" fill="#FFF" fillOpacity="0.65" />
        <path d="M18.5 7l-6.9 11.2 6.9-3.1V7z" fill="#FFF" />
        <path d="M18.5 23.5v5.5l6.9-9.5-6.9 4z" fill="#FFF" fillOpacity="0.65" />
        <path d="M18.5 29v-5.5l-6.9-4 6.9 9.5z" fill="#FFF" />
        <path d="M18.5 22.2l6.9-4-6.9-3.1v7.1z" fill="#FFF" fillOpacity="0.25" />
        <path d="M11.6 18.2l6.9 4v-7.1l-6.9 3.1z" fill="#FFF" fillOpacity="0.65" />
      </svg>
    );
  }

  if (symbol === 'BNB') {
    return (
      <svg viewBox="0 0 36 36" className={sizeClass} aria-hidden="true">
        <circle cx="18" cy="18" r="18" fill="#F3BA2F" />
        <path
          d="M13.6 16.2L18 11.8l4.4 4.4 2.6-2.6L18 6.6l-7 7 2.6 2.6zm-7 1.8l2.6-2.6 2.6 2.6-2.6 2.6-2.6-2.6zm7 1.8L18 24.2l4.4-4.4 2.6 2.6-7 7-7-7 2.6-2.6zm10.6-1.8l2.6-2.6 2.6 2.6-2.6 2.6-2.6-2.6zM20.6 18L18 15.4 15.4 18 18 20.6 20.6 18z"
          fill="#FFF"
        />
      </svg>
    );
  }

  const preset = KNOWN_ICON_COLORS[symbol];
  const bg = preset?.bg ?? CATEGORY_FALLBACK_COLORS[asset.category];
  const fg = preset?.fg ?? '#FFFFFF';
  const label = preset?.text ?? symbol.slice(0, 4);
  const fontSize = label.length > 3 ? 8.5 : label.length === 3 ? 9.5 : 11.5;

  return (
    <svg viewBox="0 0 36 36" className={sizeClass} aria-hidden="true">
      <circle cx="18" cy="18" r="18" fill={bg} />
      <circle cx="18" cy="18" r="14.5" fill="none" stroke={fg} strokeOpacity="0.24" strokeWidth="1" />
      <text
        x="18"
        y="21.5"
        textAnchor="middle"
        fill={fg}
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="700"
        fontSize={fontSize}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * Safe React logo component: validates HTTPS image host, sets no-referrer,
 * and falls back cleanly to declarative JSX SVG on error without innerHTML or inline handlers.
 */
export function AssetLogo({ asset, sizeClass = 'w-9 h-9' }: AssetLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const upper = asset.symbol.toUpperCase();
  const skipExternal = upper === 'BTC' || upper === 'ETH' || upper === 'BNB' || upper === 'ANBT' || upper === 'BRK.B';

  let candidateUrl: string | null = null;
  if (!skipExternal && !imgFailed) {
    const validatedCustom = getSafeImageUrl(asset.logoUrl);
    if (validatedCustom) {
      candidateUrl = validatedCustom;
    } else if (isValidEvmAddress(asset.contractAddress)) {
      candidateUrl = getSafeImageUrl(
        `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/${asset.contractAddress}/logo.png`
      );
    } else {
      const clean = upper.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (clean) {
        candidateUrl = getSafeImageUrl(`https://assets.coincap.io/assets/icons/${clean}@2x.png`);
      }
    }
  }

  if (!candidateUrl || imgFailed) {
    return <FallbackSvgLogo asset={asset} sizeClass={sizeClass} />;
  }

  return (
    <img
      src={candidateUrl}
      alt={`Logo ${asset.symbol}`}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} rounded-full object-cover bg-slate-100`}
    />
  );
}
