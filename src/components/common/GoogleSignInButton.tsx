import { useEffect, useRef } from 'react';
import { authApi } from '../../api/authApi';
import { extractApiErrorMessage } from '../../api/axiosClient';
import type { GoogleAuthResponse } from '../../types/auth.types';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize: (options: {
    client_id: string;
    nonce: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      theme: 'outline';
      size: 'large';
      text: 'continue_with';
      shape: 'rectangular';
      width: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

interface GoogleSignInButtonProps {
  role: 'Employee' | 'Manager';
  flow: 'login' | 'signup';
  invitationCode?: string;
  onAuthenticated: (result: GoogleAuthResponse) => void;
  onError: (message: string) => void;
}

let scriptPromise: Promise<void> | null = null;

function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts.id) resolve();
      else reject(new Error('Google sign-in could not be initialized. Please try again.'));
    };
    script.onerror = () => reject(new Error('Google sign-in could not be loaded. Check your connection and try again.'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    scriptPromise = null;
    throw error;
  });

  return scriptPromise;
}

export function GoogleSignInButton({
  role,
  flow,
  invitationCode,
  onAuthenticated,
  onError,
}: GoogleSignInButtonProps) {
  const buttonContainer = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onAuthenticated, onError });
  const processing = useRef(false);

  useEffect(() => {
    handlers.current = { onAuthenticated, onError };
  }, [onAuthenticated, onError]);

  useEffect(() => {
    let active = true;

    const initializeButton = async () => {
      try {
        const [config] = await Promise.all([
          authApi.getGoogleConfig(),
          loadGoogleIdentityServices(),
        ]);
        if (!active || !buttonContainer.current || !window.google) return;

        window.google.accounts.id.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          callback: (response) => {
            if (!response.credential || processing.current) {
              if (!response.credential) {
                handlers.current.onError('Google sign-in was cancelled or did not return a credential. Please try again.');
              }
              return;
            }

            processing.current = true;
            void authApi.googleAuthenticate({
              credential: response.credential,
              nonce: config.nonce,
              role,
              flow,
              invitationCode: invitationCode?.trim() || undefined,
            }).then((result) => {
              if (active) handlers.current.onAuthenticated(result);
            }).catch((error: unknown) => {
              if (active) handlers.current.onError(extractApiErrorMessage(error));
            }).finally(() => {
              processing.current = false;
            });
          },
        });

        const width = Math.min(
          400,
          Math.max(200, Math.floor(buttonContainer.current.getBoundingClientRect().width))
        );
        window.google.accounts.id.renderButton(buttonContainer.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width,
        });
      } catch (error) {
        if (active) {
          handlers.current.onError(
            error instanceof Error ? error.message : 'Google sign-in could not be initialized.'
          );
        }
      }
    };

    void initializeButton();
    return () => {
      active = false;
      buttonContainer.current?.replaceChildren();
    };
  }, [flow, invitationCode, role]);

  return <div ref={buttonContainer} style={{ display: 'flex', justifyContent: 'center', minHeight: 40 }} />;
}
