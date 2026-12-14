import React, { useEffect, useMemo, useState } from 'react';
import {
  db, auth, collection, getDocs, doc, updateDoc, deleteDoc,
  signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail,
  ADMIN_EMAILS, teacherDocId,
} from './firebase.js';
import { api, testLink, fmtDate, BarChart, QrModal, StatusBadge, friendlyAuth } from './ui.jsx';
import { TestEditor } from './editor.jsx';
import { QuestionBank } from './bank.jsx';
import { Results, AttemptsTable } from './results.jsx';
import { CategoriesSubjects, Teachers, Notifications, Settings } from './misc.jsx';
import { StudentTest } from './student.jsx';

export default function App() {
  const m = window.location.pathname.match(/^\/test\/([A-Za-z0-9_-]+)/);
  useEffect(() => {
    const saved = localStorage.getItem('otms-theme');
    if (saved) document.documentElement.dataset.theme = saved;
  }, []);
  if (m) return <StudentTest token={m[1]} />;
  return <Admin />;
}

const NAV = [
  ['dashboard', '🏠', 'Dashboard'],
  ['create', '➕', 'Create Test'],
  ['tests', '📝', 'All Tests'],
  ['bank', '🗂️', 'Question Bank'],
  ['categories', '🏷️', 'Categories & Subjects'],
  ['attempts', '👥', 'Student Attempts'],
  ['results', '📊', 'Results & Reports'],
  ['teachers', '👩‍🏫', 'Teachers'],
  ['notifications', '🔔', 'Notifications'],
  ['settings', '⚙️', 'Settings'],
];

