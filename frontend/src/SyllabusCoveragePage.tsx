import React, { useCallback, useEffect, useState } from 'react';
import { BookCheck, CheckSquare, Plus, Square, Trash2 } from 'lucide-react';

import { API } from './api';

type TopicItem = {
  _id: string;
  subject: string;
  semester: string;
  unit: string;
  topic: string;
  completed: boolean;
  completedBy?: string;
};

type UnitCoverage = {
  unit: string;
  totalTopics: number;
  completedTopics: number;
  coveragePercent: number;
  publishedMaterials: number;
  totalMaterials: number;
  topics: TopicItem[];
};

type SubjectCoverage = {
  subject: string;
  semester: string;
  academicYear: string;
  totalTopics: number;
  completedTopics: number;
  coveragePercent: number;
  units: UnitCoverage[];
};

export default function SyllabusCoveragePage({
  token,
  userRole,
  onToast
}: {
  token: string;
  userRole: string;
  onToast: (msg: string) => void;
}) {
  const [subjects, setSubjects] = useState<SubjectCoverage[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('');
  const [semester, setSemester] = useState('1');
  const [unit, setUnit] = useState('Unit 1');
  const [topicText, setTopicText] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = ['staff', 'hod', 'admin'].includes(userRole);

  const loadCoverage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/syllabus/coverage`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to load syllabus coverage');
      const list: SubjectCoverage[] = Array.isArray(data.subjects) ? data.subjects : [];
      setSubjects(list);
      if (!subject && list.length > 0) setSubject(list[0].subject);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to load syllabus coverage');
    } finally {
      setLoading(false);
    }
  }, [token, onToast]);

  useEffect(() => { void loadCoverage(); }, [loadCoverage]);

  const addTopics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !topicText.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/syllabus/topics`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, semester, unit, topic: topicText })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to add syllabus topics');
      setTopicText('');
      onToast(`Added ${Array.isArray(data) ? data.length : 1} topic(s)`);
      await loadCoverage();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to add topics');
    } finally {
      setSaving(false);
    }
  };

  const toggleTopic = async (item: TopicItem) => {
    if (!canEdit) return;
    try {
      const res = await fetch(`${API}/syllabus/topics/${item._id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: !item.completed })
      });
      if (!res.ok) throw Error('Unable to update topic');
      await loadCoverage();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to update topic');
    }
  };

  const deleteTopic = async (id: string) => {
    try {
      const res = await fetch(`${API}/syllabus/topics/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw Error('Unable to delete topic');
      await loadCoverage();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to delete topic');
    }
  };

  return (
    <section className="module-page">
      <div className="content-head">
        <div>
          <h2>Syllabus Coverage Tracking</h2>
          <p>Monitor unit-by-unit syllabus topics alongside approved study materials.</p>
        </div>
      </div>

      {canEdit && (
        <form className="resource module-card" onSubmit={addTopics}>
          <h3><BookCheck size={16} /> Add Syllabus Topics</h3>
          <div className="module-form-grid">
            <div>
              <label>Subject</label>
              <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. Python Programming" required />
            </div>
            <div>
              <label>Semester</label>
              <select value={semester} onChange={e => setSemester(e.target.value)}>
                {['1', '2', '3', '4'].map(s => <option key={s} value={s}>Semester {s}</option>)}
              </select>
            </div>
            <div>
              <label>Unit</label>
              <select value={unit} onChange={e => setUnit(e.target.value)}>
                {['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5'].map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <label>Topics (comma or newline separated)</label>
          <textarea
            rows={2}
            value={topicText}
            onChange={e => setTopicText(e.target.value)}
            placeholder="e.g. Inheritance, Polymorphism, Exception Handling"
            required
          />
          <div className="module-actions-end">
            <button className="primary" disabled={saving}><Plus size={15} />{saving ? 'Adding...' : 'Add Topics'}</button>
          </div>
        </form>
      )}

      {loading && <p className="empty-state">Loading syllabus coverage...</p>}
      {!loading && subjects.length === 0 && <p className="empty-state">No syllabus topics or allocations recorded yet.</p>}

      {!loading && subjects.map(sub => (
        <article key={`${sub.subject}-${sub.semester}`} className="resource module-card">
          <div className="coverage-head">
            <div>
              <h3>{sub.subject}</h3>
              <small>Semester {sub.semester} · {sub.completedTopics} / {sub.totalTopics} topics completed</small>
            </div>
            <strong className="coverage-pct">{sub.coveragePercent}%</strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${sub.coveragePercent}%` }} />
          </div>

          <div className="unit-list">
            {sub.units.map(u => (
              <div key={u.unit} className="unit-box">
                <div className="unit-head">
                  <b>{u.unit}</b>
                  <span>{u.publishedMaterials} published resource(s) · {u.coveragePercent}% covered</span>
                </div>
                {u.topics.length === 0 ? (
                  <small className="unit-empty">No topic checklist added for {u.unit} yet.</small>
                ) : (
                  <div className="topic-list">
                    {u.topics.map(t => (
                      <div key={t._id} className="topic-row">
                        <button
                          type="button"
                          className={`topic-toggle ${t.completed ? 'done' : ''}`}
                          disabled={!canEdit}
                          onClick={() => void toggleTopic(t)}
                        >
                          {t.completed ? <CheckSquare size={16} /> : <Square size={16} />}
                          <span>{t.topic}</span>
                        </button>
                        {t.completedBy && <small>Marked by {t.completedBy}</small>}
                        {canEdit && (
                          <button type="button" className="icon-btn" aria-label="Delete topic" onClick={() => void deleteTopic(t._id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
