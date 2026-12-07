import React, { useEffect, useState } from 'react';
import NearCartLogo from './NearCartLogo';
import './SplashScreen.css';

export default function SplashScreen() {
  const [shouldSkipSplash] = useState(() => {
    try {
      if (typeof window === 'undefined') return true;
      return (
        window.sessionStorage.getItem('nearcart_splash_shown') === '1' ||
        window.localStorage.getItem('nearcart_ui_session_hint') === '1'
      );
    } catch {
      return false;
    }
  });

  const [showText, setShowText] = useState(false);
  const [hide, setHide] = useState(shouldSkipSplash);
  const [finished, setFinished] = useState(shouldSkipSplash);

  useEffect(() => {
    if (shouldSkipSplash) return;
    const textTimer = setTimeout(() => setShowText(true), 800);
    const finishTimer = setTimeout(() => setFinished(true), 2000);
    const hideTimer = setTimeout(() => {
      try {
        window.sessionStorage.setItem('nearcart_splash_shown', '1');
      } catch {
        // Ignore storage errors
      }
      setHide(true);
    }, 2500);
    return () => {
      clearTimeout(textTimer);
      clearTimeout(hideTimer);
      clearTimeout(finishTimer);
    };
  }, [shouldSkipSplash]);

  if (hide) return null;

  return (
    <div className={`splash-overlay ${finished ? 'finished' : ''}`} data-testid="splash-screen">
      <div className="splash-content">
        <div className="logo-wrapper">
          <NearCartLogo size="large" showText={false} variant="light" />
        </div>
        {showText && (
          <div className="brand-name" aria-label="NearCart">
            {Array.from('NearCart').map((char, idx) => (
              <span key={idx} className="brand-letter" style={{ animationDelay: `${0.1 * idx}s` }}>
                {char}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