function Admin() {
  const [user, setUser] = useState(undefined);
  const [role, setRole] = useState(null); // 'admin' | 'teacher' | 'none'
  const [tab, setTab] = useState('dashboard');
  const [navOpen, setNavOpen] = useState(false);
  const [tests, setTests] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [bank, setBank] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [settings, setSettings] = useState({ siteName: '', institution: '', subjects: [], categories: [], defaults: {} });
  const [notifs, setNotifs] = useState([]);
  const [audit, setAudit] = useState([]);
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(null);
  const [theme, setThemeState] = useState(() => localStorage.getItem('otms-theme') || 'light');

  function setTheme(t) {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('otms-theme', t); } catch (e) { /* ignore */ }
  }

  useEffect(() => onAuthStateChanged(auth, u => setUser(u || null)), []);

  async function loadAll() {
    try {
      const [ts, as] = await Promise.all([getDocs(collection(db, 'portalTests')), getDocs(collection(db, 'attempts'))]);
      const tlist = [], blist = [], teach = [];
      let setDocData = null;
      ts.forEach(d => {
        const v = d.data();
        if (v.otms) tlist.push({ ...v, id: d.id, home: 'portalTests' });
        else if (v.otmsQbank && !v.deleted) blist.push({ ...v, id: d.id, home: 'portalTests' });
        else if (v.otmsTeacher) teach.push({ ...v, id: d.id });
        else if (v.otmsSettings) setDocData = v;
      });
      const alist = [], nlist = [], auditList = [];
      as.forEach(d => {
        const v = d.data();
        if (v.otmsTest) tlist.push({ ...v, id: d.id, home: 'attempts' });
        else if (v.otmsQbank && !v.deleted) blist.push({ ...v, id: d.id, home: 'attempts' });
        else if (v.otmsNotif) nlist.push({ ...v, id: d.id });
        else if (v.otmsAudit) auditList.push({ ...v, id: d.id });
        else if (v.otms) alist.push({ ...v, id: d.id });
      });
      tlist.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      alist.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
      blist.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      nlist.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      auditList.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      setTests(tlist); setAttempts(alist); setBank(blist); setTeachers(teach);
      setNotifs(nlist); setAudit(auditList);
      if (setDocData) {
        let defaults = {};
        try { defaults = typeof setDocData.defaults === 'string' ? JSON.parse(setDocData.defaults) : (setDocData.defaults || {}); } catch (e) { /* ignore */ }
        const parseList = v => {
          if (Array.isArray(v)) return v;
          try { return JSON.parse(v || '[]'); } catch (e) { return []; }
        };
        setSettings({
          siteName: setDocData.siteName || '', institution: setDocData.institution || '',
          subjects: parseList(setDocData.subjects), categories: parseList(setDocData.categories), defaults,
        });
      }
      return { teach };
    } catch (e) {
      setMsg({ type: 'err', text: 'Could not load data: ' + (e.code || e.message) });
      return { teach: [] };
    }
  }

  useEffect(() => {
    if (!user) { setRole(null); return; }
    (async () => {
      const email = (user.email || '').toLowerCase();
      if (ADMIN_EMAILS.includes(email)) { setRole('admin'); loadAll(); return; }
      const { teach } = await loadAll();
      const me = teach.find(t => t.email === email);
      setRole(me && me.active !== false ? 'teacher' : 'none');
    })();
  }, [user]);

  const myTests = useMemo(() => role === 'admin' ? tests
    : tests.filter(t => t.ownerEmail === (user && user.email)), [tests, role, user]);
  const myAttempts = useMemo(() => role === 'admin' ? attempts
    : attempts.filter(a => a.ownerEmail === (user && user.email)), [attempts, role, user]);
  const myBank = useMemo(() => role === 'admin' ? bank
    : bank.filter(b => !b.ownerEmail || b.ownerEmail === (user && user.email)), [bank, role, user]);
  const myNotifs = useMemo(() => role === 'admin' ? notifs
    : notifs.filter(n => n.ownerEmail === (user && user.email)), [notifs, role, user]);
  const unread = myNotifs.filter(n => {
    try { return !JSON.parse(n.readByJson || '[]').includes(user && user.email); } catch { return true; }
  }).length;

  if (user === undefined) return <PlainShell><div className="card">Opening OTMS…</div></PlainShell>;
  if (!user) return <PlainShell settings={settings}><Login onMsg={setMsg} msg={msg} /></PlainShell>;
  if (role === null) return <PlainShell><div className="card">Checking your account…</div></PlainShell>;
  if (role === 'none') {
    return <PlainShell><div className="card"><h2>No OTMS access</h2>
      <p>This account ({user.email}) is not an OTMS admin or teacher. Sign in with the admin email
        (aslamsamejo45@gmail.com) or ask the admin to add you as a teacher.</p>
      <button className="btn" onClick={() => signOut(auth)}>Sign Out</button></div></PlainShell>;
  }

  function go(k) {
    setTab(k); setNavOpen(false);
    if (k === 'create' && !editing) setEditing('new');
    if (k !== 'create') setEditing(null);
  }

  return (
    <>
      <div className="topbar">
        <button className="hambtn" onClick={() => setNavOpen(o => !o)} aria-label="Open menu">☰</button>
        <div className="logo">OT</div>
        <div>
          <h1>{settings.siteName || 'OTMS — Online Test Management System'}</h1>
          <p className="tagline">{settings.institution || 'Create a test • Share the link • Students attempt without an account • Automatic results'}</p>
        </div>
        <div className="spacer" />
        <button className="btn ghost small" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}</button>
        <button className="btn gold small" onClick={() => signOut(auth)}>Logout</button>
      </div>
      <div className="layout">
        {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
        <aside className={'sidebar' + (navOpen ? ' open' : '')}>
          <div className="who"><b>{user.email}</b><span>{role === 'admin' ? 'Super Admin' : 'Teacher'}</span></div>
          {NAV.map(([k, icon, label]) => (
            <button key={k} className={'navitem' + (tab === k ? ' on' : '')} onClick={() => go(k)}>
              <span>{icon}</span><span>{label}</span>
              {k === 'notifications' && unread > 0 && <span className="count">{unread}</span>}
            </button>
          ))}
          <button className="navitem" onClick={() => { loadAll(); setNavOpen(false); }}>
            <span>↻</span><span>Refresh Data</span></button>
          <button className="navitem" onClick={() => signOut(auth)}>
            <span>🚪</span><span>Logout</span></button>
        </aside>
        <main className="main"><div className="wrap">
          {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}

          {tab === 'dashboard' && (
            <Dashboard tests={myTests} attempts={myAttempts} go={go} />
          )}
          {tab === 'tests' && (
            <div className="card">
              <h2>All Tests ({myTests.length})</h2>
              {myTests.length === 0 && <p className="muted">No tests yet. Use “Create Test” to make your first test.</p>}
              {myTests.map(t => (
                <TestRow key={t.token} t={t} user={user} role={role}
                  attempts={myAttempts.filter(a => a.token === t.token).length}
                  onEdit={() => { setEditing(t); setTab('create'); }}
                  onChanged={loadAll} onMsg={setMsg} />
              ))}
            </div>
          )}
          {tab === 'create' && (
            <TestEditor key={editing === 'new' || !editing ? 'new' : editing.token}
              initial={editing && editing !== 'new' ? editing : null}
              user={user} settings={settings} bank={myBank}
              onSaved={async token => {
                setMsg({ type: 'ok', text: 'Test saved. Student link: ' + testLink(token) });
                setEditing(null); await loadAll(); setTab('tests');
              }}
              onMsg={setMsg} />
          )}
          {tab === 'bank' && <QuestionBank bank={myBank} user={user} reload={loadAll} onMsg={setMsg} />}
          {tab === 'categories' && (
            <CategoriesSubjects settings={settings} setSettings={setSettings} onMsg={setMsg} role={role} />
          )}
          {tab === 'attempts' && (
            <div className="card">
              <h2>Student Attempts ({myAttempts.length})</h2>
              {myAttempts.length === 0
                ? <p className="muted">No attempts yet. Publish a test and share its link with students.</p>
                : <AttemptsTable rows={myAttempts} />}
            </div>
          )}
          {tab === 'results' && (
            <Results tests={myTests} attempts={myAttempts} user={user} settings={settings} onMsg={setMsg} />
          )}
          {tab === 'teachers' && (
            <Teachers teachers={teachers} tests={tests} reload={loadAll} onMsg={setMsg} role={role} />
          )}
          {tab === 'notifications' && (
            <Notifications notifs={myNotifs} tests={myTests} user={user} reload={loadAll} onMsg={setMsg} />
          )}
          {tab === 'settings' && (
            <Settings settings={settings} setSettings={setSettings} audit={audit}
              onMsg={setMsg} role={role} theme={theme} setTheme={setTheme} />
          )}
        </div></main>
      </div>
    </>
  );
}

