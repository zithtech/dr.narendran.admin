import { Check, Copy, X } from 'lucide-react';
import { type MouseEvent, useEffect, useState } from 'react';

import { copyText } from '../../utils/copyText';
import { cx } from './primitives';

const FEEDBACK_MS = 1800;

/**
 * A record code with a copy button that appears while the code is hovered (or the
 * button has keyboard focus; always on touch screens). "Copied" shows beside it.
 */
export function CopyableCode({
  code,
  label,
  className,
  codeClassName,
}: {
  code: string;
  /** What is copied, for the button's name, e.g. "patient code". */
  label: string;
  className?: string;
  codeClassName?: string;
}) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const copy = async (event: MouseEvent) => {
    // Rows and cards open the record on click; copying must not.
    event.stopPropagation();
    setResult((await copyText(code)) ? 'copied' : 'failed');
  };

  return (
    <span className={cx('group/code inline-flex max-w-full items-center gap-1', className)}>
      <span className={cx('truncate', codeClassName)} title={code}>
        {code}
      </span>
      {!result && (
        <button
          type="button"
          onClick={(event) => {
            void copy(event);
          }}
          title={`Copy ${label}`}
          aria-label={`Copy ${label} ${code}`}
          className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-slate-500 opacity-0 transition-opacity group-hover/code:opacity-100 hover:bg-slate-200 hover:text-slate-900 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-indigo-500 [@media(hover:none)]:opacity-100"
        >
          <Copy size={11} aria-hidden="true" />
        </button>
      )}
      <span
        role="status"
        className="inline-flex shrink-0 items-center font-sans text-[10.5px] leading-none font-semibold empty:-ml-1"
      >
        {result === 'copied' && (
          <span className="inline-flex items-center gap-0.5 text-emerald-700">
            <Check size={11} aria-hidden="true" />
            Copied
          </span>
        )}
        {result === 'failed' && (
          <span className="inline-flex items-center gap-0.5 text-red-600">
            <X size={11} aria-hidden="true" />
            Not copied
          </span>
        )}
      </span>
    </span>
  );
}
