import { useEffect, useId, useRef, useState } from 'react';

export interface EstimatedValueProps {
  text: string;
  explanation: string;
  className?: string;
}

export function EstimatedValue({ text, explanation, className }: EstimatedValueProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();

  const displayText = text.startsWith('~') ? text : `~${text}`;

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (wrapRef.current && target instanceof Node && !wrapRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const wrapperClass = className
    ? `est-wrap${open ? ' is-open' : ''} ${className}`
    : `est-wrap${open ? ' is-open' : ''}`;

  return (
    <span ref={wrapRef} className={wrapperClass}>
      <button
        type="button"
        className="est-trigger app-focus tab-nums relative after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1.5"
        aria-describedby={tooltipId}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{displayText}</span>
      </button>
      <span id={tooltipId} role="tooltip" className="est-tip">
        {explanation}
      </span>
    </span>
  );
}