function PlainShell({ children, settings }) {
  return (
    <>
      <div className="topbar"><div className="logo">OT</div>
        <div><h1>{(settings && settings.siteName) || 'OTMS — Online Test Management System'}</h1>
          <p>Create a test • Share the link • Students attempt without an account • Automatic results</p></div></div>
      <div className="wrap">{children}</div>
    </>
  );
}

function Dashboard({ tests, attempts, go }) {
  const students = new Set(attempts.map(a => String(a.roll || '').trim().toLowerCase())).size;
  const avg = attempts.length ? (attempts.reduce((s, a) => s + (a.percentage || 0), 0) / attempts.length).toFixed(1) : '0';
  const passPct = attempts.length ? Math.round((attempts.filter(a => a.pass).length / attempts.length) * 100) : 0;
  const last14 = useMemo(() => {
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        label: d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
        value: attempts.filter(a => a.submittedAt && a.submittedAt.slice(0, 10) === key).length,
      });
    }
    return days;
  }, [attempts]);
  const subjectAvg = useMemo(() => {
    const map = {};
    attempts.forEach(a => {
      const s = a.subject || 'No subject';
      (map[s] = map[s] || []).push(a.percentage || 0);
    });
    return Object.entries(map).map(([label, vals]) => ({
      label, value: Math.round(vals.reduce((x, y) => x + y, 0) / vals.length),
    })).sort((a, b) => b.value - a.value);
  }, [attempts]);

  return (
    <>
      <div className="grid">
        <div className="stat"><b>{tests.length}</b><span>Total Tests</span></div>
        <div className="stat"><b>{tests.filter(t => t.published).length}</b><span>Published Tests</span></div>
        <div className="stat"><b>{tests.filter(t => !t.published).length}</b><span>Draft Tests</span></div>
        <div className="stat"><b>{attempts.length}</b><span>Total Attempts</span></div>
        <div className="stat"><b>{students}</b><span>Total Students</span></div>
        <div className="stat"><b>{avg}%</b><span>Average Score</span></div>
        <div className="stat"><b>{passPct}%</b><span>Pass Percentage</span></div>
      </div>
      <div className="row" style={{ margin: '14px 0' }}>
        <button className="btn green" onClick={() => go('create')}>+ Create New Test</button>
        <button className="btn ghost" onClick={() => go('tests')}>View All Tests</button>
        <button className="btn ghost" onClick={() => go('results')}>Results &amp; Reports</button>
      </div>
      <div className="chartgrid">
        <BarChart title="Attempts — Last 14 Days" data={last14} />
        <BarChart title="Pass vs Fail" color="#087e54" data={[
          { label: 'Pass', value: attempts.filter(a => a.pass).length },
          { label: 'Fail', value: attempts.filter(a => !a.pass).length },
        ]} />
        <BarChart title="Subject-wise Average %" color="#7a5a00" data={subjectAvg} />
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Recent Activity</h2>
        {attempts.length === 0
          ? <p className="muted">No attempts yet. Create a test, publish it, and share the link with students.</p>
          : <AttemptsTable rows={attempts.slice(0, 10)} />}
      </div>
    </>
  );
}

