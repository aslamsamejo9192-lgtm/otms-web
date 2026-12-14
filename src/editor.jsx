import React, { useEffect, useRef, useState } from 'react';
import { api, LETTERS } from './ui.jsx';
import { questionsFromCsvFull } from '../lib/csv.js';

export function blankQuestion() {
  return { q: '', options: ['', '', '', ''], correct: [0], type: 'single', explanation: '', subject: '', chapter: '', difficulty: 'Moderate' };
}

export function QuestionEditor({ q, index, onChange, onDelete }) {
  const upd = patch => onChange({ ...q, ...patch });
  const correct = Array.isArray(q.correct) ? q.correct : [q.correct ?? 0];
  function toggleCorrect(oi) {
    if (q.type === 'multiple') {
      const next = correct.includes(oi) ? correct.filter(c => c !== oi) : [...correct, oi].sort();
      upd({ correct: next.length ? next : [oi] });
    } else upd({ correct: [oi] });
  }
  function setType(type) {
    if (type === 'truefalse') upd({ type, options: ['True', 'False'], correct: [correct[0] === 1 ? 1 : 0] });
    else if (type === 'multiple') upd({ type, options: q.options.length < 4 ? [...q.options, '', ''].slice(0, 4) : q.options });
    else upd({ type, correct: [correct[0] ?? 0], options: q.options.length < 4 ? [...q.options, '', ''].slice(0, 4) : q.options });
  }
  return (
    <div className="qbox">
      <div className="row" style={{ alignItems: 'center' }}>
        <b>Q{index + 1}</b>
        <div style={{ flex: '0 1 210px' }}>
          <select value={q.type || 'single'} onChange={e => setType(e.target.value)} aria-label="Question type">
            <option value="single">Single Correct (MCQ)</option>
            <option value="multiple">Multiple Correct</option>
            <option value="truefalse">True / False</option>
          </select>
        </div>
        <div style={{ flex: 1 }} />
        <button className="btn danger small" onClick={onDelete}>Delete</button>
      </div>
      <label>Question</label>
      <textarea rows="2" value={q.q} onChange={e => upd({ q: e.target.value })} />
      {q.options.map((o, oi) => (
        <div key={oi} className="row" style={{ alignItems: 'end' }}>
          <div style={{ flex: '1 1 200px' }}><label>Option {LETTERS[oi]}</label>
            <input value={o} disabled={q.type === 'truefalse'}
              onChange={e => upd({ options: q.options.map((v, k) => k === oi ? e.target.value : v) })} /></div>
          <div style={{ flex: '0 1 190px' }}>
            <button className={'btn small ' + (correct.includes(oi) ? 'green' : 'ghost')} onClick={() => toggleCorrect(oi)}>
              {correct.includes(oi) ? '✓ Correct Answer' : 'Mark Correct'}</button>
          </div>
        </div>
      ))}
      {q.type !== 'truefalse' && q.options.length < 5 && (
        <button className="btn ghost small" style={{ marginTop: 8 }}
          onClick={() => upd({ options: [...q.options, ''] })}>+ Add Option {LETTERS[q.options.length]}</button>
      )}
      <div className="row">
        <div><label>Subject</label><input value={q.subject || ''} onChange={e => upd({ subject: e.target.value })} /></div>
        <div><label>Chapter</label><input value={q.chapter || ''} onChange={e => upd({ chapter: e.target.value })} /></div>
        <div><label>Difficulty</label>
          <select value={q.difficulty || 'Moderate'} onChange={e => upd({ difficulty: e.target.value })}>
            <option>Simple</option><option>Moderate</option><option>Hard</option>
          </select></div>
      </div>
      <label>Explanation (optional)</label>
      <input value={q.explanation || ''} onChange={e => upd({ explanation: e.target.value })} />
    </div>
  );
}

