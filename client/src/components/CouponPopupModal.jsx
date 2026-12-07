import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag, Copy, Check, X, Store, Sparkles, ArrowRight } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const DISMISSED_STORAGE_PREFIX = 'nearcart_dismissed_coupons_';

const getDismissedIds = (userId) => {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${DISMISSED_STORAGE_PREFIX}${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveDismissedId = (userId, couponId) => {
  if (!userId || !couponId) return;
  try {
    const current = getDismissedIds(userId);
    if (!current.includes(couponId)) {
      localStorage.setItem(
        `${DISMISSED_STORAGE_PREFIX}${userId}`,
        JSON.stringify([...current, couponId])
      );
    }
  } catch {
    // Ignore storage quota errors
  }
};

export default function CouponPopupModal() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [activeCoupon, setActiveCoupon] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !user?._id || user?.role !== 'STUDENT') return;

    let cancelled = false;

    const loadCoupons = async () => {
      try {
        const res = await api.get('/orders/available-coupons');
        if (cancelled || !res?.success || !Array.isArray(res.coupons)) return;

        const nowMs = Date.now();
        const dismissed = new Set(getDismissedIds(user._id));

        const eligible = res.coupons.filter((c) => {
          if (!c?._id || dismissed.has(c._id)) return false;
          const startMs = new Date(c.startDate).getTime();
          const endMs = new Date(c.endDate).getTime();
          if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
          return startMs <= nowMs && endMs >= nowMs;
        });

        // Show one popup at a time (most recently created eligible coupon)
        if (eligible.length > 0) {
          setActiveCoupon(eligible[0]);
        }
      } catch {
        // Fail silently so dashboard shopping flow is never interrupted
      }
    };

    loadCoupons();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?._id, user?.role]);

  const handleDismiss = useCallback(() => {
    if (activeCoupon?._id && user?._id) {
      saveDismissedId(user._id, activeCoupon._id);
    }
    setActiveCoupon(null);
  }, [activeCoupon, user?._id]);

  const handleCopyCode = async () => {
    if (!activeCoupon?.code) return;
    try {
      await navigator.clipboard.writeText(activeCoupon.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleUseCoupon = () => {
    if (!activeCoupon) return;
    const targetCoupon = activeCoupon;
    if (targetCoupon._id && user?._id) {
      saveDismissedId(user._id, targetCoupon._id);
    }
    setActiveCoupon(null);

    if (targetCoupon.couponType === 'SHOP_SPECIFIC' && targetCoupon.shopId) {
      navigate(`/student/shops/${targetCoupon.shopId}`);
    } else {
      navigate('/student');
      window.scrollTo({ top: 320, behavior: 'smooth' });
    }
  };

  if (!activeCoupon) return null;

  const discountLabel =
    activeCoupon.discountType === 'PERCENTAGE'
      ? `${activeCoupon.discountValue}% OFF`
      : `₹${activeCoupon.discountValue} OFF`;

  const expiryLabel = activeCoupon.endDate
    ? new Date(activeCoupon.endDate).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Available Coupon"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={handleDismiss}
    >
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '1.6rem',
          position: 'relative',
          background: '#ffffff',
          borderRadius: '1.15rem',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.25)',
          border: '1px solid rgba(99, 102, 241, 0.2)',
        }}
      >
        {/* Dismiss (X) Button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss coupon popup"
          style={{
            position: 'absolute',
            top: '0.9rem',
            right: '0.9rem',
            width: '2rem',
            height: '2rem',
            borderRadius: '50%',
            border: 'none',
            background: '#f1f5f9',
            color: '#475569',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#4f46e5', fontWeight: 800, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '0.6rem' }}>
          <Sparkles size={16} /> Special Offer Available
        </div>

        <div style={{ fontSize: '1.85rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.15, marginBottom: '0.35rem' }}>
          {discountLabel}
        </div>

        {activeCoupon.description && (
          <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.88rem', color: '#475569', lineHeight: 1.45 }}>
            {activeCoupon.description}
          </p>
        )}

        {/* Prominent Coupon Code Box */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            borderRadius: '0.75rem',
            background: '#f8fafc',
            border: '2px dashed #6366f1',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Tag size={18} color="#4f46e5" />
            <span style={{ fontSize: '1.15rem', fontWeight: 900, letterSpacing: '1.2px', color: '#1e293b' }}>
              {activeCoupon.code}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.4rem 0.75rem',
              borderRadius: '0.5rem',
              border: 'none',
              background: copied ? '#10b981' : '#4f46e5',
              color: '#ffffff',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        {/* Details */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.84rem', color: '#475569', marginBottom: '1.2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, color: '#0f172a' }}>
            <Store size={15} color="#4f46e5" />
            <span>{activeCoupon.shopName}</span>
          </div>
          {activeCoupon.minimumOrderAmount > 0 && (
            <div>Minimum order: <strong>₹{activeCoupon.minimumOrderAmount}</strong></div>
          )}
          {activeCoupon.maximumDiscount !== null && activeCoupon.maximumDiscount > 0 && (
            <div>Maximum discount: <strong>₹{activeCoupon.maximumDiscount}</strong></div>
          )}
          {expiryLabel && (
            <div>Valid until: <strong>{expiryLabel}</strong></div>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '0.65rem' }}>
          <button
            type="button"
            onClick={handleUseCoupon}
            className="btn-primary"
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              padding: '0.7rem 1rem',
              fontWeight: 700,
            }}
          >
            Use Coupon <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
