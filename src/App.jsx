import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  db, auth, collection, getDocs, doc, getDoc, updateDoc, deleteDoc,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail, ADMIN_EMAILS,
} from './firebase.js';
import { questionsFromCsv, toCsv } from '../lib/csv.js';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const testLink = token => window.location.origin + '/test/' + token;

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Server error (' + r.status + ')');
  return data;
}

export default function App() {
  const m = window.location.pathname.match(/^\/test\/([A-Za-z0-9_-]+)/);
  if (m) return <StudentTest token={m[1]} />;
  return <Admin />;
}

/* ================= ADMIN ================= */
function Admin() {
  const [user, setUser] = useState(undefined);
  const [tab, setTab] = useState('dashboard');
  const [tests, setTests] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(null); // test object or 'new'

  useEffect(() => onAuthStateChanged(auth, u => setUser(u || null)), []);

  async function loadAll() {
    try {
      const [ts, as] = await Promise.all([getDocs(collection(db, 'portalTests')), getDocs(collection(db, 'attempts'))]);
      const tlist = [];
      ts.forEach(d => { const v = d.data(); if (v.otms) tlist.push({ ...v, id: d.id }); });
      tlist.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const alist = [];
      as.forEach(d => { const v = d.data(); if (v.otms) alist.push({ ...v, id: d.id }); });
      alist.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
      setTests(tlist); setAttempts(alist);
    } catch (e) {
      setMsg({ type: 'err', text: 'Data load nahi hua: ' + (e.code || e.message) });
    }
  }
  useEffect(() => { if (user) loadAll(); }, [user]);

  if (user === undefined) return <Shell><div className="card">OTMS khul raha hai…</div></Shell>;
  if (!user) return <Shell><Login onMsg={setMsg} msg={msg} /></Shell>;
  if (!ADMIN_EMAILS.includes((user.email || '').toLowerCase())) {
    return <Shell><div className="card"><h2>Admin access nahi hai</h2>
      <p>Ye account ({user.email}) OTMS admin nahi hai. Admin email se sign in karen: aslamsamejo45@gmail.com</p>
      <button className="btn" onClick={() => signOut(auth)}>Sign out</button></div></Shell>;
  }

  const avg = attempts.length ? (attempts.reduce((s, a) => s + (a.percentage || 0), 0) / attempts.length).toFixed(1) : '0';

  return (
    <Shell user={user}>
      {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
      <div className="tabs">
        {[['dashboard', 'Dashboard'], ['tests', 'All Tests'], ['create', editing && editing !== 'new' ? 'Edit Test' : 'Create Test'], ['results', 'Results']].map(([k, label]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); if (k === 'create' && !editing) setEditing('new'); }}>{label}</button>
        ))}
        <button onClick={loadAll}>↻ Refresh</button>
      </div>

      {tab === 'dashboard' && (
        <>
          <div className="grid">
            <div className="stat"><b>{tests.length}</b><span>Total Tests</span></div>
            <div className="stat"><b>{tests.filter(t => t.published).length}</b><span>Published Tests</span></div>
            <div className="stat"><b>{attempts.length}</b><span>Total Attempts</span></div>
            <div className="stat"><b>{avg}%</b><span>Average Score</span></div>
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <h2>Recent Attempts</h2>
            {attempts.length === 0 ? <p className="muted">Abhi koi attempt nahi. Test bana kar publish karen, link students ko bhejen.</p> :
              <AttemptsTable rows={attempts.slice(0, 10)} />}
          </div>
        </>
      )}

      {tab === 'tests' && (
        <div className="card">
          <h2>All Tests</h2>
          {tests.length === 0 && <p className="muted">Abhi koi test nahi hai. “Create Test” se pehla test banayen.</p>}
          {tests.map(t => (
            <TestRow key={t.token} t={t} attempts={attempts.filter(a => a.token === t.token).length}
              onEdit={() => { setEditing(t); setTab('create'); }}
              onChanged={loadAll} onMsg={setMsg} />
          ))}
        </div>
      )}

      {tab === 'create' && (
        <TestEditor key={editing === 'new' ? 'new' : editing?.token} initial={editing === 'new' ? null : editing}
          user={user}
          onSaved={async (token) => { setMsg({ type: 'ok', text: 'Test save ho gaya. Link: ' + testLink(token) }); setEditing(null); await loadAll(); setTab('tests'); }}
          onMsg={setMsg} />
      )}

      {tab === 'results' && <Results tests={tests} attempts={attempts} />}
    </Shell>
  );
}

