import React, { useEffect, useState, useRef } from 'react';
import {
  getPromotionsForShop,
  getDismissedPromotions,
  dismissPromotion,
} from '../../services/promotionService';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getShopById, getProducts } from '../../services/studentService';
import {
  ProductCard,
  LoadingSpinner,
  EmptyState,
  SearchBar,
  formatTimeAMPM,
  isShopOpen,
  getShopClosedReason,
} from '../../components/StudentUIComponents';
import { ArrowLeft, Phone, MapPin, Star, Clock } from 'lucide-react';
import api from '../../services/api';
import { readPublicCache, writePublicCache } from '../../services/offlineCache';

export default function ShopDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const initialCachedShop = readPublicCache(`shop:${id}`);
  const initialCachedProd = readPublicCache(`products:${id}:${initialSearch}:1`);

  const [shop, setShop] = useState(() => initialCachedShop || null);
  const [promotions, setPromotions] = useState([]);

  const dismissedRef = useRef([]);
  const timersRef = useRef(new Map());

  const [products, setProducts] = useState(() => initialCachedProd?.products || []);
  const [pagination, setPagination] = useState(() =>
    initialCachedProd?.pagination || {
      page: 1,
      totalPages: 1,
      total: 0,
      limit: 24,
    }
  );
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(() => !initialCachedShop);
  const [productsLoading, setProductsLoading] = useState(false);
  const [error, setError] = useState('');

  const updateUrlParams = (query) => {
    const params = new URLSearchParams(searchParams);

    if (query) {
      params.set('search', query);
    } else {
      params.delete('search');
    }

    setSearchParams(params);
  };

  useEffect(() => {
    if (!shop) return;

    let mounted = true;

    const scheduleTimers = (promos) => {
      timersRef.current.forEach((tid) => clearTimeout(tid));
      timersRef.current.clear();

      promos.forEach((promotion) => {
        const remaining = new Date(promotion.endDate).getTime() - Date.now();

        if (remaining > 0) {
          const timerId = setTimeout(() => {
            setPromotions((previous) =>
              previous.filter((item) => item._id !== promotion._id)
            );
            timersRef.current.delete(promotion._id);
          }, remaining);

          timersRef.current.set(promotion._id, timerId);
        }
      });
    };

    const fetchPromos = async () => {
      try {
        const [promoRes, dismissedRes] = await Promise.all([
          getPromotionsForShop(shop._id),
          getDismissedPromotions(),
        ]);

        if (!mounted) return;

        dismissedRef.current = dismissedRes.data || [];

        const activePromotions = (promoRes.data || []).filter(
          (promotion) =>
            !dismissedRef.current.includes(promotion._id) &&
            new Date(promotion.endDate).getTime() > Date.now()
        );

        setPromotions(activePromotions);
        scheduleTimers(activePromotions);
      } catch (err) {
        console.error('Error fetching promotions', err);
      }
    };

    fetchPromos();

    const interval = setInterval(fetchPromos, 30000);

    return () => {
      mounted = false;
      clearInterval(interval);

      timersRef.current.forEach((timerId) => clearTimeout(timerId));
      timersRef.current.clear();
    };
  }, [shop]);

  const handleDismiss = async (promoId) => {
    try {
      await dismissPromotion(promoId);

      if (!dismissedRef.current.includes(promoId)) {
        dismissedRef.current = [...dismissedRef.current, promoId];
      }

      setPromotions((previous) =>
        previous.filter((promotion) => promotion._id !== promoId)
      );
    } catch (err) {
      console.error('Dismiss error', err);
    }
  };

  const fetchShopData = async (
    activeQuery = submittedSearch,
    activePage = page
  ) => {
    const cacheKey = `products:${id}:${activeQuery.trim()}:${activePage}`;
    const cachedShop = readPublicCache(`shop:${id}`);
    const cachedProd = readPublicCache(cacheKey);

    if (cachedShop && !shop) setShop(cachedShop);
    if (cachedProd) {
      setProducts(cachedProd.products || []);
      if (cachedProd.pagination) setPagination(cachedProd.pagination);
    }

    if (!shop && !cachedShop) {
      setLoading(true);
    } else if (!cachedProd) {
      setProductsLoading(true);
    }

    setError('');

    try {
      const prodParams = {
        shop: id,
        page: activePage,
        limit: 24,
      };

      if (activeQuery) {
        prodParams.search = activeQuery.trim();
      }

      const [shopRes, prodRes] = await Promise.all([
        getShopById(id),
        getProducts(prodParams),
      ]);

      if (shopRes && shopRes.success) {
        setShop(shopRes.shop);
        writePublicCache(`shop:${id}`, shopRes.shop);
      }

      if (prodRes && prodRes.success) {
        setProducts(prodRes.products || []);

        if (prodRes.pagination) {
          setPagination(prodRes.pagination);
        }

        writePublicCache(cacheKey, {
          products: prodRes.products || [],
          pagination: prodRes.pagination || null,
        });
      }
    } catch (err) {
      if (!shop && !cachedShop) {
        setError(err.message || 'Shop is currently unavailable.');
      }
    } finally {
      setLoading(false);
      setProductsLoading(false);
    }
  };

  useEffect(() => {
    fetchShopData(submittedSearch, page);
    const handleOnline = () => fetchShopData(submittedSearch, page);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [id, submittedSearch, page]);

  const handleSearchSubmit = (query) => {
    const finalQuery = (
      query !== undefined ? query : searchInput
    ).trim();

    setPage(1);
    setSubmittedSearch(finalQuery);
    updateUrlParams(finalQuery);
  };

  const handleSearchInputChange = (value) => {
    setSearchInput(value);

    if (value.trim() === '' && submittedSearch !== '') {
      setPage(1);
      setSubmittedSearch('');
      updateUrlParams('');
    }
  };

  if (loading && !shop) {
    return <LoadingSpinner message="Loading shop catalog..." />;
  }

  if (error || !shop) {
    return (
      <div
        className="container"
        style={{ padding: '4rem 1.5rem', textAlign: 'center' }}
      >
        <div
          className="glass-card"
          style={{ maxWidth: '500px', margin: '0 auto' }}
        >
          <h3
            style={{
              fontSize: '1.5rem',
              color: 'var(--danger)',
              marginBottom: '1rem',
            }}
          >
            {error || 'Shop Unavailable'}
          </h3>

          <button
            onClick={() => navigate('/student')}
            className="btn-secondary"
          >
            Back to NearCart Stores
          </button>
        </div>
      </div>
    );
  }

  const hasTiming = Boolean(shop.openingTime && shop.closingTime);
  const currentlyOpen = isShopOpen(shop);
  const closedReason = !currentlyOpen ? getShopClosedReason(shop) : null;
  const shopImage = shop.logo || shop.coverImage;

  const openTimeFormatted = hasTiming
    ? formatTimeAMPM(shop.openingTime)
    : '';

  const closeTimeFormatted = hasTiming
    ? formatTimeAMPM(shop.closingTime)
    : '';

  return (
    <div
      className="container"
      style={{ padding: '2.5rem 1.5rem 5rem 1.5rem' }}
    >
      <button
        onClick={() => navigate('/student')}
        className="btn-secondary"
        style={{
          marginBottom: '1.5rem',
          padding: '0.4rem 0.85rem',
          fontSize: '0.85rem',
        }}
      >
        <ArrowLeft size={16} /> Back to Shops
      </button>

      {/* Shop Info Banner */}
      <div
        className="glass-card"
        style={{
          padding: '1.75rem',
          marginBottom: '2rem',
          width: '100%',
          boxSizing: 'border-box',
          overflow: 'hidden',
          maxWidth: '100%',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '1.25rem',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            minWidth: 0,
            width: '100%',
          }}
        >
          {shopImage ? (
            <img
              src={shopImage}
              alt={shop.name}
              style={{
                width: '4rem',
                height: '4rem',
                borderRadius: '0.75rem',
                objectFit: 'cover',
                border: '1px solid var(--border-color)',
                flexShrink: 0,
              }}
              onError={(event) => {
                event.target.style.display = 'none';

                if (event.target.nextSibling) {
                  event.target.nextSibling.style.display = 'flex';
                }
              }}
            />
          ) : null}

          <div
            style={{
              width: '4rem',
              height: '4rem',
              borderRadius: '0.75rem',
              background: 'var(--surface-light)',
              display: shopImage ? 'none' : 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: '800',
              color: 'var(--primary)',
              fontSize: '1.8rem',
              border: '1px solid var(--border-color)',
              flexShrink: 0,
            }}
          >
            {shop.name ? shop.name.charAt(0).toUpperCase() : 'S'}
          </div>

          <div
            style={{
              flex: 1,
              minWidth: 0,
              maxWidth: '100%',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                marginBottom: '0.35rem',
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <h1
                style={{
                  fontSize: '1.6rem',
                  fontWeight: '800',
                  color: 'var(--text-primary)',
                  margin: 0,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  minWidth: 0,
                }}
              >
                {shop.name}
              </h1>
<span
                style={{
                  padding: '0.2rem 0.6rem',
                  borderRadius: '9999px',
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  background: !currentlyOpen
                    ? 'rgba(239, 68, 68, 0.15)'
                    : !hasTiming
                      ? 'rgba(100, 116, 139, 0.15)'
                      : 'rgba(16, 185, 129, 0.15)',
                  color: !currentlyOpen
                    ? 'var(--danger)'
                    : !hasTiming
                      ? '#64748b'
                      : 'var(--success)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {!currentlyOpen
                  ? 'CLOSED'
                  : !hasTiming
                    ? 'Hours not set'
                    : 'OPEN'}
              </span>

              {shop.foodType && (
                <span
                  style={{
                    padding: '0.2rem 0.6rem',
                    borderRadius: '9999px',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    background: 'rgba(245, 158, 11, 0.15)',
                    color: '#d97706',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {shop.foodType}
                </span>
              )}
            </div>

            {/* Closing Schedule Reason Banner */}
            {!currentlyOpen && closedReason && (
              <div
                className="closed-reason-banner"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  borderRadius: '0.5rem',
                  marginTop: '0.5rem',
                  marginBottom: '0.25rem',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                <span style={{ fontSize: '0.85rem', flexShrink: 0 }}>
                  🔒
                </span>

                <span
                  style={{
                    fontSize: '0.82rem',
                    color: '#b91c1c',
                    fontWeight: '600',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {closedReason}
                </span>
              </div>
            )}

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.95rem',
                marginBottom: '0.75rem',
                lineHeight: '1.5',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                maxWidth: '100%',
              }}
            >
              {shop.description || 'Campus partner store'}
            </p>

            <div
              style={{
                display: 'flex',
                gap: '0.75rem 1.5rem',
                flexWrap: 'wrap',
                fontSize: '0.85rem',
                color: 'var(--text-muted)',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                maxWidth: '100%',
              }}
            >
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <Clock size={14} style={{ flexShrink: 0 }} />

                <span>
                  {hasTiming ? (
                    <>
                      Opening Hours:{' '}
                      <strong>
                        {openTimeFormatted} – {closeTimeFormatted}
                      </strong>
                    </>
                  ) : (
                    'Hours not set'
                  )}
                </span>
              </span>

              {shop.address && (
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  <MapPin size={14} style={{ flexShrink: 0 }} />
                  <span>{shop.address}</span>
                </span>
              )}

              {shop.phone && (
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <Phone size={14} style={{ flexShrink: 0 }} />
                  <span>{shop.phone}</span>
                </span>
              )}

              <span>
                ★ {shop.rating?.toFixed(1) || '4.5'} ({shop.totalRatings || 0}{' '}
                ratings)
              </span>

              <span>Min Order: ₹{shop.minimumOrderAmount || 0}</span>
              <span>Delivery: ₹{shop.deliveryFee || 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Closed Shop Browsing Banner */}
      {!currentlyOpen && (
        <div
          style={{
            background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
            border: '1px solid #fca5a5',
            borderRadius: '0.75rem',
            padding: '1.25rem 1.5rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '2.5rem',
              height: '2.5rem',
              borderRadius: '50%',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 2px 8px rgba(220, 38, 38, 0.15)',
            }}
          >
            <span style={{ fontSize: '1.2rem' }}>🔒</span>
          </div>

          <div>
            <h4
              style={{
                margin: 0,
                fontSize: '0.95rem',
                fontWeight: '800',
                color: '#991b1b',
              }}
            >
              {shop.name} is Currently Closed
            </h4>

            <p
              style={{
                margin: '0.2rem 0 0 0',
                fontSize: '0.85rem',
                color: '#b91c1c',
              }}
            >
              {closedReason ? (
                <>
                  <strong>Reason:</strong> {closedReason}. You can browse
                  products, but ordering is currently disabled.
                </>
              ) : (
                <>
                  You can browse products, but ordering is currently
                  unavailable.
                  {hasTiming && openTimeFormatted && (
                    <>
                      {' '}
                      Opens at <strong>{openTimeFormatted}</strong>.
                    </>
                  )}
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {promotions.length > 0 && (
        <PromotionPopup
          promotion={promotions[0]}
          onDismiss={() => handleDismiss(promotions[0]._id)}
        />
      )}

      {/* Shop Products Section */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.5rem',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <h3
              style={{
                fontSize: '1.4rem',
                fontWeight: '700',
                color: 'var(--text-primary)',
                margin: 0,
              }}
            >
              {submittedSearch
                ? `Search Results in ${shop.name}`
                : `Products at ${shop.name}`}
            </h3>

            <p
              style={{
                fontSize: '0.85rem',
                color: 'var(--text-muted)',
                margin: '0.2rem 0 0 0',
              }}
            >
              {`Browse all available items in ${shop.name}`}
            </p>
          </div>

          <div style={{ maxWidth: '300px', width: '100%' }}>
            <SearchBar
              value={searchInput}
              onChange={handleSearchInputChange}
              onSubmit={handleSearchSubmit}
              placeholder={`Search in ${shop.name}...`}
            />
          </div>
        </div>

        {productsLoading ? (
          <LoadingSpinner message={`Loading products for ${shop.name}...`} />
        ) : products.length === 0 ? (
          <EmptyState
            message={
              submittedSearch
                ? `No products matching "${submittedSearch}" found in ${shop.name}.`
                : `No products currently available in ${shop.name}.`
            }
          />
        ) : (
          <>
            <div className="product-grid-responsive">
              {products.map((product) => (
                <ProductCard
                  key={product._id}
                  product={product}
                  onClick={() =>
                    navigate(`/student/products/${product._id}`)
                  }
                />
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginTop: '1.5rem',
                }}
              >
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary"
                  style={{
                    padding: '0.4rem 0.85rem',
                    fontSize: '0.8rem',
                    opacity: page <= 1 ? 0.5 : 1,
                  }}
                >
                  Previous
                </button>

                <span
                  style={{
                    fontWeight: '700',
                    fontSize: '0.85rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  Page {page} of {pagination.totalPages}
                </span>

                <button
                  disabled={page >= pagination.totalPages}
                  onClick={() =>
                    setPage((p) =>
                      Math.min(pagination.totalPages, p + 1)
                    )
                  }
                  className="btn-primary"
                  style={{
                    padding: '0.4rem 0.85rem',
                    fontSize: '0.8rem',
                    opacity: page >= pagination.totalPages ? 0.5 : 1,
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Shop Reviews Section */}
      <ShopReviewsSection shopId={id} shopName={shop.name} />
    </div>
  );
}

function PromotionPopup({ promotion, onDismiss }) {
  if (!promotion) return null;

  const type = String(promotion.discountType || '').toUpperCase();
  const isPercentage = type.includes('PERCENT') || type === '%';
  const amount = Number(promotion.discountValue);
  const discountLabel = Number.isFinite(amount) && amount > 0
    ? (isPercentage ? `${amount}% OFF` : `â‚¹${amount} OFF`)
    : 'Special offer';
  const title = promotion.title || promotion.name || promotion.offerName || 'Special Offer';

  return (
    <div
      role="dialog"
      aria-label="Shop promotion"
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.85rem',
        padding: '1rem 1.15rem',
        marginBottom: '1.5rem',
        borderRadius: '0.85rem',
        border: '1px solid #fed7aa',
        background: 'linear-gradient(135deg, #fff7ed, #ffedd5)',
        color: '#9a3412',
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          NearCart special offer
        </div>
        <strong style={{ display: 'block', fontSize: '1.05rem', marginTop: '0.15rem' }}>
          {title} Â· {discountLabel}
        </strong>
        {promotion.description && (
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', lineHeight: 1.4 }}>
            {promotion.description}
          </p>
        )}
        {promotion.code && (
          <div style={{ marginTop: '0.35rem', fontSize: '0.82rem' }}>
            Use code: <strong>{promotion.code}</strong>
          </div>
        )}
        {Number(promotion.maximumDiscount) > 0 && isPercentage && (
          <div style={{ marginTop: '0.2rem', fontSize: '0.75rem' }}>
            Maximum discount â‚¹{promotion.maximumDiscount}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="btn-secondary"
        style={{ padding: '0.45rem 0.8rem', fontSize: '0.8rem', flexShrink: 0 }}
      >
        Dismiss
      </button>
    </div>
  );
}

function ShopReviewsSection({ shopId, shopName }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    avgRating: 0,
    totalRatings: 0,
  });

  useEffect(() => {
    async function fetchShopReviews() {
      try {
        setLoading(true);

        const res = await api.get(`/reviews/shop/${shopId}`);

        if (res && res.success) {
          setReviews(res.data || []);
          setStats({
            avgRating: res.avgRating || 0,
            totalRatings: res.totalRatings || 0,
          });
        }
      } catch (err) {
        console.error('Failed to load shop reviews:', err);
      } finally {
        setLoading(false);
      }
    }

    if (shopId) {
      fetchShopReviews();
    }
  }, [shopId]);

  return (
    <div
      style={{
        marginTop: '3rem',
        background: 'var(--surface, #ffffff)',
        border: '1px solid var(--border-color, #e2e8f0)',
        borderRadius: '1rem',
        padding: '1.75rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.25rem',
        }}
      >
        <h3
          style={{
            fontSize: '1.25rem',
            fontWeight: '800',
            color: 'var(--text-primary)',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Star size={20} fill="#f59e0b" style={{ color: '#f59e0b' }} />
          Customer Reviews for {shopName}
        </h3>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontWeight: '800',
            fontSize: '1.1rem',
            color: '#f59e0b',
          }}
        >
          <span>
            {stats.avgRating > 0 ? stats.avgRating.toFixed(1) : '0.0'}
          </span>

          <span
            style={{
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              fontWeight: '600',
            }}
          >
            ({stats.totalRatings} ratings)
          </span>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '1.5rem' }}>
          <div
            className="spinner"
            style={{ margin: '0 auto 0.5rem auto' }}
          ></div>

          <p
            style={{
              color: 'var(--text-muted)',
              fontSize: '0.85rem',
            }}
          >
            Loading shop reviews...
          </p>
        </div>
      ) : reviews.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '2rem 1rem',
            background: '#f8fafc',
            borderRadius: '0.75rem',
            border: '1px dashed var(--border-color)',
          }}
        >
          <p
            style={{
              color: 'var(--text-muted)',
              fontSize: '0.85rem',
              margin: 0,
            }}
          >
            No shop reviews submitted yet.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1rem',
          }}
        >
          {reviews.map((review) => {
            const userName = review.user?.name || 'Verified Student';
            const userImage = review.user?.profileImage;

            const dateString = new Date(
              review.createdAt
            ).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });

            return (
              <div
                key={review._id}
                style={{
                  padding: '1rem',
                  borderRadius: '0.75rem',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.5rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                    }}
                  >
                    <div
                      style={{
                        width: '2rem',
                        height: '2rem',
                        borderRadius: '50%',
                        background: 'var(--primary-gradient)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: '0.85rem',
                        overflow: 'hidden',
                      }}
                    >
                      {userImage ? (
                        <img
                          src={userImage}
                          alt={userName}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                          }}
                        />
                      ) : (
                        userName.charAt(0).toUpperCase()
                      )}
                    </div>

                    <div>
                      <h4
                        style={{
                          margin: 0,
                          fontSize: '0.875rem',
                          fontWeight: '700',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {userName}
                      </h4>

                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {dateString}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      gap: '0.1rem',
                      color: '#f59e0b',
                    }}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        size={13}
                        fill={star <= review.rating ? '#f59e0b' : 'none'}
                        strokeWidth={1.5}
                      />
                    ))}
                  </div>
                </div>

                {review.comment && (
                  <p
                    style={{
                      margin: '0.5rem 0 0 0',
                      fontSize: '0.825rem',
                      color: 'var(--text-secondary)',
                      lineHeight: '1.4',
                    }}
                  >
                    "{review.comment}"
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}