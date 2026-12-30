import React, { useEffect, useRef } from 'react';
import { apiFetch, setStoredToken } from '@/lib/api';
import type { UserSummary } from '@shared/types';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, cfg: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export function GoogleSignInButton({
  clientId,
  onSuccess,
  onError,
}: {
  clientId: string | null;
  onSuccess: (user: UserSummary) => void;
  onError?: (msg: string) => void;
}) {
  const btnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!clientId || !btnRef.current) return;
    let cancelled = false;
    const init = () => {
      if (cancelled || !btnRef.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          try {
            const res = await apiFetch<{ user: UserSummary; token?: string }>('/api/auth?action=google', {
              method: 'POST',
              body: JSON.stringify({
                credential,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
                countryCode: 'IN',
              }),
            });
            if (res.token) setStoredToken(res.token);
            onSuccess(res.user);
          } catch (err) {
            onError?.(err instanceof Error ? err.message : 'Google sign-in failed');
          }
        },
      });
      btnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(btnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 240,
      });
    };
    init();
    const timer = window.setInterval(() => {
      if (window.google?.accounts?.id) {
        init();
        window.clearInterval(timer);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [clientId, onSuccess, onError]);

  if (!clientId) {
    return (
      <div className="text-xs n-muted px-3 py-2 rounded-xl border border-purple-500/20 bg-purple-500/5">
        Add <code className="text-purple-300 font-mono">VITE_GOOGLE_CLIENT_ID</code> &amp; Neon <code className="text-purple-300 font-mono">DATABASE_URL</code> to enable cross-device Google Sign-In.
      </div>
    );
  }
  return <div ref={btnRef} className="min-h-[40px]" />;
}
