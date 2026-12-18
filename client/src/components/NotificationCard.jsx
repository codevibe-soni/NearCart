import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import {
  ShoppingBag,
  Clock,
  AlertTriangle,
  Info,
  Check,
  CheckCircle,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';

export default function NotificationCard({
  notification,
  compact = false,
  onNotificationClick,
}) {
  const { user } = useAuth();
  const { acceptOrder, cancelOrder } = useNotifications();

  const [isAccepting, setIsAccepting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionError, setActionError] = useState('');
  const [justAccepted, setJustAccepted] = useState(false);
  const [justCancelled, setJustCancelled] = useState(false);

  // Extract related order details if present
  const order =
    typeof notification.relatedOrder === 'object'
      ? notification.relatedOrder
      : null;
  const orderId =
    order?._id ||
    (typeof notification.relatedOrder === 'string'
      ? notification.relatedOrder
      : null);

  // Shop Name resolution (comes from verified order-to-shop relationship in database)
  const dbShopName = order?.shop?.name || null;
  // Fallback pattern match from notification message if order was created earlier
  const msgShopMatch = notification.message?.match(/placed for ([^\.]+)/);
  const resolvedShopName =
    dbShopName || (msgShopMatch ? msgShopMatch[1].trim() : null);

  const orderNumber =
    order?.orderNumber ||
    notification.message?.match(/order\s+([#A-Za-z0-9_-]+)/i)?.[1] ||
    null;

  const customerName = order?.user?.name || null;
  const customerPhone =
    order?.customerPhone || order?.user?.phone || null;
  const customerDisplay = customerName
    ? customerPhone
      ? `${customerName} (${customerPhone})`
      : customerName
    : customerPhone || null;

  const totalAmount =
    typeof order?.totalAmount === 'number' ? order.totalAmount : null;

  // Compute live order status for display
  const rawStatus = justAccepted
    ? 'SHOP_ACCEPTED'
    : order?.orderStatus || 'PLACED';

  const formatTimestamp = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (compact) {
      return date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'ORDER':
        return (
          <ShoppingBag
            style={{
              width: compact ? '1rem' : '1.2rem',
              height: compact ? '1rem' : '1.2rem',
              color: 'var(--primary)',
            }}
          />
        );
      case 'DELIVERY':
        return (
          <Clock
            style={{
              width: compact ? '1rem' : '1.2rem',
              height: compact ? '1rem' : '1.2rem',
              color: '#10b981',
            }}
          />
        );
      case 'SYSTEM':
      case 'SHOP':
        return (
          <AlertTriangle
            style={{
              width: compact ? '1rem' : '1.2rem',
              height: compact ? '1rem' : '1.2rem',
              color: '#f59e0b',
            }}
          />
        );
      default:
        return (
          <Info
            style={{
              width: compact ? '1rem' : '1.2rem',
              height: compact ? '1rem' : '1.2rem',
              color: 'var(--primary)',
            }}
          />
        );
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'PLACED':
        return {
          label: 'Pending',
          bg: '#fef3c7',
          color: '#b45309',
          border: '#fde68a',
        };
      case 'SHOP_ACCEPTED':
        return {
          label: 'Accepted',
          bg: '#d1fae5',
          color: '#065f46',
          border: '#a7f3d0',
        };
      case 'PREPARING':
        return {
          label: 'Preparing',
          bg: '#e0f2fe',
          color: '#0369a1',
          border: '#bae6fd',
        };
      case 'READY_FOR_PICKUP':
        return {
          label: 'Ready for Pickup',
          bg: '#ede9fe',
          color: '#6d28d9',
          border: '#ddd6fe',
        };
      case 'DELIVERY_ASSIGNED':
        return {
          label: 'Delivery Assigned',
          bg: '#cffafe',
          color: '#0e7490',
          border: '#a5f3fc',
        };
      case 'PICKED_UP':
        return {
          label: 'Picked Up',
          bg: '#dbeafe',
          color: '#1d4ed8',
          border: '#bfdbfe',
        };
      case 'OUT_FOR_DELIVERY':
        return {
          label: 'Out for Delivery',
          bg: '#ffedd5',
          color: '#c2410c',
          border: '#fed7aa',
        };
      case 'DELIVERED':
        return {
          label: 'Delivered',
          bg: '#d1fae5',
          color: '#047857',
          border: '#a7f3d0',
        };
      case 'CANCELLED':
        return {
          label: 'Cancelled',
          bg: '#fee2e2',
          color: '#b91c1c',
          border: '#fca5a5',
        };
      case 'SHOP_REJECTED':
        return {
          label: 'Rejected',
          bg: '#fee2e2',
          color: '#b91c1c',
          border: '#fca5a5',
        };
      default:
        return {
          label: status?.replace(/_/g, ' ') || 'Pending',
          bg: '#f1f5f9',
          color: '#475569',
          border: '#cbd5e1',
        };
    }
  };

  const statusBadge = getStatusBadge(rawStatus);

  // Handle direct Order Acceptance from Notification
  const handleAcceptOrder = async (e) => {
    e.stopPropagation();
    if (isAccepting) return;

    setIsAccepting(true);
    setActionError('');

    try {
      const shopId = order?.shop?._id || order?.shop;
      const res = await acceptOrder(orderId, shopId);
      if (res && res.success) {
        setJustAccepted(true);
      }
    } catch (err) {
      console.error('Failed to accept order from notification:', err);
      const msg = err.message || '';
      if (
        msg.includes('SHOP_ACCEPTED') ||
        msg.toLowerCase().includes('already accepted')
      ) {
        setJustAccepted(true);
      } else if (
        msg.includes('CANCELLED') ||
        msg.toLowerCase().includes('cancelled')
      ) {
        setActionError('This order was cancelled and cannot be accepted.');
      } else {
        setActionError(msg || 'Failed to accept order. Click to try again.');
      }
    } finally {
      setIsAccepting(false);
    }
  };

  // Handle direct Order Cancellation from Notification
  const handleCancelOrder = async (e) => {
    e.stopPropagation();
    if (isCancelling || isAccepting) return;

    const reason = window.prompt(
      'Reason for cancelling order:',
      'Shop unable to fulfill order'
    );
    if (reason === null) return;

    setIsCancelling(true);
    setActionError('');

    try {
      const shopId = order?.shop?._id || order?.shop;
      const res = await cancelOrder(
        orderId,
        shopId,
        reason.trim() || 'Cancelled by shopkeeper'
      );
      if (res && res.success) {
        setJustCancelled(true);
      }
    } catch (err) {
      console.error('Failed to cancel order from notification:', err);
      setActionError(
        err.message || 'Failed to cancel order. Click to try again.'
      );
    } finally {
      setIsCancelling(false);
    }
  };

  // Eligibility for shopkeeper order acceptance button
  const isShopkeeper = user?.role === 'SHOPKEEPER';
  const isOrderNotification = notification.type === 'ORDER' && Boolean(orderId);
  const isPending = rawStatus === 'PLACED';
  const isCancellableByShop =
    !justCancelled &&
    ['PLACED', 'SHOP_ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(
      rawStatus
    );
  const isAlreadyAccepted =
    justAccepted ||
    [
      'SHOP_ACCEPTED',
      'PREPARING',
      'READY_FOR_PICKUP',
      'DELIVERY_ASSIGNED',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ].includes(rawStatus);
  const isCancelledOrIneligible = ['CANCELLED', 'SHOP_REJECTED'].includes(
    rawStatus
  );

  return (
    <div
      onClick={() => onNotificationClick && onNotificationClick(notification)}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: compact ? '0.75rem' : '1rem',
        padding: compact ? '0.75rem 1rem' : '1rem 1.25rem',
        borderRadius: compact ? '0.5rem' : '0.85rem',
        background: notification.isRead
          ? compact
            ? 'transparent'
            : 'var(--surface)'
          : compact
          ? '#f0f9ff'
          : 'rgba(56, 189, 248, 0.06)',
        borderBottom: compact ? '1px solid var(--border-color)' : undefined,
        border: compact
          ? undefined
          : notification.isRead
          ? '1px solid var(--border-color)'
          : '1px solid rgba(56, 189, 248, 0.3)',
        cursor: notification.relatedOrder ? 'pointer' : 'default',
        transition: 'background 0.2s, box-shadow 0.2s',
        position: 'relative',
      }}
    >
      {/* Unread indicator dot */}
      {!notification.isRead && (
        <div
          style={{
            position: 'absolute',
            top: compact ? '0.75rem' : '1.1rem',
            right: compact ? '0.75rem' : '1.1rem',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: 'var(--primary)',
          }}
        />
      )}

      {/* Type Icon */}
      <div
        style={{
          padding: compact ? '0.45rem' : '0.6rem',
          borderRadius: '0.5rem',
          background: 'rgba(2, 132, 199, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: '0.1rem',
          flexShrink: 0,
        }}
      >
        {getNotificationIcon(notification.type)}
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Title & Timestamp */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: '0.25rem',
            flexWrap: 'wrap',
            gap: '0.25rem',
          }}
        >
          <h4
            style={{
              margin: 0,
              fontSize: compact ? '0.82rem' : '0.95rem',
              fontWeight: notification.isRead ? '600' : '700',
              color: 'var(--text-primary)',
            }}
          >
            {notification.title}
          </h4>

          <span
            style={{
              fontSize: compact ? '0.68rem' : '0.75rem',
              color: 'var(--text-muted)',
              marginRight: notification.isRead ? 0 : '1rem',
            }}
          >
            {formatTimestamp(notification.createdAt)}
          </span>
        </div>

        {/* Existing Message */}
        <p
          style={{
            margin: '0 0 0.35rem 0',
            fontSize: compact ? '0.76rem' : '0.875rem',
            color: 'var(--text-secondary)',
            lineHeight: '1.4',
          }}
        >
          {notification.message}
        </p>

        {/* Structured Order Information Card */}
        {isOrderNotification && (
          <div
            style={{
              background: compact ? '#ffffff' : 'rgba(248, 250, 252, 0.85)',
              border: '1px solid #e2e8f0',
              borderRadius: '0.5rem',
              padding: compact ? '0.4rem 0.6rem' : '0.6rem 0.85rem',
              marginTop: '0.35rem',
              marginBottom: '0.35rem',
              fontSize: compact ? '0.74rem' : '0.82rem',
              display: 'flex',
              flexDirection: 'column',
              gap: compact ? '0.15rem' : '0.25rem',
            }}
          >
            {/* Shop Name Display (Feature 1) */}
            {resolvedShopName && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
                  Shop:
                </strong>
                <span
                  style={{
                    color: 'var(--primary)',
                    fontWeight: '700',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {resolvedShopName}
                </span>
              </div>
            )}

            {/* Order ID */}
            {orderNumber && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)', fontWeight: '600' }}>
                  Order ID:
                </strong>
                <span>#{orderNumber}</span>
              </div>
            )}

            {/* Customer Display Info */}
            {customerDisplay && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)', fontWeight: '600' }}>
                  Customer:
                </strong>
                <span>{customerDisplay}</span>
              </div>
            )}

            {/* Amount */}
            {typeof totalAmount === 'number' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)', fontWeight: '600' }}>
                  Amount:
                </strong>
                <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                  ₹{totalAmount}
                </span>
              </div>
            )}

            {/* Status with Badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: 'var(--text-secondary)',
                marginTop: '0.1rem',
              }}
            >
              <strong style={{ color: 'var(--text-primary)', fontWeight: '600' }}>
                Status:
              </strong>
              <span
                style={{
                  display: 'inline-block',
                  padding: compact ? '0.1rem 0.35rem' : '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  fontSize: compact ? '0.65rem' : '0.72rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.3px',
                  background: statusBadge.bg,
                  color: statusBadge.color,
                  border: `1px solid ${statusBadge.border}`,
                }}
              >
                {statusBadge.label}
              </span>
            </div>
          </div>
        )}

        {/* Feature 2: Accept Order Button for Authorized Shopkeeper */}
        {isShopkeeper && isOrderNotification && (
          <div
            style={{
              marginTop: '0.45rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
              {isPending ? (
                <button
                  type="button"
                  onClick={handleAcceptOrder}
                  disabled={isAccepting || isCancelling}
                  style={{
                    alignSelf: 'flex-start',
                    padding: compact ? '0.3rem 0.65rem' : '0.4rem 0.9rem',
                    fontSize: compact ? '0.74rem' : '0.82rem',
                    fontWeight: '600',
                    borderRadius: '0.375rem',
                    border: 'none',
                    background: 'var(--primary)',
                    color: '#ffffff',
                    cursor: isAccepting || isCancelling ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    boxShadow: '0 1px 3px rgba(2, 132, 199, 0.25)',
                    transition: 'background 0.15s ease, opacity 0.15s ease',
                    opacity: isAccepting || isCancelling ? 0.75 : 1,
                  }}
                >
                  {isAccepting ? (
                    <>
                      <Loader2
                        size={compact ? 12 : 14}
                        className="spin"
                        style={{ animation: 'spin 1s linear infinite' }}
                      />
                      <span>Accepting...</span>
                    </>
                  ) : (
                    <>
                      <Check size={compact ? 12 : 14} />
                      <span>Accept Order</span>
                    </>
                  )}
                </button>
              ) : null}

              {isCancellableByShop && (
                <button
                  type="button"
                  onClick={handleCancelOrder}
                  disabled={isCancelling || isAccepting}
                  style={{
                    alignSelf: 'flex-start',
                    padding: compact ? '0.3rem 0.65rem' : '0.4rem 0.9rem',
                    fontSize: compact ? '0.74rem' : '0.82rem',
                    fontWeight: '600',
                    borderRadius: '0.375rem',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    background: '#fff5f5',
                    color: 'var(--danger, #dc2626)',
                    cursor: isCancelling || isAccepting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    transition: 'background 0.15s ease, opacity 0.15s ease',
                    opacity: isCancelling || isAccepting ? 0.75 : 1,
                  }}
                >
                  {isCancelling ? (
                    <>
                      <Loader2
                        size={compact ? 12 : 14}
                        className="spin"
                        style={{ animation: 'spin 1s linear infinite' }}
                      />
                      <span>Cancelling...</span>
                    </>
                  ) : (
                    <>
                      <X size={compact ? 12 : 14} />
                      <span>Cancel Order</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {!isPending && justAccepted ? (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: compact ? '0.25rem 0.6rem' : '0.35rem 0.8rem',
                  fontSize: compact ? '0.72rem' : '0.8rem',
                  fontWeight: '600',
                  borderRadius: '0.375rem',
                  background: '#10b981',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: '0 1px 2px rgba(16, 185, 129, 0.2)',
                }}
              >
                <CheckCircle size={compact ? 12 : 14} />
                <span>Order Accepted</span>
              </div>
            ) : isAlreadyAccepted ? (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: compact ? '0.2rem 0.55rem' : '0.3rem 0.75rem',
                  fontSize: compact ? '0.7rem' : '0.78rem',
                  fontWeight: '600',
                  borderRadius: '0.375rem',
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <Check size={compact ? 11 : 13} />
                <span>Accepted</span>
              </div>
            ) : isCancelledOrIneligible ? (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: compact ? '0.2rem 0.55rem' : '0.3rem 0.75rem',
                  fontSize: compact ? '0.7rem' : '0.78rem',
                  fontWeight: '600',
                  borderRadius: '0.375rem',
                  background: '#fee2e2',
                  border: '1px solid #fca5a5',
                  color: '#b91c1c',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <AlertCircle size={compact ? 11 : 13} />
                <span>
                  {rawStatus === 'SHOP_REJECTED' ? 'Rejected' : 'Cancelled'}
                </span>
              </div>
            ) : null}

            {/* Action Error Message with Retry Capability */}
            {actionError && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  color: '#ef4444',
                  fontSize: compact ? '0.7rem' : '0.76rem',
                  marginTop: '0.15rem',
                }}
              >
                <AlertCircle size={compact ? 11 : 13} />
                <span>{actionError}</span>
              </div>
            )}
          </div>
        )}

        {/* View Order Details Navigation Link */}
        {notification.relatedOrder && !compact && (
          <span
            style={{
              display: 'inline-block',
              marginTop: '0.5rem',
              fontSize: '0.78rem',
              color: 'var(--primary)',
              fontWeight: '600',
            }}
          >
            View Order Details →
          </span>
        )}
      </div>
    </div>
  );
}