function Shell({ children, user }) {
  return (
    <>
      <div className="topbar">
        <div className="logo">OT</div>
        <div><h1>OTMS — Online Test Management System</h1><p>Test banao • Link bhejo • Student bina account test de • Result auto</p></div>
        <div className="spacer" />
        {user && <><span style={{ fontSize: 13 }}>{user.email}</span>
          <button className="btn gold small" onClick={() => signOut(auth)}>Logout</button></>}
      </div>
      <div className="wrap">{children}</div>
    </>
  );
}

function Login({ msg, onMsg }) {
  const [email, setEmail] = useState('aslamsamejo45@gmail.com');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || !pass) { onMsg({ type: 'err', text: 'Email aur password likhen.' }); return; }
    setBusy(true); onMsg(null);
    try { await signInWithEmailAndPassword(auth, email.trim(), pass); }
    catch (err) { onMsg({ type: 'err', text: 'Sign in nahi hua: ' + friendlyAuth(err) }); }
    setBusy(false);
  }
  async function forgot() {
    if (!email.trim()) { onMsg({ type: 'err', text: 'Pehle apna admin email likhen, phir reset dabayen.' }); return; }
    setBusy(true); onMsg(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      onMsg({ type: 'ok', text: 'Password reset email ' + email.trim() + ' par bhej di hai. Inbox (aur Spam) check karen, link khol kar naya password bana len, phir yahan sign in karen.' });
    } catch (err) { onMsg({ type: 'err', text: 'Reset email nahi gayi: ' + friendlyAuth(err) }); }
    setBusy(false);
  }
  return (
    <div className="card" style={{ maxWidth: 460, margin: '24px auto' }}>
      <h2>Admin Sign In</h2>
      <p className="muted">Wohi email/password jo Online Test Portal ke admin panel ka hai. Students ko account ki zaroorat nahi — wo sirf test link kholenge.</p>
      {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
      <form onSubmit={submit}>
        <label>Admin Email</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
        <label>Password</label>
        <input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="current-password" />
        <div style={{ marginTop: 16 }}><button className="btn" style={{ width: '100%' }}>{busy ? 'Sign in ho raha hai…' : 'Sign In'}</button></div>
      </form>
      <div style={{ marginTop: 12, textAlign: 'center' }}>
        <button type="button" className="btn ghost small" disabled={busy} onClick={forgot}>Password bhool gaya — reset email bhejo</button>
      </div>
    </div>
  );
}
function friendlyAuth(err) {
  const c = err && err.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password')) return 'password ghalat hai.';
  if (c.includes('user-not-found')) return 'ye email registered nahi hai.';
  if (c.includes('too-many-requests')) return 'bohat zyada koshishen, kuch dair baad try karen.';
  return c || err.message;
}

