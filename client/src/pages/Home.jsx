import React, { useEffect, useState } from 'react';
import api from '../services/api';
import { readPublicCache, writePublicCache } from '../services/offlineCache';
import { optimizeCloudinaryUrl } from '../components/StudentUIComponents';

export default function Home() {
  const initialCached = readPublicCache('home_media');
  const [media, setMedia] = useState(() => (Array.isArray(initialCached) ? initialCached : []));
  const [loading, setLoading] = useState(() => !Array.isArray(initialCached));

  useEffect(() => {
    let cancelled = false;

    const loadHomeMedia = async () => {
      try {
        const res = await api.get('/home-media');
        if (!cancelled && res?.success && Array.isArray(res.media)) {
          setMedia(res.media);
          writePublicCache('home_media', res.media);
        }
      } catch {
        // Keep cached media if offline/unavailable
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadHomeMedia();

    const handleOnline = () => loadHomeMedia();
    window.addEventListener('online', handleOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return (
    <div className="container" style={{ padding: '1.5rem 0.75rem 3.5rem 0.75rem', maxWidth: '1080px' }}>
      {loading ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1.25rem',
          }}
        >
          {[1, 2].map((n) => (
            <div
              key={n}
              className="glass-card"
              style={{ height: '280px', background: '#f1f5f9', opacity: 0.7 }}
            />
          ))}
        </div>
      ) : media.length === 0 ? (
        <div
          className="glass-card"
          style={{
            padding: '3rem 1.5rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.95rem',
          }}
        >
          No posters or videos are available right now.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: media.length === 1 ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '1.25rem',
            alignItems: 'start',
          }}
        >
          {media.map((item) => {
            const isVideo = item.mediaType === 'video';
            const src =
              item.mediaType === 'image'
                ? optimizeCloudinaryUrl(item.mediaUrl, 1200)
                : item.mediaUrl;

            return (
              <div
                key={item._id}
                className="glass-card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  borderRadius: '0.9rem',
                  background: '#0f172a',
                }}
              >
                {isVideo ? (
                  <video
                    src={src}
                    controls
                    playsInline
                    preload="metadata"
                    style={{
                      width: '100%',
                      maxHeight: '520px',
                      display: 'block',
                      background: '#000000',
                    }}
                  />
                ) : (
                  <img
                    src={src}
                    alt={item.title || 'NearCart Poster'}
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: 'auto',
                      maxHeight: '560px',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
