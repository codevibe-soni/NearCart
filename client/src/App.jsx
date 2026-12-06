import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import ProtectedRoute from './components/ProtectedRoute';
import PublicOnlyRoute from './components/PublicOnlyRoute';
import SplashScreen from './components/SplashScreen';

const CHUNK_RELOAD_KEY = 'nearcart_chunk_reload_at';
const CHUNK_RELOAD_WINDOW_MS = 15000;

export const lazyWithRetry = (importFn) =>
  lazy(() =>
    importFn().catch((error) => {
      const message = error?.message || '';
      const isChunkError =
        error?.name === 'ChunkLoadError' ||
        message.includes('Failed to fetch dynamically imported module') ||
        message.includes('Importing a module script failed') ||
        message.includes('Loading chunk');

      if (isChunkError && typeof window !== 'undefined') {
        try {
          const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
          if (!lastReload || Date.now() - lastReload > CHUNK_RELOAD_WINDOW_MS) {
            window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {
          // Ignore sessionStorage errors and let ErrorBoundary render fallback
        }
      }

      throw error;
    })
  );

// Lazy-loaded routes for performance & bundle splitting
const Home = lazyWithRetry(() => import('./pages/Home'));
const Login = lazyWithRetry(() => import('./pages/Login'));
const Register = lazyWithRetry(() => import('./pages/Register'));
const Student = lazyWithRetry(() => import('./pages/Student'));
const Unauthorized = lazyWithRetry(() => import('./pages/Unauthorized'));
const NotFound = lazyWithRetry(() => import('./pages/NotFound'));
const ShopDetails = lazyWithRetry(() => import('./pages/student/ShopDetails'));
const ProductDetails = lazyWithRetry(() => import('./pages/student/ProductDetails'));
const CartPage = lazyWithRetry(() => import('./pages/student/CartPage'));
const CheckoutPage = lazyWithRetry(() => import('./pages/student/CheckoutPage'));
const OrderSuccessPage = lazyWithRetry(() => import('./pages/student/OrderSuccessPage'));
const OrderHistoryPage = lazyWithRetry(() => import('./pages/student/OrderHistoryPage'));
const OrderDetailsPage = lazyWithRetry(() => import('./pages/student/OrderDetailsPage'));
const NotificationsPage = lazyWithRetry(() => import('./pages/NotificationsPage'));
const Shopkeeper = lazyWithRetry(() => import('./pages/Shopkeeper'));
const Delivery = lazyWithRetry(() => import('./pages/Delivery'));
const Admin = lazyWithRetry(() => import('./pages/Admin'));
const About = lazyWithRetry(() => import('./pages/About'));
const Profile = lazyWithRetry(() => import('./pages/Profile'));
const SetPassword = lazyWithRetry(() => import('./pages/SetPassword'));
import NearCartLoader from './components/NearCartLoader';

const PageFallback = () => (
  <NearCartLoader fullScreen={true} message="Loading NearCart..." />
);

function App() {
  return (
    <>
      <SplashScreen />
      <BrowserRouter>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<MainLayout />}>
            <Route index element={<Home />} />
            <Route
              path="login"
              element={
                <PublicOnlyRoute>
                  <Login />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="register"
              element={
                <PublicOnlyRoute>
                  <Register />
                </PublicOnlyRoute>
              }
            />
            <Route path="unauthorized" element={<Unauthorized />} />
            <Route path="about" element={<About />} />
            <Route path="profile" element={<Profile />} />
            <Route
              path="set-password"
              element={
                <ProtectedRoute>
                  <SetPassword />
                </ProtectedRoute>
              }
            />

            {/* Protected Student Routes */}
            <Route
              path="student"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <Student />
                </ProtectedRoute>
              }
            />
            <Route
              path="student/shops/:id"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <ShopDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="student/products/:id"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <ProductDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="cart"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <CartPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="checkout"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <CheckoutPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="orders"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <OrderHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="orders/:orderId"
              element={
                <ProtectedRoute allowedRoles={['STUDENT', 'SHOPKEEPER', 'ADMIN', 'DELIVERY_BOY']}>
                  <OrderDetailsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="orders/:orderId/success"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <OrderSuccessPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="notifications"
              element={
                <ProtectedRoute allowedRoles={['STUDENT', 'SHOPKEEPER', 'ADMIN', 'DELIVERY_BOY']}>
                  <NotificationsPage />
                </ProtectedRoute>
              }
            />

            {/* Staff & Admin Protected Routes */}
            <Route
              path="shopkeeper"
              element={
                <ProtectedRoute allowedRoles={['SHOPKEEPER']}>
                  <Shopkeeper />
                </ProtectedRoute>
              }
            />
            <Route
              path="delivery"
              element={
                <ProtectedRoute allowedRoles={['DELIVERY_BOY']}>
                  <Delivery />
                </ProtectedRoute>
              }
            />
            <Route
              path="admin"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Admin />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
   </> );
}

export default App;
