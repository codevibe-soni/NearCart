import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api, { setApiSessionGuard } from '../services/api';
import { clearPrivateCaches } from '../services/offlineCache';

const AuthContext = createContext();

// Non-sensitive UI hints only: never stores tokens, passwords, or authoritative permissions.
const SESSION_HINT_KEY = 'nearcart_ui_session_hint';
const UI_SHELL_KEY = 'nearcart_ui_shell';

const readSessionHint = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
};

const readUiShell = () => {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(UI_SHELL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const writeSessionHint = (present) => {
  try {
    if (typeof window === 'undefined') return;
    if (present) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
};

const writeUiShell = (shell) => {
  try {
    if (typeof window === 'undefined') return;
    if (shell) {
      window.localStorage.setItem(UI_SHELL_KEY, JSON.stringify(shell));
    } else {
      window.localStorage.removeItem(UI_SHELL_KEY);
    }
  } catch {
    // Ignore storage errors
  }
};

// Shared in-flight promise prevents duplicate /auth/me calls (StrictMode, concurrent callers)
let inFlightMePromise = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchMeWithRetry = async () => {
  const retryDelays = [1200, 2500];
  let lastError = null;

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      return await api.get('/auth/me');
    } catch (error) {
      lastError = error;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw error;
      }
      const isTransient = error?.isNetworkError || error?.isTimeout || (error?.status >= 500 && error?.status < 600);
      if (!isTransient || attempt === retryDelays.length) {
        throw error;
      }
      await sleep(retryDelays[attempt]);
    }
  }

  throw lastError;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hasSessionHint, setHasSessionHint] = useState(readSessionHint);
  const [uiShell, setUiShell] = useState(readUiShell);
  const [sessionVerified, setSessionVerified] = useState(false);
  const [sessionError, setSessionError] = useState(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const userRef = useRef(null);
  const uiShellRef = useRef(uiShell);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    uiShellRef.current = uiShell;
  }, [uiShell]);

  setApiSessionGuard({ hasSessionHint, sessionVerified });

  const setAuthenticatedUser = useCallback((nextUser) => {
    const prevAccountKey = uiShellRef.current?.accountKey || userRef.current?._id || null;
    userRef.current = nextUser;
    setUser(nextUser);
    setSessionError(null);

    if (nextUser) {
      // Account switch isolation: clear any previous account's private caches
      if (prevAccountKey && prevAccountKey !== nextUser._id) {
        clearPrivateCaches(nextUser._id);
      }
      const nextShell = {
        accountKey: nextUser._id,
        firstName: nextUser.name ? nextUser.name.split(' ')[0] : '',
        roleHint: nextUser.role,
      };
      uiShellRef.current = nextShell;
      setUiShell(nextShell);
      writeUiShell(nextShell);
      writeSessionHint(true);
      setHasSessionHint(true);
      setSessionVerified(true);
      setApiSessionGuard({ hasSessionHint: true, sessionVerified: true });
    } else {
      clearPrivateCaches();
      uiShellRef.current = null;
      setUiShell(null);
      writeUiShell(null);
      writeSessionHint(false);
      setHasSessionHint(false);
      setSessionVerified(false);
      setApiSessionGuard({ hasSessionHint: false, sessionVerified: false });
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (inFlightMePromise) {
      return inFlightMePromise;
    }

    inFlightMePromise = (async () => {
      try {
        setSessionError(null);
        const res = await fetchMeWithRetry();
        if (res?.success && res?.user) {
          setAuthenticatedUser(res.user);
          return res.user;
        }
        setAuthenticatedUser(null);
        return null;
      } catch (error) {
        const isTransient = error?.isNetworkError || error?.isTimeout || (error?.status >= 500 && error?.status < 600);
        if (isTransient) {
          // Preserve existing UI shell & hint on offline/cold-start errors
          setSessionError(error?.message || 'Unable to reach server. Please check your connection.');
          return userRef.current;
        }
        // Genuine 401 / invalid session
        setAuthenticatedUser(null);
        return null;
      } finally {
        setLoading(false);
        inFlightMePromise = null;
      }
    })();

    return inFlightMePromise;
  }, [setAuthenticatedUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (readSessionHint()) {
        refreshUser();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      if (userRef.current !== null || readSessionHint() || uiShellRef.current !== null) {
        setAuthenticatedUser(null);
      }
    };
    window.addEventListener('nearcart:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('nearcart:unauthorized', handleUnauthorized);
  }, [setAuthenticatedUser]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    if (res.success && res.user) {
      setAuthenticatedUser(res.user);
      setLoading(false);
    }
    return res;
  };

  const register = async (name, email, phone, password, customerType = 'STUDENT') => {
    const res = await api.post('/auth/register', { name, email, phone, password, customerType });
    if (res.success && res.user) {
      setAuthenticatedUser(res.user);
      setLoading(false);
    }
    return res;
  };

  const googleLogin = async (googlePayload) => {
    const res = await api.post('/auth/google', googlePayload);
    if (res.success && res.user) {
      setAuthenticatedUser(res.user);
      setLoading(false);
    }
    return res;
  };

  const setPassword = async (password) => {
    const res = await api.post('/auth/set-password', { password });
    if (res.success && res.user) {
      setAuthenticatedUser(res.user);
    }
    return res;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setAuthenticatedUser(null);
    }
  };

  const retryAuth = useCallback(() => {
    setLoading(true);
    return refreshUser();
  }, [refreshUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        hasSessionHint,
        uiShell,
        sessionVerified,
        isOnline,
        sessionError,
        retryAuth,
        login,
        register,
        googleLogin,
        setPassword,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