function Login({ msg, onMsg }) {
  const [email, setEmail] = useState('aslamsamejo45@gmail.com');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || !pass) { onMsg({ type: 'err', text: 'Enter your email and password.' }); return; }
    setBusy(true); onMsg(null);
    try { await signInWithEmailAndPassword(auth, email.trim(), pass); }
    catch (err) { onMsg({ type: 'err', text: 'Sign-in failed: ' + friendlyAuth(err) }); }
    setBusy(false);
  }
  async function forgot() {
    if (!email.trim()) { onMsg({ type: 'err', text: 'Enter your email first, then tap Forgot Password.' }); return; }
    setBusy(true); onMsg(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      onMsg({ type: 'ok', text: 'A password reset email has been sent to ' + email.trim() + '. Check your inbox (and Spam folder), open the link, set a new password, then sign in here.' });
    } catch (err) { onMsg({ type: 'err', text: 'Could not send reset email: ' + friendlyAuth(err) }); }
    setBusy(false);
  }
  return (
    <div className="card" style={{ maxWidth: 460, margin: '24px auto' }}>
      <h2>Admin / Teacher Sign In</h2>
      <p className="muted">Use the same email and password as your Online Test Portal admin account,
        or the teacher account created for you by the admin. Students do not need an account — they only open the test link.</p>
      {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
      <form onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
        <label>Password</label>
        <input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="current-password" />
        <div style={{ marginTop: 16 }}>
          <button className="btn" style={{ width: '100%' }}>{busy ? 'Signing in…' : 'Sign In'}</button>
        </div>
      </form>
      <div style={{ marginTop: 12, textAlign: 'center' }}>
        <button type="button" className="btn ghost small" disabled={busy} onClick={forgot}>
          Forgot Password — Send Reset Email</button>
      </div>
    </div>
  );
}

