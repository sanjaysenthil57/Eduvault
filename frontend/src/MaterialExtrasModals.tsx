import React, { useEffect, useState } from 'react';
import { Copy, Download, History, QrCode, Star, Upload } from 'lucide-react';

import { API } from './api';

export function VersionHistoryModal({
  token,
  material,
  isOwner,
  onClose,
  onUpdated,
  onToast
}: {
  token: string;
  material: any;
  isOwner: boolean;
  onClose: () => void;
  onUpdated: () => void;
  onToast: (msg: string) => void;
}) {
  const [versions, setVersions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [changeNote, setChangeNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadVersions = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/materials/${material._id}/versions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to load version history');
      setVersions(data.versions || []);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to load version history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadVersions(); }, [material._id]);

  const downloadVersion = async (v: any) => {
    try {
      const res = await fetch(`${API}/materials/${material._id}/versions/${v.version}/file`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw Error('Unable to download version');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = v.fileName || `v${v.version}-${material.title}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to download version');
    }
  };

  const uploadNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return onToast('Select an updated file');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.set('file', file);
      fd.set('changeNote', changeNote || 'Updated resource version');
      const res = await fetch(`${API}/materials/${material._id}/version`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to upload new version');
      setChangeNote('');
      setFile(null);
      onToast(`Uploaded v${data.version} and submitted for re-approval`);
      onUpdated();
      await loadVersions();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to upload version');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="modal-back">
      <div className="modal modal-wide">
        <button type="button" className="close" aria-label="Close version history" onClick={onClose}>×</button>
        <h2><History size={18} /> Version Control — {material.title}</h2>
        <p>Immutable version history and re-approval workflow.</p>

        {isOwner && (
          <form className="version-upload-box" onSubmit={uploadNewVersion}>
            <h4><Upload size={15} /> Upload New Version (triggers re-approval)</h4>
            <label>Change Note</label>
            <input value={changeNote} onChange={e => setChangeNote(e.target.value)} placeholder="e.g. Updated Unit 1 examples & diagrams" required />
            <label>Updated File</label>
            <input type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg" onChange={e => setFile(e.target.files?.[0] || null)} required />
            <button className="primary full" disabled={uploading}>{uploading ? 'Uploading...' : 'Publish New Version for Review'}</button>
          </form>
        )}

        <div className="version-list">
          {loading ? <p>Loading versions...</p> : versions.map(v => (
            <div key={v.version} className="managed-user">
              <div>
                <b>v{v.version} {v.isCurrent ? '(Current)' : ''} — {v.fileName}</b>
                <small>{v.changeNote || 'Initial upload'} · By {v.updatedBy} · {new Date(v.createdAt).toLocaleString()}</small>
                <span className="managed-role">Status: {v.status}</span>
              </div>
              {v.filePath && (
                <button type="button" className="outline" onClick={() => void downloadVersion(v)}>
                  <Download size={14} />Download v{v.version}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function QrAccessModal({
  token,
  material,
  onClose,
  onToast
}: {
  token: string;
  material: any;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [qrData, setQrData] = useState<{ shareUrl: string; svg: string; version: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`${API}/materials/${material._id}/qr`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw Error(data.message || 'Unable to generate QR code');
        setQrData(data);
      })
      .catch(err => onToast(err instanceof Error ? err.message : 'Unable to generate QR code'))
      .finally(() => setLoading(false));
  }, [material._id, token, onToast]);

  const copyLink = async () => {
    if (!qrData?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(qrData.shareUrl);
      onToast('QR access link copied');
    } catch {
      onToast('Copy failed — copy URL manually');
    }
  };

  return (
    <div className="modal-back">
      <div className="modal">
        <button type="button" className="close" aria-label="Close QR modal" onClick={onClose}>×</button>
        <h2><QrCode size={18} /> QR Quick Access</h2>
        <p>{material.title} (v{qrData?.version || material.version || 1})</p>
        {loading && <p>Generating QR code...</p>}
        {qrData && (
          <div className="qr-box">
            <div className="qr-svg-wrap" dangerouslySetInnerHTML={{ __html: qrData.svg }} />
            <input readOnly value={qrData.shareUrl} />
            <button type="button" className="primary full" onClick={() => void copyLink()}>
              <Copy size={15} />Copy Direct QR Link
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function FeedbackModal({
  token,
  material,
  onClose,
  onToast
}: {
  token: string;
  material: any;
  onClose: () => void;
  onToast: (msg: string) => void;
}) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [summary, setSummary] = useState<{ averageRating: number; totalReviews: number; reviews: any[] }>({
    averageRating: 0,
    totalReviews: 0,
    reviews: []
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`${API}/materials/${material._id}/feedback`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw Error(data.message || 'Unable to load feedback');
        setSummary(data);
        if (data.myFeedback) {
          setRating(data.myFeedback.rating);
          setComment(data.myFeedback.comment || '');
        }
      })
      .catch(err => onToast(err instanceof Error ? err.message : 'Unable to load feedback'));
  }, [material._id, token, onToast]);

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API}/materials/${material._id}/feedback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to save feedback');
      setSummary(data);
      onToast('Feedback saved');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to save feedback');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-back">
      <div className="modal">
        <button type="button" className="close" aria-label="Close feedback modal" onClick={onClose}>×</button>
        <h2><Star size={18} /> Resource Feedback</h2>
        <p>{material.title} · Average rating: <b>{summary.averageRating || 0} / 5</b> ({summary.totalReviews} review{summary.totalReviews === 1 ? '' : 's'})</p>

        <form onSubmit={submitFeedback}>
          <label>Your Rating</label>
          <div className="star-row">
            {[1, 2, 3, 4, 5].map(val => (
              <button
                key={val}
                type="button"
                className={`star-btn ${rating >= val ? 'active' : ''}`}
                onClick={() => setRating(val)}
                aria-label={`${val} stars`}
              >
                <Star size={18} fill={rating >= val ? 'currentColor' : 'none'} />
              </button>
            ))}
          </div>
          <label>Comment</label>
          <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} placeholder="Share clarity, quality, or improvement feedback..." />
          <button className="primary full" disabled={saving}>{saving ? 'Submitting...' : 'Submit Feedback'}</button>
        </form>

        <div className="version-list" style={{ marginTop: 14 }}>
          {summary.reviews.map((r: any) => (
            <div key={r._id} className="managed-user">
              <div>
                <b>{r.userName || 'User'} · {'★'.repeat(r.rating)}</b>
                <small>{r.comment || 'No written comment'}</small>
              </div>
              <small>{new Date(r.createdAt).toLocaleDateString()}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
