import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getCategories, getShops } from '../services/studentService';
import { readPublicCache, writePublicCache } from '../services/offlineCache';
import {
  SearchBar,
  CategoryCard,
  ShopCard,
  isShopOpen,
  ClosedShopModal,
} from '../components/StudentUIComponents';
import { Store, MapPin, Navigation, X } from 'lucide-react';
import CouponPopupModal from '../components/CouponPopupModal';
import heroPoster from '../assets/hero-poster.jpg';
import { detectUserLocality } from '../utils/locationService';
import api from '../services/api';
import './Student.css';

const validateLocation = (loc) => {
  if (!loc || typeof loc !== 'object') return null;
  if (
    loc.lat === null || loc.lat === '' || typeof loc.lat === 'boolean' ||
    loc.lng === null || loc.lng === '' || typeof loc.lng === 'boolean'
  ) {
    return null;
  }
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  const label = typeof loc.label === 'string' ? loc.label.trim() : '';
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    (lat === 0 && lng === 0) ||
    !label
  ) {
    return null;
  }
  return { lat, lng, label };
};

export default function Student() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSearch = searchParams.get('search') || '';
  const initialCategoryParam = searchParams.get('category') || '';
  const initialQueryString = (() => {
    const p = {};
    if (initialSearch) p.search = initialSearch;
    if (initialCategoryParam) p.category = initialCategoryParam;
    return new URLSearchParams(p).toString();
  })();

  const initialCachedCategories = readPublicCache('categories');
  const initialCachedShops = readPublicCache(`shops:${initialQueryString}`);

  const [shops, setShops] = useState(() => initialCachedShops || []);
  const [categories, setCategories] = useState(() => initialCachedCategories || []);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  // selectedCategory always holds a category ObjectId (or '' for All)
  const [selectedCategory, setSelectedCategory] = useState('');
  const [categoriesLoaded, setCategoriesLoaded] = useState(() => Boolean(initialCachedCategories));
  const [loading, setLoading] = useState(() => !initialCachedShops);
  const [error, setError] = useState('');
  const [closedModalShop, setClosedModalShop] = useState(null);
  const [userLocation, setUserLocation] = useState(() => {
    try {
      const saved = localStorage.getItem('nearcart_user_location');
      if (!saved) return null;
      const parsed = validateLocation(JSON.parse(saved));
      if (!parsed) {
        localStorage.removeItem('nearcart_user_location');
        return null;
      }
      return parsed;
    } catch {
      try {
        localStorage.removeItem('nearcart_user_location');
      } catch {}
      return null;
    }
  });
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualLabel, setManualLabel] = useState('');

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .get('/addresses')
      .then((res) => {
        if (!cancelled && res?.success) {
          setSavedAddresses(res.addresses || res.data || []);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);
  const initialShopsFetchedRef = useRef(false);
  const shopsRef = useRef(shops);
  useEffect(() => {
    shopsRef.current = shops;
  }, [shops]);

  // Helper: resolve a category URL param (name or ID) to an ObjectId using the loaded categories list
  const resolveCategoryId = (catParam, catList) => {
    if (!catParam) return '';
    // If it already matches an ID in the list, use it directly
    const byId = catList.find((c) => c._id === catParam);
    if (byId) return byId._id;
    // Otherwise try matching by name (case-insensitive)
    const byName = catList.find((c) => c.name.toLowerCase() === catParam.trim().toLowerCase());
    if (byName) return byName._id;
    return ''; // Unknown category — treat as "All"
  };

  // Helper: get category name from ID for URL display
  const getCategoryName = (catId) => {
    if (!catId) return '';
    const cat = categories.find((c) => c._id === catId);
    return cat ? cat.name : '';
  };

  const updateUrlParams = (catId, searchVal) => {
    const params = {};
    // Store human-readable category name in URL, not ObjectId
    const catName = getCategoryName(catId);
    if (catName) params.category = catName;
    if (searchVal) params.search = searchVal;
    setSearchParams(params);
  };

  // Sync state from URL parameters when URL changes (e.g. back/forward nav)
  useEffect(() => {
    if (!categoriesLoaded) return; // Wait until categories are loaded to resolve names->IDs
    const catParam = searchParams.get('category') || '';
    const q = searchParams.get('search') || '';
    const resolvedId = resolveCategoryId(catParam, categories);
    if (resolvedId !== selectedCategory) setSelectedCategory(resolvedId);
    if (q !== submittedSearch) {
      setSubmittedSearch(q);
      setSearchInput(q);
    }
  }, [searchParams, categoriesLoaded, categories]);

  // Load categories and initial shops in parallel (cache-first SWR + online auto-sync)
  useEffect(() => {
    let cancelled = false;

    const loadInitial = (showLoaderIfEmpty) => {
      if (showLoaderIfEmpty && shopsRef.current.length === 0) {
        setLoading(true);
      }
      setError('');

      Promise.all([
        getCategories(),
        getShops(initialQueryString ? `?${initialQueryString}` : ''),
      ])
        .then(([catRes, shopsRes]) => {
          if (cancelled) return;
          if (catRes?.success) {
            const catList = catRes.categories || [];
            setCategories(catList);
            writePublicCache('categories', catList);
            const resolvedId = resolveCategoryId(initialCategoryParam, catList);
            setSelectedCategory(resolvedId);
            setCategoriesLoaded(true);
          }
          if (shopsRes?.success) {
            const shopList = shopsRes.shops || [];
            setShops(shopList);
            writePublicCache(`shops:${initialQueryString}`, shopList);
          }
          initialShopsFetchedRef.current = true;
        })
        .catch((err) => {
          if (!cancelled && shopsRef.current.length === 0) {
            setError(err.message || 'Failed to load NearCart shops');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };

    loadInitial(true);

    const handleOnline = () => loadInitial(false);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Re-fetch shops whenever user changes category or search after initial parallel load
  const lastFetchedFilterRef = useRef({ category: null, search: initialSearch });
  useEffect(() => {
    if (!categoriesLoaded || !initialShopsFetchedRef.current) return;
    if (
      lastFetchedFilterRef.current.category === null &&
      selectedCategory === resolveCategoryId(initialCategoryParam, categories) &&
      submittedSearch === initialSearch
    ) {
      lastFetchedFilterRef.current = { category: selectedCategory, search: submittedSearch };
      return;
    }
    if (
      lastFetchedFilterRef.current.category === selectedCategory &&
      lastFetchedFilterRef.current.search === submittedSearch &&
      lastFetchedFilterRef.current.lat === (userLocation?.lat ?? null) &&
      lastFetchedFilterRef.current.lng === (userLocation?.lng ?? null)
    ) {
      return;
    }
    lastFetchedFilterRef.current = {
      category: selectedCategory,
      search: submittedSearch,
      lat: userLocation?.lat ?? null,
      lng: userLocation?.lng ?? null,
    };

    if (!userLocation) {
      setShops([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchShops = async () => {
      const shopParams = {};
      if (submittedSearch) shopParams.search = submittedSearch;
      if (selectedCategory) shopParams.category = selectedCategory;
      if (
        userLocation &&
        typeof userLocation.lat === 'number' &&
        typeof userLocation.lng === 'number'
      ) {
        shopParams.lat = userLocation.lat;
        shopParams.lng = userLocation.lng;
        shopParams.radiusKm = 10;
      }

      const queryString = new URLSearchParams(shopParams).toString();
      const cached = readPublicCache(`shops:${queryString}`);
      if (cached) {
        setShops(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const shopsRes = await getShops(queryString ? `?${queryString}` : '');

        if (!cancelled && shopsRes.success) {
          const list = shopsRes.shops || [];
          setShops(list);
          writePublicCache(`shops:${queryString}`, list);
        }
      } catch (err) {
        if (!cancelled && !cached) setError(err.message || 'Failed to load NearCart shops');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchShops();
    return () => { cancelled = true; };
  }, [selectedCategory, submittedSearch, categoriesLoaded, userLocation]);

  const handleDetectLocation = async () => {
    if (detectingLocation) return;
    setDetectingLocation(true);
    setLocationError('');
    try {
      const loc = await detectUserLocality();
      const nextLoc = validateLocation({
        lat: loc.lat,
        lng: loc.lng,
        label: loc.locality || loc.city || 'Current location',
      });
      if (!nextLoc) {
        setLocationError('Detected coordinates were invalid. Showing all shops.');
        return;
      }
      setUserLocation(nextLoc);
      try {
        localStorage.setItem('nearcart_user_location', JSON.stringify(nextLoc));
      } catch {}
    } catch (err) {
      setLocationError(err.message || "Location access wasn't available. Showing all shops.");
    } finally {
      setDetectingLocation(false);
    }
  };

  const handleClearLocation = () => {
    setUserLocation(null);
    setLocationError('');
    try {
      localStorage.removeItem('nearcart_user_location');
    } catch {}
  };

  const handleCategorySelect = (catId) => {
    const nextCat = selectedCategory === catId ? '' : catId;
    setSelectedCategory(nextCat);
    updateUrlParams(nextCat, submittedSearch);
  };

  const handleSearchSubmit = (query) => {
    const finalQuery = (query !== undefined ? query : searchInput).trim();
    setSubmittedSearch(finalQuery);
    updateUrlParams(selectedCategory, finalQuery);
  };

  const handleSearchInputChange = (val) => {
    setSearchInput(val);
    if (val.trim() === '' && submittedSearch !== '') {
      setSubmittedSearch('');
      updateUrlParams(selectedCategory, '');
    }
  };

  const handleShopClick = (shopItem) => {
    if (!shopItem) return;
    if (!isShopOpen(shopItem)) {
      setClosedModalShop(shopItem);
      return;
    }
    const navUrl = selectedCategory
      ? `/student/shops/${shopItem._id}?category=${encodeURIComponent(selectedCategory)}`
      : `/student/shops/${shopItem._id}`;
    navigate(navUrl);
  };

  const handleBrowseClosedShop = (shopItem) => {
    if (!shopItem) return;
    const navUrl = selectedCategory
      ? `/student/shops/${shopItem._id}?category=${encodeURIComponent(selectedCategory)}`
      : `/student/shops/${shopItem._id}`;
    navigate(navUrl);
  };

  const selectedCategoryObj = categories.find((c) => c._id === selectedCategory);
  const categoryTitle = selectedCategoryObj ? selectedCategoryObj.name : 'Shops';

  return (


<div className="container" style={{ padding: '2rem 0.5rem 4rem 0.5rem' }}>
      {/* Promotional Poster Hero Banner & Search */}
      <div className="hero-poster-wrapper">
        <div className="hero-poster-card">
          <img
            src={heroPoster}
            alt="NearCart - Everything You Need Just Around the Corner"
            className="hero-poster-img"
          />
        </div>

        <div className="hero-search-container">
          <SearchBar
            value={searchInput}
            onChange={handleSearchInputChange}
            onSubmit={handleSearchSubmit}
            placeholder="Search shops & hotels by name or description..."
          />
        </div>
      </div>

      {/* Location Selector Bar */}
      <div
        className="glass-card"
        style={{
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <MapPin size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <span style={{ fontSize: '0.88rem', fontWeight: '600', color: 'var(--text-primary)' }}>
            {userLocation
              ? `Showing shops near ${userLocation.label} (10 km)`
              : 'Select your location to discover shops within 10 km'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleDetectLocation}
            disabled={detectingLocation}
            className="btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Navigation size={14} />
            {detectingLocation ? 'Detecting...' : userLocation ? 'Change Location' : 'Use My Current Location (GPS)'}
          </button>
          <button
            type="button"
            onClick={() => {
              setManualLat(userLocation?.lat ? String(userLocation.lat) : '');
              setManualLng(userLocation?.lng ? String(userLocation.lng) : '');
              setManualLabel(userLocation?.label || '');
              setLocationError('');
              setShowManualModal(true);
            }}
            className="btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
          >
            Set Manually
          </button>
          {savedAddresses.length > 0 && (
            <select
              aria-label="Select saved address for discovery"
              value=""
              onChange={(e) => {
                const addr = savedAddresses.find((a) => a._id === e.target.value);
                if (!addr) return;
                const coords = addr.location?.coordinates;
                if (
                  Array.isArray(coords) &&
                  coords.length === 2 &&
                  !(coords[0] === 0 && coords[1] === 0)
                ) {
                  const valid = validateLocation({
                    lat: coords[1],
                    lng: coords[0],
                    label: addr.label || addr.hostelName || addr.city || 'Saved Address',
                  });
                  if (valid) {
                    setUserLocation(valid);
                    setLocationError('');
                    try {
                      localStorage.setItem('nearcart_user_location', JSON.stringify(valid));
                    } catch {}
                    return;
                  }
                }
                setLocationError('Selected saved address has no valid coordinates. Showing all shops.');
              }}
              style={{
                padding: '0.35rem 0.6rem',
                fontSize: '0.8rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color)',
                background: 'var(--surface)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">Use Saved Address...</option>
              {savedAddresses.map((addr) => (
                <option key={addr._id} value={addr._id}>
                  {addr.label || 'Address'} - {addr.hostelName || addr.city || addr.fullAddress?.slice(0, 25)}
                </option>
              ))}
            </select>
          )}
          {userLocation && (
            <button
              type="button"
              onClick={handleClearLocation}
              className="btn-secondary"
              style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
              title="Clear location filter"
            >
              <X size={14} /> Clear
            </button>
          )}
        </div>
        {locationError && (
          <p style={{ width: '100%', margin: 0, fontSize: '0.78rem', color: 'var(--danger)' }}>
            {locationError}
          </p>
        )}
      </div>

      {/* Manual Location Modal */}
      {showManualModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div className="glass-card" style={{ width: '100%', maxWidth: '400px', padding: '1.25rem', background: '#fff' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.05rem', fontWeight: '700' }}>
              Set Discovery Location
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <input
                type="text"
                placeholder="Area / Locality Label (e.g. Campus Gate)"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                style={{ padding: '0.5rem', borderRadius: '0.375rem', border: '1px solid var(--border-color)' }}
              />
              <input
                type="number"
                step="any"
                placeholder="Latitude (-90 to 90)"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                style={{ padding: '0.5rem', borderRadius: '0.375rem', border: '1px solid var(--border-color)' }}
              />
              <input
                type="number"
                step="any"
                placeholder="Longitude (-180 to 180)"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                style={{ padding: '0.5rem', borderRadius: '0.375rem', border: '1px solid var(--border-color)' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="btn-secondary"
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const valid = validateLocation({
                      lat: manualLat,
                      lng: manualLng,
                      label: manualLabel || 'Custom Location',
                    });
                    if (!valid) {
                      setLocationError('Please enter valid latitude (-90..90), longitude (-180..180), and label.');
                      return;
                    }
                    setUserLocation(valid);
                    setLocationError('');
                    try {
                      localStorage.setItem('nearcart_user_location', JSON.stringify(valid));
                    } catch {}
                    setShowManualModal(false);
                  }}
                  className="btn-primary"
                  style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem' }}
                >
                  Apply Location
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Categories Horizontal Selector */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            Categories
          </h3>
          {(selectedCategory || submittedSearch) && (
            <button
              onClick={() => {
                setSelectedCategory('');
                setSubmittedSearch('');
                setSearchInput('');
                updateUrlParams('', '');
              }}
              style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '700' }}
            >
              Clear Filter
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', overflowX: 'auto', paddingBottom: '0.5rem' }}>
          <CategoryCard
            category={{ name: 'All Shops' }}
            isSelected={selectedCategory === ''}
            onClick={() => handleCategorySelect('')}
          />
          {categories.map((cat) => (
            <CategoryCard
              key={cat._id}
              category={cat}
              isSelected={selectedCategory === cat._id}
              onClick={() => handleCategorySelect(cat._id)}
            />
          ))}
        </div>
      </div>

      {/* Guidance Banner */}
      <div
        className="glass-card"
        style={{
          padding: '1.25rem 1.5rem',
          marginBottom: '2rem',
          background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)',
          border: '1px solid #bae6fd',
          borderRadius: '0.75rem',
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          color: '#0369a1',
        }}
      >
        <div style={{ width: '2.5rem', height: '2.5rem', borderRadius: '50%', background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 2px 8px rgba(3, 105, 161, 0.15)' }}>
          <Store size={22} style={{ color: 'var(--primary)' }} />
        </div>
        <div>
          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: '#0c4a6e' }}>
            Shop-First Ordering
          </h4>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.85rem', color: '#0369a1' }}>
            Select a shop or hotel below to view its full product menu and place an order.
          </p>
        </div>
      </div>

      {/* Nearby Shops Section */}
      <div style={{ marginBottom: '2.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
              {selectedCategory ? `Shops in ${categoryTitle}` : submittedSearch ? `Shops matching "${submittedSearch}"` : 'Nearby Shops & Hotels'}
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.2rem 0 0 0' }}>
              Select a shop to view its exclusive items and menu
            </p>
          </div>
        </div>

        {!userLocation ? (
          <div className="glass-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <MapPin size={28} style={{ color: 'var(--primary)', marginBottom: '0.5rem' }} />
            <h3 style={{ margin: '0 0 0.4rem 0', fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
              Select Your Discovery Location
            </h3>
            <p style={{ margin: '0 0 1.15rem 0', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Choose your location to discover nearby shops within 10 km.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={handleDetectLocation}
                disabled={detectingLocation}
                className="btn-primary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Navigation size={14} />
                {detectingLocation ? 'Detecting...' : 'Use My Current Location (GPS)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualLat('');
                  setManualLng('');
                  setManualLabel('');
                  setLocationError('');
                  setShowManualModal(true);
                }}
                className="btn-secondary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.85rem' }}
              >
                Choose Location Manually
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="shops-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.25rem' }}>
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="glass-card"
                style={{ padding: '1.25rem', minHeight: '190px', opacity: 0.65, background: '#f8fafc' }}
              >
                <div style={{ height: '1.2rem', width: '60%', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '0.75rem' }} />
                <div style={{ height: '0.85rem', width: '40%', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '1.25rem' }} />
                <div style={{ height: '0.85rem', width: '90%', background: '#e2e8f0', borderRadius: '0.35rem', marginBottom: '0.5rem' }} />
                <div style={{ height: '0.85rem', width: '75%', background: '#e2e8f0', borderRadius: '0.35rem' }} />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="glass-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--danger)', fontSize: '0.95rem' }}>
            {error}
          </div>
        ) : shops.length === 0 ? (
          <div className="glass-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.95rem' }}>
            No shops available {selectedCategory ? `under category "${categoryTitle}"` : submittedSearch ? `matching "${submittedSearch}"` : 'at the moment'}.
          </div>
        ) : (
          <>
            {(() => {
              const nearbyShops = shops.filter((s) => !s.isLegacyFallback);
              const legacyShops = shops.filter((s) => s.isLegacyFallback);
              return (
                <>
                  {nearbyShops.length > 0 ? (
                    <div className="shops-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.25rem' }}>
                      {nearbyShops.map((shopItem) => (
                        <ShopCard
                          key={shopItem._id}
                          shop={shopItem}
                          onClick={() => handleShopClick(shopItem)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="glass-card" style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.92rem' }}>
                      No verified shops found within 10 km of {userLocation.label}.
                    </div>
                  )}

                  {legacyShops.length > 0 && (
                    <div style={{ marginTop: '2.25rem' }}>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-primary)', margin: '0 0 0.25rem 0' }}>
                        Other Available Shops
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 1rem 0' }}>
                        Shops without pinned map coordinates
                      </p>
                      <div className="shops-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.25rem' }}>
                        {legacyShops.map((shopItem) => (
                          <ShopCard
                            key={shopItem._id}
                            shop={shopItem}
                            onClick={() => handleShopClick(shopItem)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </>
        )}
      </div>

      {/* Closed Shop Modal */}
      <ClosedShopModal
        shop={closedModalShop}
        isOpen={Boolean(closedModalShop)}
        onClose={() => setClosedModalShop(null)}
        onBrowseMenu={() => handleBrowseClosedShop(closedModalShop)}
      />

      {/* Available Coupon Popup */}
      <CouponPopupModal />

    </div>
  );
}
