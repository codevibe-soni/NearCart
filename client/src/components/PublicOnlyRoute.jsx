import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NearCartLoader from './NearCartLoader';

export default function PublicOnlyRoute({ children }) {
  const { user, isAuthenticated, hasSessionHint, uiShell } = useAuth();

  const getRolePath = (role) => {
    switch (role) {
      case 'STUDENT':
        return '/student';
      case 'SHOPKEEPER':
        return '/shopkeeper';
      case 'DELIVERY_BOY':
        return '/delivery';
      case 'ADMIN':
        return '/admin';
      default:
        return '/student';
    }
  };

  if (isAuthenticated && user) {
    return <Navigate to={getRolePath(user.role)} replace />;
  }

  // Returning user opening /login or /: redirect immediately to their last dashboard shell while /auth/me verifies in background
  if (hasSessionHint && uiShell?.roleHint) {
    return <Navigate to={getRolePath(uiShell.roleHint)} replace />;
  }

  return children;
}
