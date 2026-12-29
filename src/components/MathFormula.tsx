import { useEffect, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { INDICATOR_META, IndicatorKey } from '../constants/indicatorMeta';

export interface MathFormulaProps {
  tex: string;
  display?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Safe KaTeX formula renderer using katex.render() directly into a DOM ref.
 */
export function MathFormula({
  tex,
  display = false,
  className = '',
  ariaLabel,
}: MathFormulaProps) {
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      katex.render(tex, el, {
        displayMode: display,
        throwOnError: false,
        trust: false,
        strict: 'ignore',
      });
    } catch {
      el.textContent = tex;
    }
  }, [tex, display]);

  return (
    <span
      ref={containerRef}
      role="math"
      aria-label={ariaLabel ?? tex}
      className={`${display ? 'block overflow-x-auto py-1' : 'inline-block align-baseline'} ${className}`}
    />
  );
}

export interface IndicatorSymbolProps {
  id: IndicatorKey;
  className?: string;
  /** Optional custom suffix appended after KaTeX symbol (e.g. " TB") */
  suffix?: string;
  /** Hide native title tooltip if parent element already provides one */
  hideTooltip?: boolean;
}

/**
 * One Truth indicator symbol component: reads canonical KaTeX expression
 * and plain-language tooltip directly from INDICATOR_META.
 */
export function IndicatorSymbol({
  id,
  className = '',
  suffix,
  hideTooltip = false,
}: IndicatorSymbolProps) {
  const meta = INDICATOR_META[id];
  return (
    <span
      title={hideTooltip ? undefined : meta.tooltip}
      className={`inline-flex items-baseline gap-0.5 ${hideTooltip ? '' : 'cursor-help'} ${className}`}
    >
      <MathFormula tex={meta.tex} ariaLabel={meta.label} />
      {suffix && <span>{suffix}</span>}
    </span>
  );
}
