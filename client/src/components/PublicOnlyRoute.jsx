import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NearCartLoader from './NearCartLoader';

export default function PublicOnlyRoute({ children }) {
  const { user, loading, isAuthenticated, hasSessionHint } = useAuth();

  if (loading && hasSessionHint) {
    return <NearCartLoader fullScreen={true} message="Restoring your session..." />;
  }


  if (isAuthenticated && user) {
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

    return <Navigate to={getRolePath(user.role)} replace />;
  }

  return children;
}