function TestRow({ t, attempts, onEdit, onChanged, onMsg }) {
  const link = testLink(t.token);
  async function togglePublish() {
    try {
      await updateDoc(doc(db, 'portalTests', 'otms-' + t.token), { published: !t.published, updatedAt: new Date().toISOString() });
      onMsg({ type: 'ok', text: t.published ? 'Test unpublish ho gaya — link ab kaam nahi karega.' : 'Test publish ho gaya — link students ko bhej sakte hain.' });
      onChanged();
    } catch (e) { onMsg({ type: 'err', text: 'Change nahi hua: ' + (e.code || e.message) }); }
  }
  async function remove() {
    if (!window.confirm('Test "' + t.title + '" delete karna hai? Link band ho jayega. Results reh jayenge.')) return;
    try { await deleteDoc(doc(db, 'portalTests', 'otms-' + t.token)); onMsg({ type: 'ok', text: 'Test delete ho gaya.' }); onChanged(); }
    catch (e) { onMsg({ type: 'err', text: 'Delete nahi hua: ' + (e.code || e.message) }); }
  }
  function copy() {
    navigator.clipboard?.writeText(link).then(
      () => onMsg({ type: 'ok', text: 'Link copy ho gaya: ' + link }),
      () => onMsg({ type: 'info', text: 'Link: ' + link }));
  }
  return (
    <div style={{ borderBottom: '1px solid #e3ecf8', padding: '12px 0' }}>
      <div className="row" style={{ alignItems: 'center' }}>
        <div style={{ flex: '2 1 220px' }}>
          <b style={{ fontSize: 16 }}>{t.title}</b>{' '}
          <span className={'badge ' + (t.published ? 'pub' : 'draft')}>{t.published ? 'Published' : 'Draft'}</span>
          <div className="muted">{t.subject || '—'} • {t.questionCount} questions • {t.durationMin} min • Attempts: {attempts}</div>
        </div>
        <div style={{ flex: '0 1 auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost small" onClick={onEdit}>Edit</button>
          <button className={'btn small ' + (t.published ? 'gold' : 'green')} onClick={togglePublish}>{t.published ? 'Unpublish' : 'Publish'}</button>
          <button className="btn danger small" onClick={remove}>Delete</button>
        </div>
      </div>
      <div className="linkbox">
        <input readOnly value={link} onFocus={e => e.target.select()} />
        <button className="btn small" onClick={copy}>Copy Link</button>
        <a className="btn green small" target="_blank" rel="noreferrer"
           href={'https://wa.me/?text=' + encodeURIComponent(t.title + ' — Online Test\n' + link)}>WhatsApp Share</a>
      </div>
    </div>
  );
}

function TestEditor({ initial, user, onSaved, onMsg }) {
  const [form, setForm] = useState({
    title: initial?.title || '', subject: initial?.subject || '', instructions: initial?.instructions || '',
    durationMin: initial?.durationMin || 30, marksPerQ: initial?.marksPerQ ?? 1, negative: initial?.negative ?? 0,
    passingPct: initial?.passingPct ?? 50, maxAttempts: initial?.maxAttempts || 1,
    showResult: initial ? !!initial.showResult : true, published: initial ? !!initial.published : false,
  });
  const [questions, setQuestions] = useState(() => {
    if (!initial) return [];
    try { return JSON.parse(initial.questionsJson || '[]').map(q => ({ ...q, correct: 0, explanation: '' })); } catch { return []; }
  });
  const [keysLoaded, setKeysLoaded] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const [csvMsg, setCsvMsg] = useState(null);
  const fileRef = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!initial) return;
    (async () => {
      try {
        const idToken = await user.getIdToken();
        const { keys } = await api('/api/get-keys', { idToken, token: initial.token, version: initial.version || 1 });
        setQuestions(qs => qs.map((q, i) => ({ ...q, correct: keys[i]?.correct ?? 0, explanation: keys[i]?.explanation || '' })));
        setKeysLoaded(true);
      } catch (e) { onMsg({ type: 'err', text: 'Purani answer keys load nahi huin: ' + e.message + ' — save karne se pehle har question ka correct answer dobara check karen.' }); setKeysLoaded(true); }
    })();
  }, []);

  function addQuestion() { setQuestions(qs => [...qs, { q: '', options: ['', '', '', ''], correct: 0, explanation: '' }]); }
  function updQ(i, patch) { setQuestions(qs => qs.map((q, j) => j === i ? { ...q, ...patch } : q)); }
  function updOpt(i, oi, v) { setQuestions(qs => qs.map((q, j) => j === i ? { ...q, options: q.options.map((o, k) => k === oi ? v : o) } : q)); }

  async function importCsv(file) {
    if (!file) return;
    const text = await file.text();
    const { questions: imported, errors } = questionsFromCsv(text);
    if (imported.length) setQuestions(qs => [...qs, ...imported]);
    setCsvMsg({ type: imported.length ? 'ok' : 'err', text: imported.length + ' questions import ho gaye.' + (errors.length ? ' ' + errors.slice(0, 3).join(' | ') : '') });
  }

  async function save(publish) {
    if (!form.title.trim()) { onMsg({ type: 'err', text: 'Test title likhen.' }); return; }
    const clean = questions.map(q => ({ ...q, q: q.q.trim(), options: q.options.map(o => o.trim()).filter(Boolean) }))
      .filter(q => q.q && q.options.length >= 2);
    if (!clean.length) { onMsg({ type: 'err', text: 'Kam az kam ek mukammal question add karen (question + options + correct answer).' }); return; }
    if (clean.some(q => q.correct >= q.options.length)) { onMsg({ type: 'err', text: 'Ek question ka correct answer options se bahar hai — check karen.' }); return; }
    setBusy(true); onMsg(null);
    try {
      const idToken = await user.getIdToken();
      const data = await api('/api/save-test', {
        idToken,
        test: { ...form, token: initial?.token || null, published: publish !== undefined ? publish : form.published,
                durationMin: Number(form.durationMin), marksPerQ: Number(form.marksPerQ), negative: Number(form.negative),
                passingPct: Number(form.passingPct), maxAttempts: Number(form.maxAttempts) },
        questions: clean,
      });
      onSaved(data.token);
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>{initial ? 'Edit Test' : 'Create Test'}</h2>
      <label>Test Title *</label>
      <input value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Chemical Equilibrium — 20 MCQs" />
      <div className="row">
        <div><label>Subject</label><input value={form.subject} onChange={e => set('subject', e.target.value)} placeholder="Chemistry" /></div>
        <div><label>Duration (minutes)</label><input type="number" min="1" value={form.durationMin} onChange={e => set('durationMin', e.target.value)} /></div>
        <div><label>Marks per Question</label><input type="number" step="0.25" min="0" value={form.marksPerQ} onChange={e => set('marksPerQ', e.target.value)} /></div>
        <div><label>Negative Marking (per wrong)</label><input type="number" step="0.25" min="0" value={form.negative} onChange={e => set('negative', e.target.value)} /></div>
        <div><label>Passing %</label><input type="number" min="0" max="100" value={form.passingPct} onChange={e => set('passingPct', e.target.value)} /></div>
        <div><label>Max Attempts per Roll No.</label><input type="number" min="1" value={form.maxAttempts} onChange={e => set('maxAttempts', e.target.value)} /></div>
      </div>
      <label>Instructions (optional)</label>
      <textarea rows="2" value={form.instructions} onChange={e => set('instructions', e.target.value)} placeholder="Har sawal ka ek jawab select karen…" />
      <div className="checkrow"><input type="checkbox" checked={form.showResult} onChange={e => set('showResult', e.target.checked)} />
        <span>Result student ko foran dikhao (score + correct answers)</span></div>

      <h2 style={{ marginTop: 22 }}>Questions ({questions.length})</h2>
      {!keysLoaded && <div className="msg info">Purane correct answers load ho rahe hain…</div>}
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn ghost small" onClick={addQuestion}>+ Question Add Karo</button>
        <button className="btn ghost small" onClick={() => fileRef.current?.click()}>CSV Import Karo</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
               onChange={e => { importCsv(e.target.files[0]); e.target.value = ''; }} />
      </div>
      <p className="muted">CSV format: subject,chapter,topic,question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,difficulty,source</p>
      {csvMsg && <div className={'msg ' + csvMsg.type}>{csvMsg.text}</div>}

      {questions.map((q, i) => (
        <div key={i} style={{ border: '1px solid #d7e4f5', borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <b>Q{i + 1}</b><div className="spacer" style={{ flex: 1 }} />
            <button className="btn danger small" onClick={() => setQuestions(qs => qs.filter((_, j) => j !== i))}>Delete</button>
          </div>
          <label>Question</label>
          <textarea rows="2" value={q.q} onChange={e => updQ(i, { q: e.target.value })} />
          {q.options.map((o, oi) => (
            <div key={oi} className="row" style={{ alignItems: 'end' }}>
              <div style={{ flex: '1 1 200px' }}><label>Option {LETTERS[oi]}</label>
                <input value={o} onChange={e => updOpt(i, oi, e.target.value)} /></div>
              <div style={{ flex: '0 1 170px' }}>
                <button className={'btn small ' + (q.correct === oi ? 'green' : 'ghost')} onClick={() => updQ(i, { correct: oi })}>
                  {q.correct === oi ? '✓ Correct Answer' : 'Correct mark karo'}</button>
              </div>
            </div>
          ))}
          <label>Explanation (optional)</label>
          <input value={q.explanation || ''} onChange={e => updQ(i, { explanation: e.target.value })} />
        </div>
      ))}

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn ghost" onClick={() => save(false)}>{busy ? 'Save ho raha hai…' : 'Draft Save Karo'}</button>
        <button className="btn green" onClick={() => save(true)}>{busy ? 'Save ho raha hai…' : 'Save + Publish Karo'}</button>
      </div>
      <p className="muted">Publish karne par student link ban jayega jo WhatsApp par bhej sakte hain.</p>
    </div>
  );
}

function AttemptsTable({ rows }) {
  return (
    <div className="tablewrap"><table>
      <thead><tr><th>Student</th><th>Roll</th><th>Test</th><th>Score</th><th>%</th><th>Result</th><th>Time</th></tr></thead>
      <tbody>{rows.map(a => (
        <tr key={a.id}>
          <td><b>{a.studentName}</b>{a.institution ? <div className="muted">{a.institution}</div> : null}</td>
          <td>{a.roll}</td><td>{a.testTitle}</td>
          <td>{a.obtained}/{a.totalMarks}</td><td>{a.percentage}%</td>
          <td><span className={'badge ' + (a.pass ? 'pass' : 'fail')}>{a.pass ? 'PASS' : 'FAIL'}</span></td>
          <td className="muted">{a.submittedAt ? new Date(a.submittedAt).toLocaleString() : ''}</td>
        </tr>))}
      </tbody></table></div>
  );
}

function Results({ tests, attempts }) {
  const [token, setToken] = useState('all');
  const [search, setSearch] = useState('');
  const rows = useMemo(() => {
    let r = attempts.filter(a => token === 'all' || a.token === token);
    const s = search.trim().toLowerCase();
    if (s) r = r.filter(a => (a.studentName + ' ' + a.roll).toLowerCase().includes(s));
    return [...r].sort((a, b) => (b.percentage || 0) - (a.percentage || 0));
  }, [attempts, token, search]);

  function downloadCsv() {
    const csv = toCsv([
      ['Rank', 'Student Name', 'Roll Number', 'Institution', 'Test', 'Correct', 'Wrong', 'Unattempted', 'Obtained', 'Total', 'Percentage', 'Result', 'Submitted At'],
      ...rows.map((a, i) => [i + 1, a.studentName, a.roll, a.institution || '', a.testTitle, a.correct, a.wrong, a.unattempted, a.obtained, a.totalMarks, a.percentage, a.pass ? 'PASS' : 'FAIL', a.submittedAt || '']),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'otms-results.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="card">
      <h2>Results &amp; Ranking</h2>
      <div className="row">
        <div><label>Test</label>
          <select value={token} onChange={e => setToken(e.target.value)}>
            <option value="all">All Tests</option>
            {tests.map(t => <option key={t.token} value={t.token}>{t.title}</option>)}
          </select></div>
        <div><label>Search (naam / roll)</label>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" /></div>
        <div style={{ flex: '0 1 180px', alignSelf: 'end' }}>
          <button className="btn green" onClick={downloadCsv}>CSV Download</button></div>
      </div>
      <p className="muted">{rows.length} attempts — ranking percentage ke hisab se hai.</p>
      {rows.length === 0 ? <p className="muted">Is filter mein koi result nahi.</p> : (
        <div className="tablewrap"><table>
          <thead><tr><th>#</th><th>Student</th><th>Roll</th><th>Test</th><th>✓/✗/—</th><th>Score</th><th>%</th><th>Result</th></tr></thead>
          <tbody>{rows.map((a, i) => (
            <tr key={a.id}><td>{i + 1}</td><td><b>{a.studentName}</b></td><td>{a.roll}</td><td>{a.testTitle}</td>
              <td>{a.correct}/{a.wrong}/{a.unattempted}</td><td>{a.obtained}/{a.totalMarks}</td><td>{a.percentage}%</td>
              <td><span className={'badge ' + (a.pass ? 'pass' : 'fail')}>{a.pass ? 'PASS' : 'FAIL'}</span></td></tr>))}
          </tbody></table></div>
      )}
    </div>
  );
}

/* ================= STUDENT ================= */
function StudentTest({ token }) {
  const [test, setTest] = useState(undefined);
  const [phase, setPhase] = useState('info'); // info | exam | done
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [institution, setInstitution] = useState('');
  const [answers, setAnswers] = useState([]);
  const [review, setReview] = useState([]);
  const [cur, setCur] = useState(0);
  const [left, setLeft] = useState(0);
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const startedAt = useRef(0);
  const submitted = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'portalTests', 'otms-' + token));
        if (!snap.exists() || !snap.data().otms) { setTest(null); return; }
        const t = snap.data();
        t.questions = JSON.parse(t.questionsJson || '[]');
        setTest(t);
        setAnswers(new Array(t.questions.length).fill(null));
        setReview(new Array(t.questions.length).fill(false));
      } catch (e) { setTest(null); setMsg({ type: 'err', text: 'Test load nahi hua: ' + (e.code || e.message) }); }
    })();
  }, [token]);

  useEffect(() => {
    if (phase !== 'exam') return;
    const iv = setInterval(() => setLeft(s => {
      if (s <= 1) { clearInterval(iv); submit(true); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(iv);
  }, [phase]);

  function start() {
    if (!name.trim() || !roll.trim()) { setMsg({ type: 'err', text: 'Apna naam aur roll number likhen, phir test shuru karen.' }); return; }
    setMsg(null);
    startedAt.current = Date.now();
    setLeft((test.durationMin || 30) * 60);
    setPhase('exam');
  }

  async function submit(auto) {
    if (submitted.current) return;
    submitted.current = true;
    setConfirm(false); setBusy(true); setMsg(null);
    try {
      const data = await api('/api/submit', {
        token, name: name.trim(), roll: roll.trim(), institution: institution.trim(),
        answers, timeTakenSec: Math.round((Date.now() - startedAt.current) / 1000),
      });
      setResult(data); setPhase('done');
    } catch (e) {
      submitted.current = false;
      setMsg({ type: 'err', text: e.message });
      if (auto) setPhase('info');
    }
    setBusy(false);
  }

  const shell = children => (
    <>
      <div className="topbar"><div className="logo">OT</div>
        <div><h1>OTMS — Online Test</h1><p>{test ? test.title : 'Student Test Portal'}</p></div></div>
      <div className="wrap" style={{ maxWidth: 760 }}>{children}</div>
    </>
  );

  if (test === undefined) return shell(<div className="card">Test khul raha hai…</div>);
  if (!test) return shell(<div className="card"><h2>Test nahi mila</h2>
    <p>Ye link ghalat hai ya test delete ho gaya hai. Teacher se sahi link mangen.</p>
    {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}</div>);
  if (!test.published && phase === 'info') return shell(<div className="card"><h2>{test.title}</h2>
    <p>Ye test abhi publish nahi hai. Teacher ke publish karne ke baad yehi link kaam karega.</p></div>);

  if (phase === 'done' && result) {
    return shell(
      <div className="card">
        <h2 className="center">{result.testTitle}</h2>
        <p className="center muted">{name} • Roll {roll}</p>
        {result.showResult ? (
          <>
            <div className="bigscore">{result.obtained}/{result.totalMarks}</div>
            <p className="center"><b>{result.percentage}%</b>{' '}
              <span className={'badge ' + (result.pass ? 'pass' : 'fail')}>{result.pass ? 'PASS' : 'FAIL'}</span></p>
            <div className="grid">
              <div className="stat"><b>{result.correct}</b><span>Correct</span></div>
              <div className="stat"><b>{result.wrong}</b><span>Wrong</span></div>
              <div className="stat"><b>{result.unattempted}</b><span>Unattempted</span></div>
            </div>
            <h2 style={{ marginTop: 20 }}>Answer Review</h2>
            {result.review.map((r, i) => (
              <div key={i} style={{ marginBottom: 14 }}>
                <div className="qtext">Q{i + 1}. {r.q}</div>
                {r.options.map((o, oi) => (
                  <div key={oi} className={'option ' + (oi === r.correct ? 'right' : oi === r.your ? 'wrong' : '')} style={{ cursor: 'default' }}>
                    <span className="letter">{LETTERS[oi]}</span><span>{o}
                      {oi === r.correct ? ' ✓' : ''}{oi === r.your && oi !== r.correct ? ' ✗ (aap ka jawab)' : ''}</span>
                  </div>
                ))}
                {r.your === null && <p className="muted">Aap ne ye sawal attempt nahi kiya.</p>}
                {r.explanation && <p className="muted">Explanation: {r.explanation}</p>}
              </div>
            ))}
          </>
        ) : (
          <p className="center" style={{ fontSize: 17 }}>✓ Test submit ho gaya. Result teacher batayenge.</p>
        )}
      </div>
    );
  }

  if (phase === 'exam') {
    const q = test.questions[cur];
    const answered = answers.filter(a => a !== null).length;
    const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
    return shell(
      <>
        <div className="card">
          <div className="row" style={{ alignItems: 'center' }}>
            <div><b>{test.title}</b><div className="muted">{name} • Roll {roll} • {answered}/{test.questions.length} answered</div></div>
            <div style={{ flex: '0 1 auto' }}><span className={'timer' + (left < 60 ? ' low' : '')}>⏱ {mm}:{ss}</span></div>
          </div>
          {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
          <div className="palette">
            {test.questions.map((_, i) => (
              <button key={i} className={(answers[i] !== null ? 'answered ' : '') + (review[i] ? 'review ' : '') + (i === cur ? 'current' : '')}
                      onClick={() => setCur(i)}>{i + 1}</button>
            ))}
          </div>
          <p className="muted">Hara = jawab diya • Peela = review ke liye mark • Sawal par tap kar ke wahan jayen</p>
        </div>
        <div className="card">
          <div className="muted">Question {cur + 1} of {test.questions.length}</div>
          <div className="qtext">{q.q}</div>
          {q.options.map((o, oi) => (
            <button key={oi} className={'option' + (answers[cur] === oi ? ' sel' : '')}
                    onClick={() => setAnswers(a => a.map((v, j) => j === cur ? oi : v))}>
              <span className="letter">{LETTERS[oi]}</span><span>{o}</span>
            </button>
          ))}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={() => cur > 0 ? setCur(cur - 1) : setMsg({ type: 'info', text: 'Ye pehla sawal hai.' })}>← Previous</button>
            <button className="btn gold" onClick={() => setReview(r => r.map((v, j) => j === cur ? !v : v))}>
              {review[cur] ? 'Review mark hatayen' : 'Mark for Review'}</button>
            <button className="btn ghost" onClick={() => setAnswers(a => a.map((v, j) => j === cur ? null : v))}>Clear</button>
            {cur < test.questions.length - 1
              ? <button className="btn" onClick={() => setCur(cur + 1)}>Next →</button>
              : <button className="btn green" onClick={() => setConfirm(true)}>Submit Test</button>}
          </div>
          {cur < test.questions.length - 1 && (
            <div style={{ marginTop: 10 }}><button className="btn green" style={{ width: '100%' }} onClick={() => setConfirm(true)}>Submit Test</button></div>
          )}
        </div>
        {confirm && (
          <div className="modal-bg"><div className="modal">
            <h2>Test submit karen?</h2>
            <p>Answered: <b>{answered}</b> • Unanswered: <b>{test.questions.length - answered}</b></p>
            <p className="muted">Submit ke baad jawab change nahi honge.</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirm(false)}>Wapas jayen</button>
              <button className="btn green" onClick={() => submit(false)}>{busy ? 'Submit ho raha hai…' : 'Haan, Submit Karo'}</button>
            </div>
          </div></div>
        )}
      </>
    );
  }

  return shell(
    <div className="card">
      <h2>{test.title}</h2>
      <div className="grid">
        <div className="stat"><b>{test.questionCount}</b><span>Questions</span></div>
        <div className="stat"><b>{test.durationMin} min</b><span>Duration</span></div>
        <div className="stat"><b>{test.questionCount * (test.marksPerQ || 1)}</b><span>Total Marks</span></div>
        <div className="stat"><b>{test.subject || '—'}</b><span>Subject</span></div>
      </div>
      {test.instructions && <div className="msg info">{test.instructions}</div>}
      <p className="muted">Account banane ki zaroorat nahi. Naam aur roll number likh kar test shuru karen.
        {test.negative > 0 ? ' Har ghalat jawab par ' + test.negative + ' marks katega.' : ' Negative marking nahi hai.'}</p>
      {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
      <label>Student Name *</label>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Apna poora naam" />
      <label>Roll Number *</label>
      <input value={roll} onChange={e => setRoll(e.target.value)} placeholder="Roll number" />
      <label>Institution / Class (optional)</label>
      <input value={institution} onChange={e => setInstitution(e.target.value)} placeholder="School / College / Class" />
      <div style={{ marginTop: 18 }}>
        <button className="btn green" style={{ width: '100%', fontSize: 17 }} onClick={start}>▶ Start Test</button>
      </div>
    </div>
  );
}
