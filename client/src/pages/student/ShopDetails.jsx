import React, { useEffect, useState, useRef } from 'react';
import { getPromotionsForShop, getDismissedPromotions, dismissPromotion } from '../../services/promotionService';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getShopById, getProducts } from '../../services/studentService';
import { ProductCard, LoadingSpinner, EmptyState, SearchBar, formatTimeAMPM, isShopOpen, getShopClosedReason } from '../../components/StudentUIComponents';
import { Store, ArrowLeft, Phone, MapPin, Star, Clock } from 'lucide-react';
import DiscountBadge from '../../components/DiscountBadge';
import PromotionPopup from '../../components/PromotionPopup';
import api from '../../services/api';

export default function ShopDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0, limit: 24 });
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);
  const [error, setError] = useState('');
  const [promotions, setPromotions] = useState([]);

  const dismissedRef = useRef([]);
  const timersRef = useRef(new Map());

  // Fetch promotions for this shop and handle expiry
  useEffect(() => {
    if (!shop) return;
    let mounted = true;
    const fetchPromos = async () => {
      try {
        const [promoRes, dismissedRes] = await Promise.all([
          getPromotionsForShop(shop._id),
          getDismissedPromotions(),
        ]);
        if (!mounted) return;
        dismissedRef.current = dismissedRes.data || [];
        const active = (promoRes.data || []).filter((p) => !dismissedRef.current.includes(p._id));
        setPromotions(active);
        scheduleTimers(active);
      } catch (err) {
        console.error('Error fetching promotions', err);
      }
    };
    const scheduleTimers = (promos) => {
      timersRef.current.forEach((tid) => clearTimeout(tid));
      timersRef.current.clear();
      promos.forEach((p) => {
        const remaining = new Date(p.endDate).getTime() - Date.now();
        if (remaining > 0) {
          const tid = setTimeout(() => {
            setPromotions((prev) => prev.filter((pr) => pr._id !== p._id));
          }, remaining);
          timersRef.current.set(p._id, tid);
        }
      });
    };
    fetchPromos();
    const interval = setInterval(fetchPromos, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
      timersRef.current.forEach((tid) => clearTimeout(tid));
      timersRef.current.clear();
    };
  }, [shop]);

  const handleDismiss = async (promoId) => {
    try {
      await dismissPromotion(promoId);
      setPromotions((prev) => prev.filter((p) => p._id !== promoId));
    } catch (err) {
      console.error('Dismiss error', err);
    }
  };



  const fetchShopData = async (activeQuery = submittedSearch, activePage = page) => {
    if (!shop) setLoading(true);
    else setProductsLoading(true);
    setError('');

    try {
      const prodParams = {
        shop: id,
        page: activePage,
        limit: 24,
      };
      if (activeQuery) prodParams.search = activeQuery.trim();

      const [shopRes, prodRes] = await Promise.all([
        getShopById(id),
        getProducts(prodParams),
      ]);

      if (shopRes && shopRes.success) {
        setShop(shopRes.shop);
      }
      if (prodRes && prodRes.success) {
        setProducts(prodRes.products || []);
        if (prodRes.pagination) setPagination(prodRes.pagination);
      }
    } catch (err) {
      setError(err.message || 'Shop is currently unavailable.');
    } finally {
      setLoading(false);
      setProductsLoading(false);
    }
  };

  useEffect(() => {
    fetchShopData(submittedSearch, page);
  }, [id, submittedSearch, page]);



  const handleSearchSubmit = (query) => {
    const finalQuery = (query !== undefined ? query : searchInput).trim();
    setPage(1);
    setSubmittedSearch(finalQuery);
    updateUrlParams(finalQuery);
  };

  const handleSearchInputChange = (val) => {
    setSearchInput(val);
    if (val.trim() === '' && submittedSearch !== '') {
      setPage(1);
      setSubmittedSearch('');
      updateUrlParams('');
    }
  };

  if (loading && !shop) return <LoadingSpinner message="Loading shop catalog..." />;

  if (error || !shop) {
    return (
      <div className="container" style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
        <div className="glass-card" style={{ maxWidth: '500px', margin: '0 auto' }}>
          <h3 style={{ fontSize: '1.5rem', color: 'var(--danger)', marginBottom: '1rem' }}>{error || 'Shop Unavailable'}</h3>
          <button onClick={() => navigate('/student')} className="btn-secondary">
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
  const openTimeFormatted = hasTiming ? formatTimeAMPM(shop.openingTime) : '';
  const closeTimeFormatted = hasTiming ? formatTimeAMPM(shop.closingTime) : '';



  return (
    <div className="container" style={{ padding: '2.5rem 1.5rem 5rem 1.5rem' }}>
      <button
        onClick={() => navigate('/student')}
        className="btn-secondary"
        style={{ marginBottom: '1.5rem', padding: '0.4rem 0.85rem', fontSize: '0.85rem' }}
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
        <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start', flexWrap: 'wrap', minWidth: 0, width: '100%' }}>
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
              onError={(e) => {
                e.target.style.display = 'none';
                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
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
              justify: 'center',
              fontWeight: '800',
              color: 'var(--primary)',
              fontSize: '1.8rem',
              border: '1px solid var(--border-color)',
              flexShrink: 0,
            }}
          >
            {shop.name ? shop.name.charAt(0).toUpperCase() : 'S'}
          </div>
          <div style={{ flex: 1, minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem', flexWrap: 'wrap', minWidth: 0 }}>
              <h1 style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0 }}>
                {shop.name}
              </h1>
              {/* Promotion badge on detail header */}
              {promotions.map((p) => (
                <DiscountBadge
                  key={p._id}
                  discountType={p.discountType}
                  discountValue={p.discountValue}
                  maximumDiscount={p.maximumDiscount || 0}
                />
              ))}
              <span
                style={{
                  padding: '0.2rem 0.6rem',
                  borderRadius: '9999px',
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  background: !currentlyOpen ? 'rgba(239, 68, 68, 0.15)' : !hasTiming ? 'rgba(100, 116, 139, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                  color: !currentlyOpen ? 'var(--danger)' : !hasTiming ? '#64748b' : 'var(--success)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {!currentlyOpen ? 'CLOSED' : !hasTiming ? 'Hours not set' : 'OPEN'}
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
              <div className="closed-reason-banner" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.75rem', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: '0.5rem', marginTop: '0.5rem', marginBottom: '0.25rem', maxWidth: '100%', overflowWrap: 'anywhere' }}>
                <span style={{ fontSize: '0.85rem', flexShrink: 0 }}>🔴</span>
                <span style={{ fontSize: '0.82rem', color: '#b91c1c', fontWeight: '600', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{closedReason}</span>
              </div>
            )}

            <p style={{
              color: 'var(--text-secondary)',
              fontSize: '0.95rem',
              marginBottom: '0.75rem',
              lineHeight: '1.5',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
              maxWidth: '100%',
            }}>
              {shop.description || 'Campus partner store'}
            </p>

            <div style={{ display: 'flex', gap: '0.75rem 1.5rem', flexWrap: 'wrap', fontSize: '0.85rem', color: 'var(--text-muted)', overflowWrap: 'anywhere', wordBreak: 'break-word', maxWidth: '100%' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={14} style={{ flexShrink: 0 }} />
                <span>{hasTiming ? <>Opening Hours: <strong>{openTimeFormatted} – {closeTimeFormatted}</strong></> : 'Hours not set'}</span>
              </span>
              {shop.address && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                  <MapPin size={14} style={{ flexShrink: 0 }} /> <span>{shop.address}</span>
                </span>
              )}
              {shop.phone && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Phone size={14} style={{ flexShrink: 0 }} /> <span>{shop.phone}</span>
                </span>
              )}
              <span>⭐ {shop.rating?.toFixed(1) || '4.5'} ({shop.totalRatings || 0} ratings)</span>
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
          <div style={{ width: '2.5rem', height: '2.5rem', borderRadius: '50%', background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 2px 8px rgba(220, 38, 38, 0.15)' }}>
            <span style={{ fontSize: '1.2rem' }}>🔴</span>
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: '#991b1b' }}>
              {shop.name} is Currently Closed
            </h4>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.85rem', color: '#b91c1c' }}>
              {closedReason ? (
                <><strong>Reason:</strong> {closedReason}. You can browse products, but ordering is currently disabled.</>
              ) : (
                <>You can browse products, but ordering is currently unavailable.{hasTiming && openTimeFormatted && (<> Opens at <strong>{openTimeFormatted}</strong>.</>)}</>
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h3 style={{ fontSize: '1.4rem', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>
              {submittedSearch ? `Search Results in ${shop.name}` : `Products at ${shop.name}`}
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>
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
              {products.map((prod) => (
                <ProductCard
                  key={prod._id}
                  product={prod}
                  onClick={() => navigate(`/student/products/${prod._id}`)}
                />
              ))}
            </div>

            {pagination.totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.75rem', marginTop: '1.5rem' }}>
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary"
                  style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', opacity: page <= 1 ? 0.5 : 1 }}
                >
                  Previous
                </button>
                <span style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                  Page {page} of {pagination.totalPages}
                </span>
                <button
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="btn-primary"
                  style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', opacity: page >= pagination.totalPages ? 0.5 : 1 }}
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

function ShopReviewsSection({ shopId, shopName }) {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ avgRating: 0, totalRatings: 0 });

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
    if (shopId) fetchShopReviews();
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
        <h3 style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Star size={20} fill="#f59e0b" style={{ color: '#f59e0b' }} /> Customer Reviews for {shopName}
        </h3>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: '800', fontSize: '1.1rem', color: '#f59e0b' }}>
          <span>{stats.avgRating > 0 ? stats.avgRating.toFixed(1) : '0.0'}</span>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600' }}>({stats.totalRatings} ratings)</span>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '1.5rem' }}>
          <div className="spinner" style={{ margin: '0 auto 0.5rem auto' }}></div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading shop reviews...</p>
        </div>
      ) : reviews.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2rem 1rem', background: '#f8fafc', borderRadius: '0.75rem', border: '1px dashed var(--border-color)' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
            No shop reviews submitted yet.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          {reviews.map((rev) => {
            const uName = rev.user?.name || 'Verified Student';
            const uImg = rev.user?.profileImage;
            const dateStr = new Date(rev.createdAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });

            return (
              <div key={rev._id} style={{ padding: '1rem', borderRadius: '0.75rem', border: '1px solid var(--border-color)', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div style={{ width: '2rem', height: '2rem', borderRadius: '50%', background: 'var(--primary-gradient)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', fontWeight: '800', fontSize: '0.85rem', overflow: 'hidden' }}>
                      {uImg ? <img src={uImg} alt={uName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : uName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '0.875rem', fontWeight: '700', color: 'var(--text-primary)' }}>{uName}</h4>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{dateStr}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.1rem', color: '#f59e0b' }}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star key={s} size={13} fill={s <= rev.rating ? '#f59e0b' : 'none'} strokeWidth={1.5} />
                    ))}
                  </div>
                </div>

                {rev.comment && (
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.825rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                    "{rev.comment}"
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
