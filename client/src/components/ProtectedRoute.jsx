import React from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NearCartLoader from './NearCartLoader';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading, isAuthenticated, hasSessionHint, uiShell, sessionError, isOnline, retryAuth } = useAuth();
  const location = useLocation();

  // Returning user with cached UI shell: render dashboard shell immediately while /auth/me verifies in background
  // or while offline (read-only cached view). Backend still enforces all authorization and writes are blocked offline.
  const canRenderReturningShell =
    !isAuthenticated &&
    hasSessionHint &&
    uiShell &&
    (!allowedRoles || allowedRoles.includes(uiShell.roleHint));

  const NeutralDashboardShell = ({ showRetry }) => (
    <div className="container" style={{ padding: '2rem 1rem' }}>
      <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ height: '1.35rem', width: '180px', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '0.5rem' }} />
            <div style={{ height: '0.9rem', width: '240px', background: '#f1f5f9', borderRadius: '0.35rem' }} />
          </div>
          {showRetry && (
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
              <button type="button" onClick={retryAuth} className="btn-primary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
                Retry
              </button>
              <Link to="/login" state={{ from: location }} className="btn-secondary" style={{ textDecoration: 'none', padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
                Go to Login
              </Link>
            </div>
          )}
        </div>
        {showRetry && sessionError && (
          <p style={{ margin: '0.75rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            {sessionError}
          </p>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem' }}>
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="glass-card" style={{ padding: '1.25rem', minHeight: '140px', background: '#f8fafc', opacity: 0.7 }}>
            <div style={{ height: '1rem', width: '60%', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '0.75rem' }} />
            <div style={{ height: '0.8rem', width: '85%', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '0.5rem' }} />
            <div style={{ height: '0.8rem', width: '50%', background: '#e2e8f0', borderRadius: '0.35rem' }} />
          </div>
        ))}
      </div>
    </div>
  );

  if (loading) {
    if (canRenderReturningShell) {
      return children;
    }
    if (hasSessionHint) {
      return <NeutralDashboardShell showRetry={false} />;
    }
    return (
      <NearCartLoader
        fullScreen={true}
        message="Loading NearCart..."
      />
    );
  }

  if (!isAuthenticated && (sessionError || !isOnline) && canRenderReturningShell) {
    return children;
  }

  if (!isAuthenticated && (sessionError || !isOnline) && hasSessionHint) {
    return <NeutralDashboardShell showRetry={true} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
