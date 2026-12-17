import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Download, Eye } from 'lucide-react';

import { API } from './api';

type StaffMember = {
  _id: string;
  name: string;
  photo?: string;
  subjects?: string[];
  assignments?: { subject: string; className?: string }[];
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
  mode?: 'student' | 'hod';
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

export default function StaffDirectory({ token, items, lastLogin, mode = 'student', onToast, onView, onDownload }: Props) {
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
    const formatSec = (cls: string) => (cls && cls !== '*' ? (/^([ABC])$/i.test(cls) ? `Section ${cls.toUpperCase()}` : cls) : '');
    const map = new Map<string, {
      key: string;
      subject: string;
      entries: { member: StaffMember; className: string; sectionText: string }[];
      members: StaffMember[];
      sections: string[];
    }>();
    for (const member of staff) {
      const allocs = (member.assignments || []).filter(a => a.subject && a.subject.trim());
      const allocSubjectSet = new Set(allocs.map(a => a.subject.trim().toLowerCase()));
      const publishedOnly = items
        .filter(item => {
          const uploaderId = typeof item.uploader === 'string' ? item.uploader : item.uploader?._id;
          const subj = String(item.subject || '').trim();
          return item.status === 'published' && String(uploaderId || '') === member._id && subj && !allocSubjectSet.has(subj.toLowerCase());
        })
        .map(item => ({ subject: String(item.subject).trim(), className: '' }));

      for (const entry of [...allocs, ...publishedOnly]) {
        const subj = entry.subject.trim();
        const cls = String(entry.className || '').trim();
        const key = subj.toLowerCase();
        if (!map.has(key)) map.set(key, { key, subject: subj, entries: [], members: [], sections: [] });
        const group = map.get(key)!;
        const sectionText = formatSec(cls);
        if (!group.members.some(m => m._id === member._id)) group.members.push(member);
        if (sectionText && !group.sections.includes(sectionText)) group.sections.push(sectionText);
        if (!group.entries.some(e => e.member._id === member._id && e.className.toLowerCase() === cls.toLowerCase())) {
          group.entries.push({ member, className: cls, sectionText });
        }
      }
    }
    for (const group of map.values()) {
      group.sections.sort();
      group.entries.sort((a, b) => a.sectionText.localeCompare(b.sectionText) || a.member.name.localeCompare(b.member.name));
    }
    return [...map.values()].sort((a, b) => a.subject.localeCompare(b.subject));
  }, [staff, items]);

  if (selectedStaff) {
    const activeGroup = subjectGroups.find(g => g.key === selectedSubject);
    const activeSubjectName = activeGroup?.subject || selectedSubject;
    const uploads = items.filter(item => {
      const uploaderId = typeof item.uploader === 'string' ? item.uploader : item.uploader?._id;
      const matchesStaff = item.status === 'published' && String(uploaderId || '') === selectedStaff._id;
      if (!matchesStaff) return false;
      if (activeSubjectName && activeSubjectName !== 'Department of Computer Applications') {
        return String(item.subject || '').trim().toLowerCase() === activeSubjectName.toLowerCase();
      }
      return true;
    });

    return <section className="staff-directory">
      <div className="staff-directory-heading">
        <div>
          <button type="button" className="staff-back" onClick={() => setSelectedStaff(null)}>
            <ArrowLeft size={17}/>Back to {activeSubjectName || 'staff'}
          </button>
          <h2>{selectedStaff.name}'s Uploads</h2>
          <p>{activeSubjectName ? `${activeSubjectName} · Published documents shared by this staff member.` : 'Published documents shared by this staff member.'}</p>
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
    const isDeptView = mode === 'hod' && selectedSubject === 'Department of Computer Applications';
    const activeGroup = subjectGroups.find(g => g.key === selectedSubject);
    const entries = isDeptView
      ? staff.map(member => ({ member, className: '', sectionText: '' }))
      : (activeGroup?.entries || []);

    return <section className="staff-directory">
      <div className="staff-directory-heading">
        <div>
          <button type="button" className="staff-back" onClick={() => setSelectedSubject(null)}>
            <ArrowLeft size={17}/>{isDeptView ? 'Back to overview' : 'All subjects'}
          </button>
          <h2>{isDeptView ? selectedSubject : (activeGroup?.subject || selectedSubject)}</h2>
          <p>{isDeptView ? 'Total Department Staff' : 'Department of Computer Applications · Subject Staff'}</p>
        </div>
        <span>{entries.length} Staff</span>
      </div>
      {entries.length === 0
        ? <p className="staff-empty">No staff assigned to this subject yet.</p>
        : <div className="staff-grid">
          {entries.map(({ member, className, sectionText }) => {
            const newest = latestUpload(member._id, activeGroup?.subject || selectedSubject);
            const hasNewUpload = lastLogin > 0 && newest > lastLogin;
            const photo = member.photo?.trim();
            const showPhoto = photo && !brokenPhotos[member._id];

            return <button
              type="button"
              className="staff-card"
              key={`${member._id}-${className}`}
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
              <p>{isDeptView ? 'Department of Computer Applications' : (activeGroup?.subject || selectedSubject)}</p>
              {sectionText && <span className="staff-section-badge">{sectionText}</span>}
            </button>;
          })}
        </div>}
    </section>;
  }

  if (mode === 'hod') {
    return <section className="staff-directory">
      <div className="staff-directory-heading">
        <div>
          <h2>Department Faculty</h2>
          <p>View total staff in the Department of Computer Applications.</p>
        </div>
        <span>{staff.length} Staff</span>
      </div>
      <div className="staff-grid">
        <button
          type="button"
          className="staff-card"
          aria-label="Open Department of Computer Applications staff"
          onClick={() => setSelectedSubject('Department of Computer Applications')}
        >
          <div className="staff-photo-wrap">
            <div className="staff-photo-fallback" aria-hidden="true"><BookOpen size={34}/></div>
          </div>
          <h3>Department of Computer Applications</h3>
          <p>{staff.length} Staff · Department Directory</p>
        </button>
      </div>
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
            key={group.key}
            aria-label={`Open ${group.subject} staff`}
            onClick={() => setSelectedSubject(group.key)}
          >
            <div className="staff-photo-wrap">
              <div className="staff-photo-fallback" aria-hidden="true"><BookOpen size={34}/></div>
              {hasNewUpload && <span className="staff-upload-dot" title="New resource uploaded" aria-label="New resource uploaded"/>}
            </div>
            <h3>{group.subject}</h3>
            <p>{group.members.length} Staff{group.sections.length ? ` · ${group.sections.join(', ')}` : ' · Subject Resources'}</p>
          </button>;
        })}
      </div>}
  </section>;
}
