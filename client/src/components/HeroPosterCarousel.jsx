import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Store,
  ShoppingBag,
  MapPin,
  Package,
  Compass,
  ShoppingCart,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
} from 'lucide-react';
import api from '../services/api';
import posterShopLocally from '../assets/posters/poster-shop-locally.jpg';
import posterStationery from '../assets/posters/poster-stationery.jpg';
import posterElectronics from '../assets/posters/poster-electronics.jpg';
import posterDailyEssentials from '../assets/posters/poster-daily-essentials.jpg';
import posterLocalSellers from '../assets/posters/poster-local-sellers.jpg';
import posterConvenientShopping from '../assets/posters/poster-convenient-shopping.jpg';

const DEFAULT_POSTERS = [
  {
    _id: 'default-shop-locally',
    badge: 'LOCAL FIRST',
    title: 'Shop Locally, Shop Nearby',
    subtitle: 'Discover nearby local shops and support local businesses around you.',
    ctaText: 'Explore Shops',
    imageUrl: posterShopLocally,
    imageAlt: 'Welcoming Indian neighborhood retail shop storefront',
    gradient: 'linear-gradient(135deg, #0284c7 0%, #0369a1 55%, #0c4a6e 100%)',
    Icon: Store,
  },
  {
    _id: 'default-stationery',
    badge: 'STATIONERY & STUDY',
    title: 'Stationery Shopping',
    subtitle: 'Find notebooks, pens, art materials, and stationery products from local shops.',
    ctaText: 'Browse Stationery',
    imageUrl: posterStationery,
    imageAlt: 'Modern Indian stationery shop display with notebooks and pens',
    gradient: 'linear-gradient(135deg, #0f766e 0%, #0d9488 50%, #115e59 100%)',
    Icon: ShoppingBag,
  },
  {
    _id: 'default-electronics',
    badge: 'TECH & ACCESSORIES',
    title: 'Electronics Nearby',
    subtitle: 'Discover headphones, chargers, keyboards, and accessories from registered local stores.',
    ctaText: 'Find Electronics',
    imageUrl: posterElectronics,
    imageAlt: 'Local electronics shop displaying headphones, chargers, and keyboards',
    gradient: 'linear-gradient(135deg, #4338ca 0%, #4f46e5 55%, #312e81 100%)',
    Icon: Package,
  },
  {
    _id: 'default-daily-essentials',
    badge: '10 KM RADIUS',
    title: 'Daily Essentials',
    subtitle: 'Order fresh groceries and daily-use products from stores within 10 km.',
    ctaText: 'Discover Nearby',
    imageUrl: posterDailyEssentials,
    imageAlt: 'Fresh grocery and daily-use essentials in a local Indian store',
    gradient: 'linear-gradient(135deg, #0369a1 0%, #2563eb 55%, #1e3a8a 100%)',
    Icon: Compass,
  },
  {
    _id: 'default-local-sellers',
    badge: 'DIRECT SELLERS',
    title: 'Support Local Sellers',
    subtitle: 'Connect directly with neighborhood shopkeepers and trusted local sellers.',
    ctaText: 'View Sellers',
    imageUrl: posterLocalSellers,
    imageAlt: 'Friendly Indian shopkeeper interacting with a customer at the counter',
    gradient: 'linear-gradient(135deg, #b45309 0%, #d97706 55%, #78350f 100%)',
    Icon: MapPin,
  },
  {
    _id: 'default-convenient-shopping',
    badge: 'FAST & SIMPLE',
    title: 'Convenient Shopping',
    subtitle: 'Browse products, add to cart, and place orders effortlessly through NearCart.',
    ctaText: 'Start Shopping',
    imageUrl: posterConvenientShopping,
    imageAlt: 'Customer using a smartphone for online local shopping',
    gradient: 'linear-gradient(135deg, #1e293b 0%, #334155 55%, #0f172a 100%)',
    Icon: ShoppingCart,
  },
];

