import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Download, Eye } from 'lucide-react';

import { API } from './api';

type StaffMember = {
  _id: string;
  name: string;
  photo?: string;
  subjects?: string[];
};

type Resource = {
  _id?: string;
  title?: string;
  subject?: string;
  category?: string;
  semester?: string;
  unit?: string;
  fileName?: string;
  filePath?: string;
  status?: string;
  publishedAt?: string;
  createdAt?: string;
  marksData?: { score: number; total: number }[];
  uploader?: string | { _id?: string };
};

type Props = {
  token: string;
  items: Resource[];
  lastLogin: number;
  onToast: (message: string) => void;
  onView: (item: Resource) => void;
  onDownload: (item: Resource) => void;
};

const photoSource = (photo: string) => {
  if (/^(https?:\/\/|data:image\/|blob:)/i.test(photo)) return photo;
  return `${API.replace(/\/api$/, '')}/${photo.replace(/^\/+/, '')}`;
};

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();

export default function StaffDirectory({ token, items, lastLogin, onToast, onView, onDownload }: Props) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);

  useEffect(() => {
    let active = true;

    const loadStaff = async () => {
      try {
        const response = await fetch(`${API}/users/staff`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();
        if (!response.ok) throw Error(data.message || 'Unable to load staff directory');
        if (!Array.isArray(data)) throw Error('Invalid staff directory response');
        if (active) setStaff(data);
      } catch (error) {
        if (active) onToast(error instanceof Error ? error.message : 'Unable to load staff directory');
      }
    };

    loadStaff();
    return () => {
      active = false;
    };
  }, [token, onToast]);

  const latestUpload = (staffId: string, subjectFilter?: string) => items.reduce((latest, item) => {
    const uploaderId = typeof item.uploader === 'string' ? item.uploader : item.uploader?._id;
    if (item.status !== 'published' || String(uploaderId || '') !== staffId) return latest;
    if (subjectFilter && subjectFilter !== 'Department of Computer Applications' && String(item.subject || '').trim().toLowerCase() !== subjectFilter.toLowerCase()) {
      return latest;
    }
    const timestamp = Date.parse(item.publishedAt || item.createdAt || '');
    return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
  }, 0);

  const subjectGroups = useMemo(() => {
    const map = new Map<string, { subject: string; members: StaffMember[] }>();
    for (const member of staff) {
      const assigned = member.subjects && member.subjects.length > 0
        ? member.subjects
        : ['Department of Computer Applications'];
      for (const subj of assigned) {
        const key = subj.trim().toLowerCase();
        if (!map.has(key)) map.set(key, { subject: subj.trim(), members: [] });
        const group = map.get(key)!;
        if (!group.members.some(m => m._id === member._id)) group.members.push(member);
      }
    }
    return [...map.values()].sort((a, b) => a.subject.localeCompare(b.subject));
  }, [staff]);

  if (selectedStaff) {
    const uploads = items.filter(item => {
      const uploaderId = typeof item.uploader === 'string' ? item.uploader : item.uploader?._id;
      const matchesStaff = item.status === 'published' && String(uploaderId || '') === selectedStaff._id;
      if (!matchesStaff) return false;
      if (selectedSubject && selectedSubject !== 'Department of Computer Applications') {
        return String(item.subject || '').trim().toLowerCase() === selectedSubject.toLowerCase();
      }
      return true;
    });

    return <section className="staff-directory">
      <div className="staff-directory-heading">
        <div>
          <button type="button" className="staff-back" onClick={() => setSelectedStaff(null)}>
            <ArrowLeft size={15}/>Back to {selectedSubject || 'staff'}
          </button>
          <h2>{selectedStaff.name}'s Uploads</h2>
          <p>{selectedSubject ? `${selectedSubject} · Published documents shared by this staff member.` : 'Published documents shared by this staff member.'}</p>
        </div>
        <span>{uploads.length} Documents</span>
      </div>
      {uploads.length === 0
        ? <p className="staff-empty">No published documents from this staff member yet.</p>
        : <div className="staff-upload-list">
          {uploads.map(item => <article className="staff-upload-card" key={item._id}>
            <div>
              <span className="staff-upload-category">{(item.category || 'document').replaceAll('-', ' ')}</span>
              <h3>{item.title || item.fileName || 'Untitled document'}</h3>
              <p>{item.subject}{item.semester ? ` · Semester ${item.semester}` : ''}{item.unit ? ` · ${item.unit}` : ''}</p>
              {item.category === 'marks' && item.marksData?.length
                ? <small>Mark: {item.marksData[0].score} / {item.marksData[0].total}</small>
                : <small>{item.fileName || 'File attached'}</small>}
            </div>
            <div className="resource-actions">
              {item.filePath && <>
                <button type="button" className="outline" onClick={() => onView(item)}><Eye size={15}/>View</button>
                <button type="button" className="outline" onClick={() => onDownload(item)}><Download size={15}/>Download</button>
              </>}
            </div>
          </article>)}
        </div>}
    </section>;
  }

  if (selectedSubject) {
    const activeGroup = subjectGroups.find(g => g.subject === selectedSubject);
    const members = activeGroup?.members || [];

    return <section className="staff-directory">
      <div className="staff-directory-heading">
        <div>
          <button type="button" className="staff-back" onClick={() => setSelectedSubject(null)}>
            <ArrowLeft size={15}/>All subjects
          </button>
          <h2>{selectedSubject}</h2>
          <p>Department of Computer Applications · Subject Staff</p>
        </div>
        <span>{members.length} Staff</span>
      </div>
      {members.length === 0
        ? <p className="staff-empty">No staff assigned to this subject yet.</p>
        : <div className="staff-grid">
          {members.map(member => {
            const newest = latestUpload(member._id, selectedSubject);
            const hasNewUpload = lastLogin > 0 && newest > lastLogin;
            const photo = member.photo?.trim();
            const showPhoto = photo && !brokenPhotos[member._id];

            return <button
              type="button"
              className="staff-card"
              key={member._id}
              aria-label={`View documents uploaded by ${member.name}`}
              onClick={() => setSelectedStaff(member)}
            >
              <div className="staff-photo-wrap">
                {showPhoto
                  ? <img
                      className="staff-photo"
                      src={photoSource(photo)}
                      alt={member.name}
                      onError={() => setBrokenPhotos(current => ({ ...current, [member._id]: true }))}
                    />
                  : <div className="staff-photo-fallback" aria-hidden="true">{initials(member.name)}</div>}
                {hasNewUpload && <span className="staff-upload-dot" title="New resource uploaded" aria-label="New resource uploaded"/>}
              </div>
              <h3>{member.name}</h3>
              <p>Department of Computer Applications</p>
            </button>;
          })}
        </div>}
    </section>;
  }

  return <section className="staff-directory">
    <div className="staff-directory-heading">
      <div>
        <h2>MCA Department Subjects</h2>
        <p>Select a subject to view assigned staff and shared resources.</p>
      </div>
      <span>{subjectGroups.length} Subject{subjectGroups.length === 1 ? '' : 's'}</span>
    </div>
    {subjectGroups.length === 0
      ? <p className="staff-empty">No staff subjects are available yet.</p>
      : <div className="staff-grid">
        {subjectGroups.map(group => {
          const hasNewUpload = lastLogin > 0 && group.members.some(m => latestUpload(m._id, group.subject) > lastLogin);

          return <button
            type="button"
            className="staff-card"
            key={group.subject}
            aria-label={`Open ${group.subject} staff`}
            onClick={() => setSelectedSubject(group.subject)}
          >
            <div className="staff-photo-wrap">
              <div className="staff-photo-fallback" aria-hidden="true"><BookOpen size={34}/></div>
              {hasNewUpload && <span className="staff-upload-dot" title="New resource uploaded" aria-label="New resource uploaded"/>}
            </div>
            <h3>{group.subject}</h3>
            <p>{group.members.length} Staff · Subject Resources</p>
          </button>;
        })}
      </div>}
  </section>;
}
