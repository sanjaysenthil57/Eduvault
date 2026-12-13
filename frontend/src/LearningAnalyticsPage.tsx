import React, { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Download, Eye, GraduationCap, ShieldCheck } from 'lucide-react';

import { API } from './api';

export default function LearningAnalyticsPage({
  token,
  userRole,
  onToast
}: {
  token: string;
  userRole: string;
  onToast: (msg: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const isStaffOrAdmin = ['staff', 'hod', 'admin'].includes(userRole);

  useEffect(() => {
    setLoading(true);
    const endpoint = isStaffOrAdmin ? '/analytics/overview' : '/analytics/me';
    fetch(`${API}${endpoint}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async res => {
        const json = await res.json();
        if (!res.ok) throw Error(json.message || 'Unable to load analytics');
        setData(json);
      })
      .catch(err => onToast(err instanceof Error ? err.message : 'Unable to load analytics'))
      .finally(() => setLoading(false));
  }, [token, isStaffOrAdmin, onToast]);

  if (loading) return <p className="empty-state">Loading learning analytics...</p>;
  if (!data) return <p className="empty-state">No analytics data available yet.</p>;

  if (isStaffOrAdmin) {
    const maxEng = Math.max(1, ...(data.subjectEngagement || []).map((s: any) => s.interactions));
    return (
      <section className="module-page">
        <div className="content-head">
          <div>
            <h2>Student Learning Analytics</h2>
            <p>Consent-aware department engagement, quiz performance, and resource feedback metrics.</p>
          </div>
        </div>

        <section className="stats" style={{ marginBottom: 20 }}>
          <div className="stat"><span className="stat-icon blue"><Eye /></span><div><small>Material Views</small><h2>{data.totalViews}</h2></div><em>Tracked events</em></div>
          <div className="stat"><span className="stat-icon green"><Download /></span><div><small>Downloads</small><h2>{data.totalDownloads}</h2></div><em>Resource saves</em></div>
          <div className="stat"><span className="stat-icon orange"><GraduationCap /></span><div><small>Avg Quiz Score</small><h2>{data.averageQuizScore}%</h2></div><em>{data.totalQuizAttempts} attempt(s)</em></div>
          <div className="stat"><span className="stat-icon violet"><BarChart3 /></span><div><small>Avg Rating</small><h2>{data.feedbackSummary?.averageRating || 0} / 5</h2></div><em>{data.feedbackSummary?.totalReviews || 0} review(s)</em></div>
        </section>

        <div className="analytics-grid">
          <article className="resource module-card">
            <h3>Subject Engagement</h3>
            {(!data.subjectEngagement || data.subjectEngagement.length === 0)
              ? <p>No subject interactions recorded yet.</p>
              : data.subjectEngagement.map((row: any) => (
                <div key={row.subject} className="bar-row">
                  <div className="bar-label"><span>{row.subject}</span><b>{row.interactions} events</b></div>
                  <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.round((row.interactions / maxEng) * 100)}%` }} /></div>
                </div>
              ))}
          </article>

          <article className="resource module-card">
            <h3>Top Accessed Resources</h3>
            {(!data.topMaterials || data.topMaterials.length === 0)
              ? <p>No resource views or downloads yet.</p>
              : data.topMaterials.map((m: any) => (
                <div key={m.id} className="audit-row">
                  <BookOpen size={15} />
                  <b>{m.title}</b>
                  <span>{m.subject}</span>
                  <small>{m.views} views · {m.downloads} downloads</small>
                </div>
              ))}
          </article>
        </div>
      </section>
    );
  }

  return (
    <section className="module-page">
      <div className="content-head">
        <div>
          <h2>My Learning Analytics</h2>
          <p>Your study progress, quiz scores, and resource engagement summary.</p>
        </div>
      </div>

      <div className="assistant-safety" style={{ margin: '0 clamp(14px, 2.4vw, 34px) 16px' }}>
        <ShieldCheck size={16} />
        <span>
          Learning analytics tracking is <b>{data.consent ? 'Enabled' : 'Paused'}</b>. You can change your consent preference anytime in Settings.
        </span>
      </div>

      <section className="stats" style={{ marginBottom: 20 }}>
        <div className="stat"><span className="stat-icon blue"><Eye /></span><div><small>Resources Viewed</small><h2>{data.views}</h2></div><em>Study sessions</em></div>
        <div className="stat"><span className="stat-icon green"><Download /></span><div><small>Downloads</small><h2>{data.downloads}</h2></div><em>Saved files</em></div>
        <div className="stat"><span className="stat-icon orange"><GraduationCap /></span><div><small>Avg Quiz Score</small><h2>{data.averageQuizScore}%</h2></div><em>{data.quizzesTaken} quiz(zes)</em></div>
        <div className="stat"><span className="stat-icon violet"><BookOpen /></span><div><small>Bookmarks & AI</small><h2>{data.bookmarksCount} / {data.assistantQueries}</h2></div><em>Saved / Queries</em></div>
      </section>

      <div className="analytics-grid">
        <article className="resource module-card">
          <h3>Subject Activity</h3>
          {(!data.subjectActivity || data.subjectActivity.length === 0)
            ? <p>Start viewing materials or taking quizzes to see subject analytics.</p>
            : data.subjectActivity.map((s: any) => (
              <div key={s.subject} className="audit-row">
                <b>{s.subject}</b>
                <span>{s.views} views · {s.downloads} downloads · {s.quizzes} quizzes · {s.assistantQueries} AI queries</span>
              </div>
            ))}
        </article>

        <article className="resource module-card">
          <h3>Recent Quiz Attempts</h3>
          {(!data.recentAttempts || data.recentAttempts.length === 0)
            ? <p>No quiz attempts yet.</p>
            : data.recentAttempts.map((a: any) => (
              <div key={a._id} className="audit-row">
                <b>{a.quizId?.title || 'Quiz'}</b>
                <span>{a.quizId?.subject || ''}</span>
                <small>{a.score}/{a.total} ({a.percentage}%)</small>
              </div>
            ))}
        </article>
      </div>
    </section>
  );
}
