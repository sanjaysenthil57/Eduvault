import { useEffect, useState, type FormEvent } from 'react';

const API = 'http://localhost:5000/api';

type Props = {
  token: string;
  onClose: () => void;
  onSuccess: () => void;
};

type StudentOption = {
  id: string;
  name: string;
  registerNumber: string;
};

export default function MarksUploadModal({ token, onClose, onSuccess }: Props) {
  const [subject, setSubject] = useState('');
  const [examType, setExamType] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [studentLoadError, setStudentLoadError] = useState('');
  const [score, setScore] = useState('');
  const [total, setTotal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadStudents = async () => {
      setLoadingStudents(true);
      setStudentLoadError('');
      try {
        const response = await fetch(`${API}/users/students`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to load students');
        if (!Array.isArray(data)) throw new Error('The student list response was invalid');
        if (active) setStudents(data);
      } catch (loadError) {
        if (active) setStudentLoadError(loadError instanceof Error ? loadError.message : 'Unable to load students');
      } finally {
        if (active) setLoadingStudents(false);
      }
    };

    void loadStudents();
    return () => { active = false; };
  }, [token]);

  const submitMarks = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const response = await fetch(`${API}/marks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          subject: subject.trim(),
          examType,
          registerNumber: registerNumber.trim().toUpperCase(),
          score: Number(score),
          total: Number(total)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save marks');
      onSuccess();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to save marks');
    } finally {
      setSubmitting(false);
    }
  };

  return <div className="modal-back">
    <section className="modal" role="dialog" aria-modal="true" aria-labelledby="marks-modal-title">
      <button type="button" className="close" aria-label="Close marks form" onClick={onClose}>×</button>
      <h2 id="marks-modal-title">Enter Student Marks</h2>
      <p>Saved marks will be visible to the selected student immediately.</p>
      <form onSubmit={submitMarks}>
        <label htmlFor="marks-subject">Subject</label>
        <input id="marks-subject" value={subject} onChange={event => setSubject(event.target.value)} required />
        <label htmlFor="marks-exam">CAT exam</label>
        <select id="marks-exam" value={examType} onChange={event => setExamType(event.target.value)} required>
          <option value="">Select CAT exam</option>
          <option value="CAT-1">CAT-1</option>
          <option value="CAT-2">CAT-2</option>
          <option value="CAT-3">CAT-3</option>
        </select>
        <label htmlFor="marks-register-number">Student register number</label>
        <select
          id="marks-register-number"
          value={registerNumber}
          onChange={event => setRegisterNumber(event.target.value)}
          disabled={loadingStudents || students.length === 0}
          required
        >
          <option value="">{loadingStudents ? 'Loading students...' : students.length ? 'Select a student' : 'No registered students found'}</option>
          {students.map(student => <option key={student.id} value={student.registerNumber}>
            {student.registerNumber} — {student.name}
          </option>)}
        </select>
        {studentLoadError && <p className="marks-form-error" role="alert">{studentLoadError}</p>}
        {!loadingStudents && !studentLoadError && students.length === 0 && <p>No student accounts with a saved register number are available.</p>}
        <div className="form-row">
          <div>
            <label htmlFor="marks-score">Mark scored</label>
            <input id="marks-score" type="number" min="0" step="0.01" value={score} onChange={event => setScore(event.target.value)} required />
          </div>
          <div>
            <label htmlFor="marks-total">Out of</label>
            <input id="marks-total" type="number" min="0.01" step="0.01" value={total} onChange={event => setTotal(event.target.value)} required />
          </div>
        </div>
        {error && <p className="marks-form-error" role="alert">{error}</p>}
        <button className="primary full" disabled={submitting || loadingStudents || students.length === 0}>{submitting ? 'Saving marks...' : 'Save and publish marks'}</button>
      </form>
    </section>
  </div>;
}