export function TestEditor({ initial, user, settings, bank, onSaved, onMsg }) {
  const d = (settings && settings.defaults) || {};
  const [form, setForm] = useState({
    title: initial?.title || '', subject: initial?.subject || '', category: initial?.category || '',
    chapter: initial?.chapter || '', instructions: initial?.instructions || '',
    durationMin: initial?.durationMin || d.durationMin || 30,
    marksPerQ: initial?.marksPerQ ?? d.marksPerQ ?? 1,
    negative: initial?.negative ?? d.negative ?? 0,
    passingPct: initial?.passingPct ?? d.passingPct ?? 50,
    maxAttempts: initial?.maxAttempts || 1,
    showResult: initial ? !!initial.showResult : true,
    showAnswers: initial ? initial.showAnswers !== false : true,
    showExplanations: initial ? initial.showExplanations !== false : true,
    allowReview: initial ? initial.allowReview !== false : true,
    allowShare: initial ? !!initial.allowShare : false,
    randomizeQuestions: initial ? !!initial.randomizeQuestions : false,
    randomizeOptions: initial ? !!initial.randomizeOptions : false,
    tabSwitchWarn: initial ? !!initial.tabSwitchWarn : false,
    linkEnabled: initial ? initial.linkEnabled !== false : true,
    startAt: initial?.startAt ? initial.startAt.slice(0, 16) : '',
    endAt: initial?.endAt ? initial.endAt.slice(0, 16) : '',
    linkExpiresAt: initial?.linkExpiresAt ? initial.linkExpiresAt.slice(0, 16) : '',
    password: '', published: initial ? !!initial.published : false,
  });
  const [questions, setQuestions] = useState(() => {
    if (!initial) return [];
    try {
      return JSON.parse(initial.questionsJson || '[]').map(q => ({
        ...q, correct: [0], explanation: '', type: q.type || (q.multi ? 'multiple' : 'single'),
      }));
    } catch { return []; }
  });
  const [keysLoaded, setKeysLoaded] = useState(!initial);
  const [hadPassword, setHadPassword] = useState(!!initial?.hasPassword);
  const [busy, setBusy] = useState(false);
  const [csvMsg, setCsvMsg] = useState(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankPicked, setBankPicked] = useState({});
  const fileRef = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!initial) return;
    (async () => {
      try {
        const idToken = await user.getIdToken();
        const { keys, hasPassword } = await api('/api/get-keys', { idToken, token: initial.token, version: initial.version || 1 });
        setQuestions(qs => qs.map((q, i) => ({
          ...q,
          correct: Array.isArray(keys[i]?.correct) ? keys[i].correct : [keys[i]?.correct ?? 0],
          explanation: keys[i]?.explanation || '',
        })));
        setHadPassword(!!hasPassword);
      } catch (e) {
        onMsg({ type: 'err', text: 'Could not load the previous answer keys: ' + e.message + ' — please re-check every correct answer before saving.' });
      }
      setKeysLoaded(true);
    })();
  }, []);

  async function importCsv(file) {
    if (!file) return;
    const text = await file.text();
    const { questions: imported, errors } = questionsFromCsvFull(text);
    if (imported.length) setQuestions(qs => [...qs, ...imported]);
    setCsvMsg({
      type: imported.length ? 'ok' : 'err',
      text: imported.length + ' question(s) imported.' + (errors.length ? ' ' + errors.slice(0, 3).join(' | ') : ''),
    });
  }

  async function addFromBank() {
    const picked = bank.filter(b => bankPicked[b.qid]);
    if (!picked.length) { onMsg({ type: 'err', text: 'Select at least one question from the bank.' }); return; }
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const { keys } = await api('/api/qbank', {
        idToken, action: 'keys',
        items: picked.map(b => ({ id: b.qid, keyVersion: b.keyVersion })),
      });
      const added = picked.map(b => ({
        q: b.q, options: JSON.parse(b.optionsJson || '[]'), type: b.type || 'single',
        correct: (keys[b.qid] && keys[b.qid].correct) || [0],
        explanation: (keys[b.qid] && keys[b.qid].explanation) || '',
        subject: b.subject || '', chapter: b.chapter || '', difficulty: b.difficulty || 'Moderate',
      }));
      setQuestions(qs => [...qs, ...added]);
      setBankOpen(false); setBankPicked({});
      onMsg({ type: 'ok', text: added.length + ' question(s) added from the Question Bank.' });
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  async function saveToBank() {
    const clean = cleanQuestions();
    if (!clean.length) { onMsg({ type: 'err', text: 'Add at least one complete question first.' }); return; }
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const { saved } = await api('/api/qbank', { idToken, action: 'save', items: clean });
      onMsg({ type: 'ok', text: saved.length + ' question(s) saved to the Question Bank.' });
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  function cleanQuestions() {
    return questions
      .map(q => ({ ...q, q: q.q.trim(), options: q.options.map(o => o.trim()).filter(Boolean) }))
      .filter(q => q.q && q.options.length >= 2 && q.correct.length && q.correct.every(c => c < q.options.length));
  }

  async function save(publish) {
    if (!form.title.trim()) { onMsg({ type: 'err', text: 'Enter a test title.' }); return; }
    const clean = cleanQuestions();
    if (!clean.length) { onMsg({ type: 'err', text: 'Add at least one complete question (question + options + correct answer).' }); return; }
    setBusy(true); onMsg(null);
    try {
      const idToken = await user.getIdToken();
      const data = await api('/api/save-test', {
        idToken,
        test: {
          ...form, token: initial?.token || null,
          published: publish !== undefined ? publish : form.published,
          durationMin: Number(form.durationMin), marksPerQ: Number(form.marksPerQ),
          negative: Number(form.negative), passingPct: Number(form.passingPct),
          maxAttempts: Number(form.maxAttempts),
          startAt: form.startAt ? new Date(form.startAt).toISOString() : '',
          endAt: form.endAt ? new Date(form.endAt).toISOString() : '',
          linkExpiresAt: form.linkExpiresAt ? new Date(form.linkExpiresAt).toISOString() : '',
          password: form.password || '',
          keepPassword: !form.password && hadPassword,
        },
        questions: clean,
      });
      onSaved(data.token);
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  const subjects = (settings && settings.subjects) || [];
  const categories = (settings && settings.categories) || [];
  const check = (key, label) => (
    <div className="checkrow">
      <input type="checkbox" checked={!!form[key]} onChange={e => set(key, e.target.checked)} />
      <span>{label}</span>
    </div>
  );

  return (
    <div className="card">
      <h2>{initial ? 'Edit Test' : 'Create Test'}</h2>
      <label>Test Title *</label>
      <input value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Chemical Equilibrium — 20 MCQs" />
      <div className="row">
        <div><label>Subject</label>
          <input value={form.subject} onChange={e => set('subject', e.target.value)} list="otms-subjects" placeholder="Chemistry" />
          <datalist id="otms-subjects">{subjects.map(s => <option key={s} value={s} />)}</datalist></div>
        <div><label>Exam Category</label>
          <input value={form.category} onChange={e => set('category', e.target.value)} list="otms-categories" placeholder="MDCAT" />
          <datalist id="otms-categories">{categories.map(s => <option key={s} value={s} />)}</datalist></div>
        <div><label>Chapter</label><input value={form.chapter} onChange={e => set('chapter', e.target.value)} /></div>
      </div>
      <div className="row">
        <div><label>Duration (minutes)</label><input type="number" min="1" value={form.durationMin} onChange={e => set('durationMin', e.target.value)} /></div>
        <div><label>Marks per Question</label><input type="number" step="0.25" min="0" value={form.marksPerQ} onChange={e => set('marksPerQ', e.target.value)} /></div>
        <div><label>Negative Marking (per wrong)</label><input type="number" step="0.25" min="0" value={form.negative} onChange={e => set('negative', e.target.value)} /></div>
        <div><label>Passing %</label><input type="number" min="0" max="100" value={form.passingPct} onChange={e => set('passingPct', e.target.value)} /></div>
        <div><label>Max Attempts per Roll No.</label><input type="number" min="1" value={form.maxAttempts} onChange={e => set('maxAttempts', e.target.value)} /></div>
      </div>
      <div className="row">
        <div><label>Start Date &amp; Time (optional)</label><input type="datetime-local" value={form.startAt} onChange={e => set('startAt', e.target.value)} /></div>
        <div><label>End Date &amp; Time (optional)</label><input type="datetime-local" value={form.endAt} onChange={e => set('endAt', e.target.value)} /></div>
        <div><label>Link Expiry (optional)</label><input type="datetime-local" value={form.linkExpiresAt} onChange={e => set('linkExpiresAt', e.target.value)} /></div>
      </div>
      <label>Test Password (optional{hadPassword ? ' — leave blank to keep the current password' : ''})</label>
      <input type="text" value={form.password} onChange={e => set('password', e.target.value)}
        placeholder={hadPassword ? 'Password is set — type a new one to change it' : 'Students must enter this password to start'} />
      <label>Instructions (optional)</label>
      <textarea rows="2" value={form.instructions} onChange={e => set('instructions', e.target.value)} placeholder="Select one answer for each question…" />
      <div className="row">
        <div>
          {check('showResult', 'Show result to student immediately')}
          {check('showAnswers', 'Show correct answers in review')}
          {check('showExplanations', 'Show explanations in review')}
          {check('allowReview', 'Allow answer review after submit')}
        </div>
        <div>
          {check('allowShare', 'Allow student to share result')}
          {check('randomizeQuestions', 'Randomize question order per student')}
          {check('randomizeOptions', 'Randomize option order per student')}
          {check('tabSwitchWarn', 'Warn and count tab switches')}
          {check('linkEnabled', 'Test link enabled')}
        </div>
      </div>

      <h2 style={{ marginTop: 22 }}>Questions ({questions.length})</h2>
      {!keysLoaded && <div className="msg info">Loading previous correct answers…</div>}
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn ghost small" onClick={() => setQuestions(qs => [...qs, blankQuestion()])}>+ Add Question</button>
        <button className="btn ghost small" onClick={() => fileRef.current?.click()}>Import CSV</button>
        <button className="btn ghost small" onClick={() => setBankOpen(true)}>Pick from Question Bank</button>
        <button className="btn ghost small" onClick={saveToBank}>{busy ? 'Working…' : 'Save Questions to Bank'}</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
          onChange={e => { importCsv(e.target.files[0]); e.target.value = ''; }} />
      </div>
      <p className="muted">CSV format: subject,chapter,topic,question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,difficulty,source
        (multiple correct answers: write like A,C)</p>
      {csvMsg && <div className={'msg ' + csvMsg.type}>{csvMsg.text}</div>}

      {questions.map((q, i) => (
        <QuestionEditor key={i} q={q} index={i}
          onChange={nq => setQuestions(qs => qs.map((v, j) => j === i ? nq : v))}
          onDelete={() => setQuestions(qs => qs.filter((_, j) => j !== i))} />
      ))}

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn ghost" onClick={() => save(false)}>{busy ? 'Saving…' : 'Save as Draft'}</button>
        <button className="btn green" onClick={() => save(true)}>{busy ? 'Saving…' : 'Save + Publish'}</button>
      </div>
      <p className="muted">Publishing creates the student link you can share on WhatsApp.</p>

      {bankOpen && (
        <div className="modal-bg" onClick={() => setBankOpen(false)}>
          <div className="modal wide" onClick={e => e.stopPropagation()}>
            <h2>Pick from Question Bank</h2>
            {bank.length === 0 ? <p className="muted">The Question Bank is empty. Add questions in the Question Bank section first.</p> :
              bank.map(b => (
                <div key={b.qid} className="checkrow" style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={!!bankPicked[b.qid]}
                    onChange={e => setBankPicked(p => ({ ...p, [b.qid]: e.target.checked }))} />
                  <span>{b.q} <span className="muted">({[b.subject, b.chapter, b.difficulty].filter(Boolean).join(' • ')})</span></span>
                </div>
              ))}
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn green" onClick={addFromBank}>{busy ? 'Adding…' : 'Add Selected Questions'}</button>
              <button className="btn ghost" onClick={() => setBankOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
