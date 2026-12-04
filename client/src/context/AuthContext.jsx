import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';

const AuthContext = createContext();

// Non-sensitive UI hint only: never stores tokens, passwords, userId, or role.
const SESSION_HINT_KEY = 'nearcart_ui_session_hint';

const readSessionHint = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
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
  const [sessionError, setSessionError] = useState(null);
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const setAuthenticatedUser = useCallback((nextUser) => {
    userRef.current = nextUser;
    setUser(nextUser);
    setSessionError(null);
    const hasUser = Boolean(nextUser);
    writeSessionHint(hasUser);
    setHasSessionHint(hasUser);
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
          // Preserve existing authenticated user & UI hint on temporary network/cold-start errors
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
    const handleUnauthorized = () => {
      if (userRef.current !== null || readSessionHint()) {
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