export default function HeroPosterCarousel({ onExplore }) {
  const navigate = useNavigate();
  const [posters, setPosters] = useState(DEFAULT_POSTERS);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    let cancelled = false;
    api
      .get('/posters/active')
      .then((res) => {
        if (!cancelled && res?.success && Array.isArray(res.posters) && res.posters.length > 0) {
          setPosters(res.posters);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (posters.length <= 1 || isPaused || prefersReducedMotion) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % posters.length);
    }, 1000);
    return () => clearInterval(timer);
  }, [posters.length, isPaused, prefersReducedMotion]);

  if (posters.length === 0) return null;

  const safeIndex = activeIndex % posters.length;

  const handlePrev = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + posters.length) % posters.length);
  };

  const handleNext = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % posters.length);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + posters.length) % posters.length);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % posters.length);
    }
  };

  const handleCtaClick = (poster) => {
    if (poster.ctaLink) {
      if (poster.ctaLink.startsWith('http://') || poster.ctaLink.startsWith('https://')) {
        window.open(poster.ctaLink, '_blank', 'noopener,noreferrer');
      } else {
        navigate(poster.ctaLink);
      }
      return;
    }
    if (onExplore) onExplore();
  };

  return (
    <div
      className="hero-poster-card"
      role="region"
      aria-roledescription="carousel"
      aria-label="NearCart featured promotions"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      style={{ position: 'relative' }}
    >
      <div
        style={{
          display: 'flex',
          height: '100%',
          width: '100%',
          transform: `translateX(-${safeIndex * 100}%)`,
          transition: prefersReducedMotion
            ? 'none'
            : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {posters.map((poster) => {
          const IconComponent = poster.Icon || Store;
          return (
          <div
            key={poster._id}
            style={{
              minWidth: '100%',
              height: '100%',
              background: poster.gradient || 'linear-gradient(135deg, #0284c7 0%, #0369a1 55%, #0c4a6e 100%)',
              color: '#ffffff',
              padding: 'clamp(1.1rem, 3vw, 2.25rem)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.25rem',
              boxSizing: 'border-box',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{ maxWidth: poster.imageUrl ? '62%' : '75%', textAlign: 'left', zIndex: 1 }}>
              {poster.badge && (
                <span
                  style={{
                    display: 'inline-block',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '9999px',
                    background: 'rgba(255, 255, 255, 0.16)',
                    color: '#e0f2fe',
                    fontSize: '0.7rem',
                    fontWeight: '800',
                    letterSpacing: '0.06em',
                    marginBottom: '0.55rem',
                  }}
                >
                  {poster.badge}
                </span>
              )}
              <h2
                style={{
                  margin: '0 0 0.45rem 0',
                  fontSize: 'clamp(1.1rem, 2.6vw, 1.85rem)',
                  fontWeight: '800',
                  lineHeight: 1.2,
                  color: '#ffffff',
                }}
              >
                {poster.title}
              </h2>
              {poster.subtitle && (
                <p
                  style={{
                    margin: '0 0 0.9rem 0',
                    fontSize: 'clamp(0.78rem, 1.4vw, 0.96rem)',
                    color: 'rgba(255, 255, 255, 0.9)',
                    lineHeight: 1.45,
                  }}
                >
                  {poster.subtitle}
                </p>
              )}
              {(poster.ctaText || onExplore) && (
                <button
                  type="button"
                  onClick={() => handleCtaClick(poster)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.42rem 0.9rem',
                    borderRadius: '9999px',
                    border: 'none',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                  }}
                >
                  {poster.ctaText || 'Explore Shops'} <ArrowRight size={14} />
                </button>
              )}
            </div>

            {poster.imageUrl ? (
              <img
                src={poster.imageUrl}
                alt={poster.imageAlt || poster.title}
                loading="lazy"
                style={{
                  width: 'clamp(110px, 32vw, 280px)',
                  height: 'clamp(96px, 24vw, 210px)',
                  objectFit: 'cover',
                  borderRadius: '0.85rem',
                  border: '1px solid rgba(255, 255, 255, 0.28)',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.28)',
                  flexShrink: 0,
                  zIndex: 1,
                }}
              />
            ) : (
              <div
                style={{
                  width: 'clamp(64px, 14vw, 124px)',
                  height: 'clamp(64px, 14vw, 124px)',
                  borderRadius: '1.25rem',
                  background: 'rgba(255, 255, 255, 0.14)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <IconComponent size={44} color="#ffffff" />
              </div>
            )}
          </div>
          );
        })}
      </div>

      {posters.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous poster"
            style={{
              position: 'absolute',
              left: '0.6rem',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '2rem',
              height: '2rem',
              borderRadius: '9999px',
              border: 'none',
              background: 'rgba(15, 23, 42, 0.45)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 2,
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next poster"
            style={{
              position: 'absolute',
              right: '0.6rem',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '2rem',
              height: '2rem',
              borderRadius: '9999px',
              border: 'none',
              background: 'rgba(15, 23, 42, 0.45)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              zIndex: 2,
            }}
          >
            <ChevronRight size={18} />
          </button>

          <div
            style={{
              position: 'absolute',
              bottom: '0.65rem',
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              gap: '0.4rem',
              zIndex: 2,
            }}
          >
            {posters.map((p, idx) => (
              <button
                key={p._id}
                type="button"
                aria-label={`Go to poster ${idx + 1}`}
                aria-current={idx === safeIndex ? 'true' : undefined}
                onClick={() => setActiveIndex(idx)}
                style={{
                  width: idx === safeIndex ? '1.25rem' : '0.45rem',
                  height: '0.45rem',
                  borderRadius: '9999px',
                  border: 'none',
                  padding: 0,
                  background: idx === safeIndex ? '#ffffff' : 'rgba(255, 255, 255, 0.5)',
                  cursor: 'pointer',
                  transition: 'width 0.2s ease, background 0.2s ease',
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
