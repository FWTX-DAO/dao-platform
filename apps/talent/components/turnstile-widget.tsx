"use client";

import Script from "next/script";
import * as React from "react";

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "0x4AAAAAAEJMjbIIEzRQdXRp";
const TURNSTILE_ACTION = "turnstile-spin-v1";

type TurnstileApi = {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      appearance: "always";
      theme: "dark";
      size: "flexible";
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
    },
  ): string;
  remove(widgetId: string): void;
  reset(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function TurnstileWidget({
  onToken,
  resetVersion,
}: {
  onToken: (token: string) => void;
  resetVersion: number;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<string | null>(null);

  const renderWidget = React.useCallback(() => {
    if (!containerRef.current || !window.turnstile || widgetIdRef.current) return;

    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: TURNSTILE_SITE_KEY,
      action: TURNSTILE_ACTION,
      appearance: "always",
      theme: "dark",
      size: "flexible",
      callback: onToken,
      "error-callback": () => onToken(""),
      "expired-callback": () => onToken(""),
    });
  }, [onToken]);

  React.useEffect(() => {
    onToken("");
    return () => {
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
      widgetIdRef.current = null;
    };
  }, [onToken]);

  React.useEffect(() => {
    if (!widgetIdRef.current || !window.turnstile) return;
    window.turnstile.reset(widgetIdRef.current);
    onToken("");
  }, [onToken, resetVersion]);

  return (
    <div className="turnstile-check">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onLoad={renderWidget}
        onReady={renderWidget}
      />
      <p className="turnstile-label">[ HUMAN VERIFICATION ]</p>
      <div
        ref={containerRef}
        className="turnstile-widget"
        data-action="turnstile-spin-v1"
      />
    </div>
  );
}
