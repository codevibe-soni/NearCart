import React from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NearCartLoader from './NearCartLoader';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading, isAuthenticated, hasSessionHint, sessionError, retryAuth } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <NearCartLoader
        fullScreen={true}
        message={hasSessionHint ? 'Restoring your session...' : 'Verifying authentication...'}
      />
    );
  }

  if (!isAuthenticated && sessionError && hasSessionHint) {
    return (
      <div className="container" style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
        <div className="glass-card" style={{ maxWidth: '460px', margin: '0 auto', padding: '2rem' }}>
          <h3 style={{ fontSize: '1.25rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
            Connection Delayed
          </h3>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
            {sessionError}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={retryAuth} className="btn-primary">
              Retry Connection
            </button>
            <Link to="/login" state={{ from: location }} className="btn-secondary" style={{ textDecoration: 'none' }}>
              Go to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
