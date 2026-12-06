import React, { useState, useEffect } from 'react';
import api from '../services/api';
import {
  Plus,
  Edit2,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Video as VideoIcon,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function HomeMediaManagement() {
  const [mediaList, setMediaList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [title, setTitle] = useState('');
  const [displayOrder, setDisplayOrder] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState('image');

  const fetchMedia = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/admin/home-media');
      if (res.success) {
        setMediaList(res.media || []);
      } else {
        setError(res.message || 'Failed to load home page media');
      }
    } catch (err) {
      setError(err.message || 'Failed to load home page media');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedia();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const resetForm = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setShowForm(false);
    setEditingItem(null);
    setTitle('');
    setDisplayOrder('');
    setIsActive(true);
    setSelectedFile(null);
    setPreviewUrl('');
    setPreviewType('image');
  };

  const openCreate = () => {
    resetForm();
    setDisplayOrder(String(mediaList.length));
    setShowForm(true);
  };

  const openEdit = (item) => {
    resetForm();
    setEditingItem(item);
    setTitle(item.title || '');
    setDisplayOrder(String(item.displayOrder ?? 0));
    setIsActive(item.isActive !== false);
    setPreviewUrl(item.mediaUrl || '');
    setPreviewType(item.mediaType || 'image');
    setShowForm(true);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mime = file.type.toLowerCase();
    const isVideo = mime === 'video/mp4' || mime === 'video/webm';
    const isImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(mime);

    if (!isVideo && !isImage) {
      setError('Unsupported file format. Allowed: JPG, JPEG, PNG, WEBP, GIF, MP4, WebM.');
      return;
    }
    if (isVideo && file.size > 25 * 1024 * 1024) {
      setError('Video size must not exceed 25MB.');
      return;
    }
    if (isImage && file.size > 5 * 1024 * 1024) {
      setError('Image/GIF size must not exceed 5MB.');
      return;
    }

    setError('');
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setPreviewType(isVideo ? 'video' : mime === 'image/gif' ? 'gif' : 'image');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!editingItem && !selectedFile) {
      setError('Please select a poster image or video file.');
      return;
    }

    const formData = new FormData();
    formData.append('title', title.trim());
    if (displayOrder !== '') {
      formData.append('displayOrder', String(Number(displayOrder) || 0));
    }
    formData.append('isActive', String(isActive));
    if (selectedFile) {
      formData.append('media', selectedFile);
    }

    setSubmitting(true);
    try {
      const res = editingItem
        ? await api.put(`/admin/home-media/${editingItem._id}`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          })
        : await api.post('/admin/home-media', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });

      if (res.success) {
        setSuccess(editingItem ? 'Home media updated successfully.' : 'Home media uploaded successfully.');
        resetForm();
        await fetchMedia();
      } else {
        setError(res.message || 'Operation failed');
      }
    } catch (err) {
      setError(err.message || 'Failed to save home media');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (item) => {
    setError('');
    setSuccess('');
    try {
      const res = await api.patch(`/admin/home-media/${item._id}/toggle`);
      if (res.success && res.media) {
        setMediaList((prev) => prev.map((m) => (m._id === item._id ? res.media : m)));
        setSuccess(`Media ${res.media.isActive ? 'activated' : 'deactivated'}.`);
      }
    } catch (err) {
      setError(err.message || 'Failed to update status');
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm('Delete this home page poster/video permanently?')) return;
    setError('');
    setSuccess('');
    try {
      const res = await api.delete(`/admin/home-media/${item._id}`);
      if (res.success) {
        setMediaList((prev) => prev.filter((m) => m._id !== item._id));
        setSuccess('Home media deleted successfully.');
      }
    } catch (err) {
      setError(err.message || 'Failed to delete media');
    }
  };

  const handleMove = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= mediaList.length) return;

    const reordered = [...mediaList];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const orderedIds = reordered.map((item) => item._id);
    setMediaList(reordered.map((item, idx) => ({ ...item, displayOrder: idx })));

    try {
      const res = await api.patch('/admin/home-media/reorder', { orderedIds });
      if (res.success && Array.isArray(res.media)) {
        setMediaList(res.media);
        setSuccess('Display order updated.');
      }
    } catch (err) {
      setError(err.message || 'Failed to reorder media');
      fetchMedia();
    }
  };

  return (
    <div className="glass-card" style={{ padding: '1.75rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            Home Page Posters &amp; Videos
          </h2>
          <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Upload, preview, reorder, activate/deactivate, or delete media displayed on the public Home page.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus size={18} /> Upload Poster / Video
        </button>
      </div>

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: 'var(--radius-sm)', color: 'var(--danger)', marginBottom: '1rem', fontSize: '0.875rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: 'var(--radius-sm)', color: 'var(--success)', marginBottom: '1rem', fontSize: '0.875rem' }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.5rem', background: '#f8fafc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700' }}>
              {editingItem ? 'Edit Home Page Media' : 'Upload Home Page Media'}
            </h3>
            <button type="button" onClick={resetForm} className="btn-secondary" style={{ padding: '0.3rem 0.6rem' }}>
              <X size={16} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Title (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Weekend Specials Banner"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Display Order</label>
              <input
                type="number"
                className="form-input"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                min={0}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">
              Media File {editingItem ? '(Leave empty to keep existing media)' : '(JPG, PNG, WEBP, GIF ≤ 5MB • MP4, WebM ≤ 25MB)'}
            </label>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1rem',
                background: '#ffffff',
                border: '1px dashed #94a3b8',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                fontSize: '0.875rem',
                fontWeight: '600',
              }}
            >
              <Upload size={16} />
              <span>{selectedFile ? selectedFile.name : 'Choose Image or Video'}</span>
              <input
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/gif,video/mp4,video/webm"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {previewUrl && (
            <div style={{ marginBottom: '1rem', borderRadius: '0.75rem', overflow: 'hidden', border: '1px solid var(--border-color)', background: '#0f172a', maxWidth: '520px' }}>
              {previewType === 'video' ? (
                <video src={previewUrl} controls playsInline style={{ width: '100%', maxHeight: '280px', display: 'block' }} />
              ) : (
                <img src={previewUrl} alt="Preview" style={{ width: '100%', maxHeight: '280px', objectFit: 'contain', display: 'block' }} />
              )}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: '600', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span>Active (visible on Home page)</span>
            </label>

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button type="button" onClick={resetForm} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary">
                {submitting ? 'Saving...' : editingItem ? 'Save Changes' : 'Upload Media'}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Loading home page media...</p>
      ) : mediaList.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2.5rem 1rem', border: '1px dashed var(--border-color)', borderRadius: '0.75rem', color: 'var(--text-muted)' }}>
          No home page posters or videos uploaded yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '1.25rem' }}>
          {mediaList.map((item, idx) => (
            <div key={item._id} className="glass-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', background: '#ffffff' }}>
              <div style={{ position: 'relative', borderRadius: '0.5rem', overflow: 'hidden', background: '#0f172a', height: '180px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {item.mediaType === 'video' ? (
                  <video src={item.mediaUrl} controls playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                ) : (
                  <img src={item.mediaUrl} alt={item.title || 'Home Poster'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                )}
                <span
                  style={{
                    position: 'absolute',
                    top: '0.5rem',
                    left: '0.5rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '9999px',
                    fontSize: '0.7rem',
                    fontWeight: '700',
                    background: 'rgba(15, 23, 42, 0.8)',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  {item.mediaType === 'video' ? <VideoIcon size={12} /> : <ImageIcon size={12} />}
                  {item.mediaType.toUpperCase()}
                </span>
                <span
                  style={{
                    position: 'absolute',
                    top: '0.5rem',
                    right: '0.5rem',
                    padding: '0.2rem 0.55rem',
                    borderRadius: '9999px',
                    fontSize: '0.7rem',
                    fontWeight: '700',
                    background: item.isActive ? '#10b981' : '#64748b',
                    color: '#ffffff',
                  }}
                >
                  {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.92rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.title || 'Untitled Media'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Order: #{item.displayOrder ?? idx}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    className="btn-secondary"
                    style={{ padding: '0.3rem 0.45rem' }}
                    title="Move Up"
                    aria-label="Move Up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === mediaList.length - 1}
                    className="btn-secondary"
                    style={{ padding: '0.3rem 0.45rem' }}
                    title="Move Down"
                    aria-label="Move Down"
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => openEdit(item)} className="btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}>
                  <Edit2 size={14} /> Edit
                </button>
                <button type="button" onClick={() => handleToggle(item)} className="btn-secondary" style={{ flex: 1, fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}>
                  {item.isActive ? <ToggleRight size={15} style={{ color: '#10b981' }} /> : <ToggleLeft size={15} />}
                  {item.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="btn-secondary"
                  style={{ padding: '0.4rem 0.65rem', color: 'var(--danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  title="Delete"
                  aria-label="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
