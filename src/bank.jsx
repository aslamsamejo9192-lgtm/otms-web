import React, { useRef, useState } from 'react';
import { api, LETTERS } from './ui.jsx';
import { QuestionEditor, blankQuestion } from './editor.jsx';
import { questionsFromCsvFull } from '../lib/csv.js';

export function QuestionBank({ bank, user, reload, onMsg }) {
  const [editing, setEditing] = useState(null); // question object or 'new'
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('all');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const subjects = [...new Set(bank.map(b => b.subject).filter(Boolean))].sort();
  const rows = bank.filter(b =>
    (subject === 'all' || b.subject === subject) &&
    (!search.trim() || (b.q + ' ' + b.subject + ' ' + b.chapter).toLowerCase().includes(search.trim().toLowerCase())));

  async function saveQuestions(items, okText) {
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const { saved } = await api('/api/qbank', { idToken, action: 'save', items });
      onMsg({ type: 'ok', text: okText.replace('{n}', saved.length) });
      setEditing(null);
      await reload();
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  async function editQuestion(b) {
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const { keys } = await api('/api/qbank', { idToken, action: 'keys', items: [{ id: b.qid, keyVersion: b.keyVersion }] });
      const k = keys[b.qid] || {};
      setEditing({
        id: b.qid, ownerEmail: b.ownerEmail, createdAt: b.createdAt,
        q: b.q, options: JSON.parse(b.optionsJson || '[]'), type: b.type || 'single',
        correct: k.correct || [0], explanation: k.explanation || '',
        subject: b.subject || '', chapter: b.chapter || '', difficulty: b.difficulty || 'Moderate',
      });
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  async function removeQuestion(b) {
    if (!window.confirm('Delete this bank question? Tests already created from it will not change.')) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      await api('/api/qbank', { idToken, action: 'delete', id: b.qid, home: b.home });
      onMsg({ type: 'ok', text: 'Question deleted from the bank.' });
      await reload();
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  async function importCsv(file) {
    if (!file) return;
    const { questions, errors } = questionsFromCsvFull(await file.text());
    if (!questions.length) { onMsg({ type: 'err', text: 'No valid questions in this CSV. ' + errors.slice(0, 2).join(' | ') }); return; }
    await saveQuestions(questions, '{n} question(s) imported into the Question Bank.' +
      (errors.length ? ' Skipped rows: ' + errors.length + '.' : ''));
  }

  return (
    <div className="card">
      <h2>Question Bank ({bank.length})</h2>
      <p className="muted">Reusable questions. Correct answers are stored separately and are never sent to students.</p>
      <div className="row">
        <div><label>Search</label><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search questions…" /></div>
        <div><label>Subject</label>
          <select value={subject} onChange={e => setSubject(e.target.value)}>
            <option value="all">All Subjects</option>
            {subjects.map(s => <option key={s} value={s}>{s}</option>)}
          </select></div>
        <div style={{ flex: '0 1 auto', alignSelf: 'end', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn green small" onClick={() => setEditing({ ...blankQuestion(), id: null })}>+ Add Question</button>
          <button className="btn ghost small" onClick={() => fileRef.current?.click()}>Import CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
            onChange={e => { importCsv(e.target.files[0]); e.target.value = ''; }} />
        </div>
      </div>

      {editing && (
        <div style={{ marginTop: 14 }}>
          <QuestionEditor q={editing} index={0}
            onChange={setEditing} onDelete={() => setEditing(null)} />
          <div className="row">
            <button className="btn green" onClick={() => {
              const clean = { ...editing, q: editing.q.trim(), options: editing.options.map(o => o.trim()).filter(Boolean) };
              if (!clean.q || clean.options.length < 2 || !clean.correct.length || clean.correct.some(c => c >= clean.options.length)) {
                onMsg({ type: 'err', text: 'Complete the question, options and correct answer first.' }); return;
              }
              saveQuestions([clean], 'Question saved to the bank.');
            }}>{busy ? 'Saving…' : 'Save Question'}</button>
            <button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}

      {rows.length === 0 && !editing && (
        <p className="muted" style={{ marginTop: 14 }}>No bank questions yet. Add one manually or import a CSV file.</p>
      )}
      {rows.map((b, i) => (
        <div key={b.qid} style={{ borderBottom: '1px solid var(--line2)', padding: '12px 0' }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <div style={{ flex: '2 1 240px' }}>
              <b>Q{i + 1}.</b> {b.q}
              <div className="muted">
                {[b.subject, b.chapter, b.difficulty, b.type === 'multiple' ? 'Multiple correct' : b.type === 'truefalse' ? 'True/False' : 'MCQ']
                  .filter(Boolean).join(' • ')}
              </div>
              <div className="muted">{JSON.parse(b.optionsJson || '[]').map((o, oi) => LETTERS[oi] + ') ' + o).join('   ')}</div>
            </div>
            <div style={{ flex: '0 1 auto', display: 'flex', gap: 8 }}>
              <button className="btn ghost small" onClick={() => editQuestion(b)}>{busy ? 'Opening…' : 'Edit'}</button>
              <button className="btn danger small" onClick={() => removeQuestion(b)}>Delete</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
