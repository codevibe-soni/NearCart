import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import {
  Smartphone,
  PackageMinus,
  Users,
  ShoppingBag,
  AlertCircle,
} from 'lucide-react';

const POLL_INTERVAL_MS = 8000; // Auto-refresh every 8 seconds

function SimpleStatCard({ title, value, subtitle, icon: Icon, accent }) {
  return (
    <div
      className="glass-card"
      style={{
        padding: '1.6rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        borderTop: `4px solid ${accent}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <span
          style={{
            fontSize: '0.82rem',
            fontWeight: 800,
            color: 'var(--text-secondary)',
            letterSpacing: '0.6px',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </span>
        <div
          style={{
            width: '2.6rem',
            height: '2.6rem',
            borderRadius: '0.7rem',
            background: `${accent}18`,
            color: accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Icon size={22} />
        </div>
      </div>

      <div
        style={{
          fontSize: '2.2rem',
          fontWeight: 800,
          color: 'var(--text-primary)',
          lineHeight: 1.1,
        }}
      >
        {value}
      </div>

      <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
        {subtitle}
      </div>
    </div>
  );
}

export default function UserAnalyticsDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLiveStats = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await api.get('/admin/analytics/users');
      if (res && res.success) {
        setData(res);
        setError('');
      } else {
        setError(res?.message || 'Unable to load analytics.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to load analytics.');
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveStats(true);
    const timer = setInterval(() => {
      fetchLiveStats(false);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchLiveStats]);

  if (loading && !data) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1.25rem' }}>
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="glass-card"
            style={{ height: '165px', background: 'rgba(148, 163, 184, 0.14)' }}
          />
        ))}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="glass-card" style={{ padding: '2rem', textAlign: 'center' }}>
        <AlertCircle size={30} color="#ef4444" style={{ marginBottom: '0.6rem' }} />
        <p style={{ color: '#ef4444', fontWeight: 600, marginBottom: '1rem' }}>{error}</p>
        <button type="button" className="btn-primary" onClick={() => fetchLiveStats(true)}>
          Retry
        </button>
      </div>
    );
  }

  const updatedLabel = data?.updatedAt
    ? new Date(data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Live status header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              background: 'rgba(16, 185, 129, 0.14)',
              color: '#059669',
              fontSize: '0.76rem',
              fontWeight: 800,
              letterSpacing: '0.5px',
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#10b981',
              }}
            />
            LIVE
          </span>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Auto-updates every 8s
          </span>
        </div>

        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Last updated: <strong>{updatedLabel}</strong>
        </span>
      </div>

      {/* 4 Simple Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1.25rem' }}>
        <SimpleStatCard
          title="Total App Installs"
          value={data?.totalAppInstalls ?? 0}
          subtitle="Unique devices that installed NearCart"
          icon={Smartphone}
          accent="#2563eb"
        />

        <SimpleStatCard
          title="App Uninstalls"
          value={data?.appUninstalls?.label || 'Uninstall count unavailable'}
          subtitle={
            data?.appUninstalls?.reason ||
            'Browsers and PWAs do not provide a reliable uninstall event.'
          }
          icon={PackageMinus}
          accent="#64748b"
        />

        <SimpleStatCard
          title="Active Users Now"
          value={data?.activeUsersNow ?? 0}
          subtitle={`Users with meaningful activity in the last ${data?.activeWindowMinutes ?? 15} minutes`}
          icon={Users}
          accent="#10b981"
        />

        <SimpleStatCard
          title="Delivered Orders"
          value={data?.deliveredOrders ?? 0}
          subtitle={`Today: ${data?.deliveredOrdersToday ?? 0} delivered`}
          icon={ShoppingBag}
          accent="#8b5cf6"
        />
      </div>

      {/* Simple Active Users List (Name, Role, Last Active Time only) */}
      <div className="glass-card" style={{ padding: '1.35rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            Currently Active Users (Last {data?.activeWindowMinutes ?? 15} Minutes)
          </h3>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Showing {data?.activeUsersList?.length ?? 0} recent active users
          </span>
        </div>

        {!data?.activeUsersList || data.activeUsersList.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            No users have recorded meaningful activity in the last {data?.activeWindowMinutes ?? 15} minutes.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                  <th style={{ padding: '0.55rem 0.5rem' }}>Name</th>
                  <th style={{ padding: '0.55rem 0.5rem' }}>Role</th>
                  <th style={{ padding: '0.55rem 0.5rem' }}>Last Active</th>
                </tr>
              </thead>
              <tbody>
                {data.activeUsersList.map((u) => (
                  <tr key={u._id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</td>
                    <td style={{ padding: '0.55rem 0.5rem', color: 'var(--text-secondary)' }}>{u.role}</td>
                    <td style={{ padding: '0.55rem 0.5rem', color: 'var(--text-secondary)' }}>
                      {u.lastActiveAt
                        ? new Date(u.lastActiveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
