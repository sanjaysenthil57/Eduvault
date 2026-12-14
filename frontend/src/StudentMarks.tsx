import { useEffect, useState } from 'react';

import { API } from './api';

type StudentMark = {
  title: string;
  subject: string;
  exam: string;
  score?: number;
  total?: number;
};

export default function StudentMarks({ token }: { token: string }) {
  const [marks, setMarks] = useState<StudentMark[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadMarks = async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`${API}/marks/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to load marks');
        if (active) setMarks(data);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load marks');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadMarks();
    return () => { active = false; };
  }, [token]);

  return <section className="student-marks">
    <div className="content-head">
      <div>
        <h2>My Marks</h2>
        <p>Your CAT exam results.</p>
      </div>
    </div>
    {loading && <p className="empty-state">Loading marks...</p>}
    {error && <p className="marks-form-error" role="alert">{error}</p>}
    {!loading && !error && marks.length === 0 && <p className="empty-state">No marks have been published for you yet.</p>}
    {!loading && !error && marks.length > 0 && <div className="resource-grid">
      {marks.map((mark, index) => <article className="resource" key={`${mark.subject}-${mark.exam}-${index}`}>
        <div className="file-type"><span>{mark.exam}</span></div>
        <h3>{mark.subject}</h3>
        <p>{mark.title}</p>
        <strong>
          {typeof mark.score === 'number' && typeof mark.total === 'number'
            ? `${mark.score} / ${mark.total}`
            : 'Score unavailable'}
        </strong>
      </article>)}
    </div>}
  </section>;
}
