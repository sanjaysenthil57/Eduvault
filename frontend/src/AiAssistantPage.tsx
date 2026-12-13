import React, { useEffect, useRef, useState } from 'react';
import { Bot, Eye, Send, ShieldCheck, Sparkles } from 'lucide-react';

import { API } from './api';

type Citation = {
  index: number;
  materialId: string;
  title: string;
  subject: string;
  unit?: string;
  semester?: string;
  fileName?: string;
  filePath?: string;
  mimeType?: string;
  excerpt: string;
};

type ChatEntry = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: Citation[];
  mode?: string;
};

export default function AiAssistantPage({
  token,
  userRole,
  onViewMaterial,
  onToast
}: {
  token: string;
  userRole: string;
  onViewMaterial: (item: any) => void;
  onToast: (msg: string) => void;
}) {
  const [subjects, setSubjects] = useState<string[]>([]);
  const [subject, setSubject] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: userRole === 'student'
        ? 'Ask any academic or computer science question. I combine general MCA/CS knowledge with citations from published EduVault materials.'
        : 'Ask any academic question across general CS/MCA knowledge and your accessible EduVault resources.'
    }
  ]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    fetch(`${API}/assistant/subjects`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.json() : []))
      .then(data => { if (Array.isArray(data)) setSubjects(data); })
      .catch(() => {});
  }, [token]);

  const ask = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || busy) return;
    if (!promptText) setQuestion('');

    const userMsg: ChatEntry = { id: `u-${Date.now()}`, role: 'user', text: q };
    setMessages(prev => [...prev, userMsg]);
    setBusy(true);

    try {
      const res = await fetch(`${API}/assistant/ask`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, subject })
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.message || 'Assistant request failed');
      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          citations: data.citations || [],
          mode: data.mode
        }
      ]);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to query AI Assistant');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="module-page">
      <div className="content-head">
        <div>
          <h2>AI Academic Assistant</h2>
          <p>Grounded retrieval over approved EduVault study materials with inline citations.</p>
        </div>
        <div className="actions">
          <select aria-label="Filter assistant by subject" className="module-select" value={subject} onChange={e => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div className="assistant-shell">
        <div className="assistant-safety">
          <ShieldCheck size={16} />
          <span>{userRole === 'student' ? 'Full academic knowledge + published EduVault citations enabled.' : 'Full academic knowledge + EduVault resource citations enabled.'}</span>
        </div>

        <div className="assistant-chips">
          {['Summarize key concepts', 'Explain definitions and examples', 'Important exam topics'].map(prompt => (
            <button key={prompt} type="button" className="outline" onClick={() => void ask(prompt)}>
              <Sparkles size={14} />{prompt}
            </button>
          ))}
          <div ref={endRef} />
        </div>

        <div className="assistant-messages">
          {messages.map(msg => (
            <article key={msg.id} className={`assistant-msg ${msg.role}`}>
              <div className="assistant-msg-head">
                {msg.role === 'assistant' ? <Bot size={16} /> : null}
                <strong>{msg.role === 'assistant' ? 'EduVault Assistant' : 'You'}</strong>
                {msg.mode && <span className="status">{msg.mode}</span>}
              </div>
              <p className="assistant-text">{msg.text}</p>
              {msg.citations && msg.citations.length > 0 && (
                <div className="citation-list">
                  {msg.citations.map(c => (
                    <div key={`${msg.id}-${c.materialId}`} className="citation-card">
                      <div>
                        <b>[{c.index}] {c.title}</b>
                        <small>{c.subject}{c.unit ? ` · ${c.unit}` : ''}</small>
                      </div>
                      {c.filePath && (
                        <button
                          type="button"
                          className="outline"
                          onClick={() => onViewMaterial({
                            _id: c.materialId,
                            title: c.title,
                            subject: c.subject,
                            fileName: c.fileName,
                            filePath: c.filePath,
                            mimeType: c.mimeType
                          })}
                        >
                          <Eye size={14} />Open source
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
          <div ref={endRef} />
        </div>

        <form className="assistant-input-row" onSubmit={e => { e.preventDefault(); void ask(); }}>
          <input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            placeholder="Ask a question from your approved course notes..."
            disabled={busy}
          />
          <button className="primary" disabled={busy || !question.trim()}>
            <Send size={15} />{busy ? 'Thinking...' : 'Ask'}
          </button>
        </form>
      </div>
    </section>
  );
}
