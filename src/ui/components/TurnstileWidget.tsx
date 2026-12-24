import { useEffect, useRef } from 'react';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TURNSTILE_SCRIPT_ATTR = 'data-cf-turnstile';

interface TurnstileRenderOptions {
  readonly sitekey: string;
  readonly action: string;
  readonly theme: 'light' | 'dark';
  readonly language: 'es' | 'en';
  readonly callback: (token: string) => void;
  readonly 'expired-callback': () => void;
  readonly 'error-callback': () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileWidgetProps {
  readonly siteKey: string;
  readonly theme: 'light' | 'dark';
  readonly locale: 'es' | 'en';
  readonly resetKey: number;
  readonly onTokenChange: (token: string | null) => void;
}

function loadTurnstileScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.turnstile !== undefined) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[${TURNSTILE_SCRIPT_ATTR}="1"]`,
    );
    if (existing !== null) {
      if (window.turnstile !== undefined) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Turnstile failed to load.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute(TURNSTILE_SCRIPT_ATTR, '1');
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('Turnstile failed to load.')), {
      once: true,
    });
    document.head.appendChild(script);
  });
}

/**
 * Explicit-render Cloudflare Turnstile widget with single-use token reset support.
 * Loads the script lazily only when a Turnstile site key is configured.
 */
export function TurnstileWidget({
  siteKey,
  theme,
  locale,
  resetKey,
  onTokenChange,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    let active = true;
    const container = containerRef.current;
    if (container === null || siteKey.trim().length === 0) {
      return undefined;
    }

    void loadTurnstileScript()
      .then(() => {
        if (!active || containerRef.current === null || window.turnstile === undefined) {
          return;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: 'cloud_auth',
          theme,
          language: locale,
          callback: (token) => {
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            onTokenChangeRef.current(null);
          },
          'error-callback': () => {
            onTokenChangeRef.current(null);
          },
        });
      })
      .catch(() => {
        if (active) {
          onTokenChangeRef.current(null);
        }
      });

    return () => {
      active = false;
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      if (widgetId !== null && window.turnstile !== undefined) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // Ignore teardown errors if script already unloaded.
        }
      }
    };
  }, [siteKey, theme, locale]);

  useEffect(() => {
    if (resetKey <= 0) {
      return;
    }
    const widgetId = widgetIdRef.current;
    onTokenChangeRef.current(null);
    if (widgetId !== null && window.turnstile !== undefined) {
      try {
        window.turnstile.reset(widgetId);
      } catch {
        // Ignore reset errors if widget was already removed.
      }
    }
  }, [resetKey]);

  return (
    <div
      ref={containerRef}
      data-testid="turnstile-widget"
      className="min-h-[65px] overflow-x-auto"
    />
  );
}
