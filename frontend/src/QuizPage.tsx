import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, Sparkles, Trash2 } from 'lucide-react';

import { API } from './api';

type QuizQuestion = {
  _id?: string;
  prompt: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
  difficulty?: string;
};

type Quiz = {
  _id: string;
  title: string;
  subject: string;
  semester?: string;
  unit?: string;
  status: 'draft' | 'published';
  timeLimitMinutes?: number;
  questions: QuizQuestion[];
  attemptCount?: number;
  averagePercentage?: number | null;
  myAttempt?: { score: number; total: number; percentage: number; answers: number[]; submittedAt: string } | null;
};

export default function QuizPage({
  token,
  userRole,
  materials,
  onToast
}: {
  token: string;
  userRole: string;
  materials: any[];
  onToast: (msg: string) => void;
}) {
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [generating, setGenerating] = useState(false);

  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [attemptResult, setAttemptResult] = useState<{ attempt: any; review: any[] } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canAuthor = ['staff', 'hod', 'admin'].includes(userRole);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/quizzes`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to load quizzes');
      setQuizzes(Array.isArray(data) ? data : []);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to load quizzes');
    } finally {
      setLoading(false);
    }
  }, [token, onToast]);

  useEffect(() => { void loadQuizzes(); }, [loadQuizzes]);

  const generateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMaterialId) return onToast('Select a resource first');
    setGenerating(true);
    try {
      const res = await fetch(`${API}/quizzes/generate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ materialId: selectedMaterialId, title: quizTitle || undefined, count: questionCount })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to generate quiz');
      setQuizTitle('');
      onToast('Draft quiz generated! Review and publish when ready.');
      setEditingQuiz(data);
      await loadQuizzes();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to generate quiz');
    } finally {
      setGenerating(false);
    }
  };

  const saveQuiz = async (quiz: Quiz, nextStatus?: 'draft' | 'published') => {
    try {
      const res = await fetch(`${API}/quizzes/${quiz._id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: quiz.title,
          subject: quiz.subject,
          unit: quiz.unit,
          status: nextStatus ?? quiz.status,
          questions: quiz.questions
        })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to save quiz');
      onToast(data.status === 'published' ? 'Quiz published to students' : 'Quiz draft saved');
      setEditingQuiz(null);
      await loadQuizzes();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to save quiz');
    }
  };

  const deleteQuiz = async (id: string) => {
    if (!window.confirm('Delete this quiz?')) return;
    try {
      const res = await fetch(`${API}/quizzes/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to delete quiz');
      onToast('Quiz deleted');
      await loadQuizzes();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to delete quiz');
    }
  };

  const startQuiz = (quiz: Quiz) => {
    setActiveQuiz(quiz);
    setAnswers(new Array(quiz.questions.length).fill(-1));
    setAttemptResult(null);
  };

  const submitAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz) return;
    if (answers.some(a => a < 0)) return onToast('Please answer all questions before submitting.');
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/quizzes/${activeQuiz._id}/attempt`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Unable to submit quiz');
      setAttemptResult(data);
      onToast(`Quiz scored: ${data.attempt.score}/${data.attempt.total} (${data.attempt.percentage}%)`);
      await loadQuizzes();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to submit quiz');
    } finally {
      setSubmitting(false);
    }
  };

  const eligibleMaterials = materials.filter(m => m.category !== 'marks');

  return (
    <section className="module-page">
      <div className="content-head">
        <div>
          <h2>Quizzes & Question Generation</h2>
          <p>{canAuthor ? 'Generate AI-assisted quiz drafts from study materials, moderate questions, and publish to students.' : 'Attempt published subject quizzes and review detailed solutions.'}</p>
        </div>
      </div>

      {canAuthor && (
        <form className="resource module-card" onSubmit={generateDraft}>
          <h3><Sparkles size={16} /> Generate Quiz Draft from Resource</h3>
          <div className="module-form-grid">
            <div>
              <label>Source Study Material</label>
              <select value={selectedMaterialId} onChange={e => setSelectedMaterialId(e.target.value)} required>
                <option value="">Select uploaded material</option>
                {eligibleMaterials.map(m => (
                  <option key={m._id} value={m._id}>{m.title} ({m.subject})</option>
                ))}
              </select>
            </div>
            <div>
              <label>Quiz Title (optional)</label>
              <input value={quizTitle} onChange={e => setQuizTitle(e.target.value)} placeholder="e.g. Unit 1 Practice Quiz" />
            </div>
            <div>
              <label>Questions</label>
              <select value={questionCount} onChange={e => setQuestionCount(Number(e.target.value))}>
                {[3, 5, 8, 10].map(n => <option key={n} value={n}>{n} MCQs</option>)}
              </select>
            </div>
          </div>
          <div className="module-actions-end">
            <button className="primary" disabled={generating || eligibleMaterials.length === 0}>
              <Plus size={15} />{generating ? 'Generating...' : 'Generate Draft Quiz'}
            </button>
          </div>
        </form>
      )}

      {loading && <p className="empty-state">Loading quizzes...</p>}
      {!loading && quizzes.length === 0 && <p className="empty-state">No quizzes are available yet.</p>}

      {!loading && quizzes.length > 0 && (
        <div className="resource-grid">
          {quizzes.map(q => (
            <article key={q._id} className="resource">
              <div className="file-type">
                <ClipboardCheck size={16} />
                <span>{q.subject}{q.unit ? ` · ${q.unit}` : ''}</span>
              </div>
              <h3>{q.title}</h3>
              <p>{q.questions.length} questions{q.semester ? ` · Semester ${q.semester}` : ''}</p>
              <div className="meta">
                <span>
                  {userRole === 'student'
                    ? (q.myAttempt ? `Last score: ${q.myAttempt.score}/${q.myAttempt.total} (${q.myAttempt.percentage}%)` : 'Not attempted yet')
                    : `${q.attemptCount || 0} attempt(s)${q.averagePercentage !== null && q.averagePercentage !== undefined ? ` · Avg ${q.averagePercentage}%` : ''}`}
                </span>
                <span className={`status ${q.status === 'published' ? 'published' : 'pending-scooter'}`}>
                  {q.status === 'published' ? 'Published' : 'Draft'}
                </span>
              </div>
              <div className="resource-foot">
                <span>{q.status === 'published' ? 'Ready for students' : 'Awaiting faculty moderation'}</span>
                <div className="resource-actions">
                  {userRole === 'student' && (
                    <button type="button" className="primary small" onClick={() => startQuiz(q)}>
                      {q.myAttempt ? 'Retake Quiz' : 'Take Quiz'}
                    </button>
                  )}
                  {canAuthor && (
                    <>
                      <button type="button" className="outline" onClick={() => setEditingQuiz(structuredClone(q))}>Moderate</button>
                      {q.status === 'draft' && (
                        <button type="button" className="primary small" onClick={() => void saveQuiz(q, 'published')}>Publish</button>
                      )}
                      <button type="button" className="reject" onClick={() => void deleteQuiz(q._id)}><Trash2 size={14} /></button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {editingQuiz && (
        <div className="modal-back">
          <div className="modal modal-wide">
            <button type="button" className="close" aria-label="Close quiz editor" onClick={() => setEditingQuiz(null)}>×</button>
            <h2>Moderate Quiz</h2>
            <p>Review, edit answers or explanations, and publish when verified.</p>
            <label>Quiz Title</label>
            <input value={editingQuiz.title} onChange={e => setEditingQuiz({ ...editingQuiz, title: e.target.value })} />

            <div className="quiz-edit-list">
              {editingQuiz.questions.map((q, qi) => (
                <div key={qi} className="quiz-question-box">
                  <label>Question {qi + 1}</label>
                  <textarea
                    rows={2}
                    value={q.prompt}
                    onChange={e => {
                      const next = [...editingQuiz.questions];
                      next[qi] = { ...q, prompt: e.target.value };
                      setEditingQuiz({ ...editingQuiz, questions: next });
                    }}
                  />
                  <div className="quiz-options-grid">
                    {q.options.map((opt, oi) => (
                      <div key={oi} className="quiz-opt-edit">
                        <input
                          type="radio"
                          name={`correct-${qi}`}
                          checked={q.correctIndex === oi}
                          onChange={() => {
                            const next = [...editingQuiz.questions];
                            next[qi] = { ...q, correctIndex: oi };
                            setEditingQuiz({ ...editingQuiz, questions: next });
                          }}
                        />
                        <input
                          value={opt}
                          onChange={e => {
                            const next = [...editingQuiz.questions];
                            const opts = [...q.options];
                            opts[oi] = e.target.value;
                            next[qi] = { ...q, options: opts };
                            setEditingQuiz({ ...editingQuiz, questions: next });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="module-actions-end" style={{ gap: 10, marginTop: 14 }}>
              <button type="button" className="outline" onClick={() => void saveQuiz(editingQuiz, 'draft')}>Save Draft</button>
              <button type="button" className="primary" onClick={() => void saveQuiz(editingQuiz, 'published')}>
                <CheckCircle2 size={15} />Publish Quiz
              </button>
            </div>
          </div>
        </div>
      )}

      {activeQuiz && (
        <div className="modal-back">
          <div className="modal modal-wide">
            <button type="button" className="close" aria-label="Close quiz" onClick={() => setActiveQuiz(null)}>×</button>
            <h2>{activeQuiz.title}</h2>
            <p>{activeQuiz.subject}{activeQuiz.unit ? ` · ${activeQuiz.unit}` : ''} · {activeQuiz.questions.length} Questions</p>

            {attemptResult ? (
              <div className="quiz-result-box">
                <div className="quiz-score-banner">
                  <strong>Score: {attemptResult.attempt.score} / {attemptResult.attempt.total} ({attemptResult.attempt.percentage}%)</strong>
                </div>
                {attemptResult.review.map((r, idx) => (
                  <div key={idx} className={`quiz-question-box ${r.isCorrect ? 'is-correct' : 'is-wrong'}`}>
                    <b>Q{idx + 1}. {r.prompt}</b>
                    <p>Your answer: {r.options[r.selectedIndex] ?? 'None'} · Correct answer: <b>{r.options[r.correctIndex]}</b></p>
                    {r.explanation && <small>{r.explanation}</small>}
                  </div>
                ))}
                <button type="button" className="primary full" onClick={() => setActiveQuiz(null)}>Done</button>
              </div>
            ) : (
              <form onSubmit={submitAttempt}>
                <div className="quiz-edit-list">
                  {activeQuiz.questions.map((q, qi) => (
                    <div key={qi} className="quiz-question-box">
                      <b>Q{qi + 1}. {q.prompt}</b>
                      <div className="quiz-take-options">
                        {q.options.map((opt, oi) => (
                          <label key={oi} className="quiz-radio-row">
                            <input
                              type="radio"
                              name={`take-${qi}`}
                              checked={answers[qi] === oi}
                              onChange={() => {
                                const next = [...answers];
                                next[qi] = oi;
                                setAnswers(next);
                              }}
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <button className="primary full" disabled={submitting}>{submitting ? 'Grading...' : 'Submit Quiz'}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