function TestRow({ t, attempts, user, role, onEdit, onChanged, onMsg }) {
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const link = testLink(t.token);
  const docRef = () => doc(db, t.home || 'portalTests', t.id);

  async function patch(fields, okText) {
    setBusy(true);
    try {
      await updateDoc(docRef(), { ...fields, updatedAt: new Date().toISOString() });
      onMsg({ type: 'ok', text: okText });
      await onChanged();
    } catch (e) { onMsg({ type: 'err', text: 'Change failed: ' + (e.code || e.message) }); }
    setBusy(false);
  }
  async function remove() {
    if (!window.confirm('Delete test "' + t.title + '"? The link will stop working. Results will be kept.')) return;
    setBusy(true);
    try {
      if (t.home === 'portalTests') await deleteDoc(docRef());
      else await updateDoc(docRef(), { published: false, linkEnabled: false, deleted: true, otmsTest: false, updatedAt: new Date().toISOString() });
      onMsg({ type: 'ok', text: 'Test deleted.' });
      await onChanged();
    } catch (e) { onMsg({ type: 'err', text: 'Delete failed: ' + (e.code || e.message) }); }
    setBusy(false);
  }
  async function regenerate() {
    if (!window.confirm('Regenerate the link for "' + t.title + '"? The old link will stop working immediately.')) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const data = await api('/api/regenerate', { idToken, token: t.token });
      onMsg({ type: 'ok', text: 'New link created: ' + testLink(data.token) + ' — the old link no longer works.' });
      await onChanged();
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }
  function copy() {
    navigator.clipboard?.writeText(link).then(
      () => onMsg({ type: 'ok', text: 'Link copied: ' + link }),
      () => onMsg({ type: 'info', text: 'Link: ' + link }));
  }
  return (
    <div style={{ borderBottom: '1px solid var(--line2)', padding: '12px 0' }}>
      <div className="row" style={{ alignItems: 'center' }}>
        <div style={{ flex: '2 1 240px' }}>
          <b style={{ fontSize: 16 }}>{t.title}</b>{' '}<StatusBadge t={t} />
          {t.hasPassword && <span className="badge draft">Password</span>}
          <div className="muted">
            {[t.subject, t.category, t.chapter].filter(Boolean).join(' • ') || '—'} • {t.questionCount} questions
            {' '}• {t.durationMin} min • Attempts: {attempts}
            {role === 'admin' && t.ownerEmail ? ' • Owner: ' + t.ownerEmail : ''}
          </div>
          {(t.startAt || t.endAt || t.linkExpiresAt) && (
            <div className="muted">
              {t.startAt ? 'Starts ' + fmtDate(t.startAt) + ' ' : ''}
              {t.endAt ? '• Ends ' + fmtDate(t.endAt) + ' ' : ''}
              {t.linkExpiresAt ? '• Link expires ' + fmtDate(t.linkExpiresAt) : ''}
            </div>
          )}
        </div>
        <div style={{ flex: '0 1 auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost small" onClick={onEdit}>Edit</button>
          <button className={'btn small ' + (t.published ? 'gold' : 'green')} disabled={busy}
            onClick={() => patch({ published: !t.published },
              t.published ? 'Test unpublished — the link will not work now.' : 'Test published — you can share the link with students.')}>
            {t.published ? 'Unpublish' : 'Publish'}</button>
          <button className="btn ghost small" disabled={busy}
            onClick={() => patch({ linkEnabled: t.linkEnabled === false },
              t.linkEnabled === false ? 'Link enabled.' : 'Link disabled. Students cannot open this test now.')}>
            {t.linkEnabled === false ? 'Enable Link' : 'Disable Link'}</button>
          <button className="btn ghost small" disabled={busy} onClick={regenerate}>Regenerate Link</button>
          <button className="btn danger small" disabled={busy} onClick={remove}>Delete</button>
        </div>
      </div>
      <div className="linkbox">
        <input readOnly value={link} onFocus={e => e.target.select()} />
        <button className="btn small" onClick={copy}>Copy Link</button>
        <a className="btn green small" target="_blank" rel="noreferrer"
          href={'https://wa.me/?text=' + encodeURIComponent(t.title + ' — Online Test\n' + link)}>WhatsApp</a>
        <a className="btn ghost small"
          href={'mailto:?subject=' + encodeURIComponent(t.title + ' — Online Test') +
            '&body=' + encodeURIComponent('Open this link to attempt the test:\n' + link)}>Email</a>
        <button className="btn ghost small" onClick={() => setQr(true)}>QR Code</button>
      </div>
      {qr && <QrModal link={link} title={t.title} onClose={() => setQr(false)} />}
    </div>
  );
}
