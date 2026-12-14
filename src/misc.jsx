import React, { useState } from 'react';
import { db, doc, setDoc, updateDoc, createTeacherAccount, teacherDocId } from './firebase.js';
import { fmtDate, friendlyAuth } from './ui.jsx';

export async function saveSettings(settings, patch, onMsg) {
  const next = { ...settings, ...patch, otmsSettings: true, questions: [], updatedAt: new Date().toISOString() };
  await setDoc(doc(db, 'portalTests', 'otms-settings'), next);
  return next;
}

function ListManager({ title, items, onSave, placeholder }) {
  const [value, setValue] = useState('');
  return (
    <div className="card">
      <h2>{title} ({items.length})</h2>
      {items.length === 0 && <p className="muted">None added yet.</p>}
      {items.map(item => (
        <div key={item} className="row" style={{ alignItems: 'center', borderBottom: '1px solid var(--line2)', padding: '8px 0' }}>
          <div style={{ flex: '2 1 200px' }}><b>{item}</b></div>
          <div style={{ flex: '0 1 auto' }}>
            <button className="btn danger small" onClick={() => onSave(items.filter(i => i !== item))}>Remove</button>
          </div>
        </div>
      ))}
      <div className="row" style={{ marginTop: 12, alignItems: 'end' }}>
        <div><label>Add New</label>
          <input value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} /></div>
        <div style={{ flex: '0 1 140px' }}>
          <button className="btn green" onClick={() => {
            const v = value.trim();
            if (!v) return;
            if (items.some(i => i.toLowerCase() === v.toLowerCase())) { setValue(''); return; }
            onSave([...items, v].sort()); setValue('');
          }}>Add</button>
        </div>
      </div>
    </div>
  );
}

export function CategoriesSubjects({ settings, setSettings, onMsg, role }) {
  async function save(patch) {
    if (role !== 'admin') { onMsg({ type: 'err', text: 'Only the Super Admin can change categories and subjects.' }); return; }
    try {
      const next = await saveSettings(settings, patch);
      setSettings(next);
      onMsg({ type: 'ok', text: 'Saved.' });
    } catch (e) { onMsg({ type: 'err', text: 'Could not save: ' + (e.code || e.message) }); }
  }
  return (
    <>
      <p className="muted">These lists appear as suggestions in the test editor. You can still type any subject or category manually.</p>
      <ListManager title="Subjects" items={settings.subjects || []}
        onSave={subjects => save({ subjects })} placeholder="e.g. Biology" />
      <ListManager title="Exam Categories" items={settings.categories || []}
        onSave={categories => save({ categories })} placeholder="e.g. MDCAT" />
    </>
  );
}

export function Teachers({ teachers, tests, reload, onMsg, role }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (role !== 'admin') {
    return <div className="card"><h2>Teachers</h2>
      <p className="muted">Only the Super Admin can add or manage teacher accounts.</p></div>;
  }

  async function addTeacher() {
    const em = email.trim().toLowerCase();
    if (!name.trim() || !em || !password) { onMsg({ type: 'err', text: 'Enter teacher name, email and a starting password.' }); return; }
    if (password.length < 6) { onMsg({ type: 'err', text: 'Password must be at least 6 characters.' }); return; }
    setBusy(true);
    try {
      await createTeacherAccount(em, password);
      await setDoc(doc(db, 'portalTests', teacherDocId(em)), {
        otmsTeacher: true, name: name.trim(), email: em, active: true, questions: [],
        createdAt: new Date().toISOString(),
      });
      onMsg({ type: 'ok', text: 'Teacher account created for ' + em + '. Share the starting password with the teacher; they can change it with Forgot Password.' });
      setName(''); setEmail(''); setPassword('');
      await reload();
    } catch (e) { onMsg({ type: 'err', text: 'Could not create teacher: ' + friendlyAuth(e) }); }
    setBusy(false);
  }

  async function toggleActive(t) {
    try {
      await updateDoc(doc(db, 'portalTests', teacherDocId(t.email)), { active: t.active === false });
      onMsg({ type: 'ok', text: t.email + (t.active === false ? ' activated.' : ' deactivated. They can no longer sign in to OTMS.') });
      await reload();
    } catch (e) { onMsg({ type: 'err', text: e.code || e.message }); }
  }

  return (
    <div className="card">
      <h2>Teachers ({teachers.length})</h2>
      <p className="muted">Teachers sign in with their own email and password. Each teacher sees only their own tests and results.</p>
      {teachers.length === 0 && <p className="muted">No teachers yet.</p>}
      {teachers.map(t => (
        <div key={t.email} className="row" style={{ alignItems: 'center', borderBottom: '1px solid var(--line2)', padding: '10px 0' }}>
          <div style={{ flex: '2 1 220px' }}>
            <b>{t.name || t.email}</b>{' '}
            <span className={'badge ' + (t.active === false ? 'fail' : 'pub')}>{t.active === false ? 'Inactive' : 'Active'}</span>
            <div className="muted">{t.email} • {tests.filter(x => x.ownerEmail === t.email).length} test(s)</div>
          </div>
          <div style={{ flex: '0 1 auto' }}>
            <button className={'btn small ' + (t.active === false ? 'green' : 'gold')} onClick={() => toggleActive(t)}>
              {t.active === false ? 'Activate' : 'Deactivate'}</button>
          </div>
        </div>
      ))}
      <h2 style={{ marginTop: 22 }}>Add Teacher</h2>
      <div className="row">
        <div><label>Teacher Name</label><input value={name} onChange={e => setName(e.target.value)} /></div>
        <div><label>Teacher Email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div><label>Starting Password</label><input type="text" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /></div>
      </div>
      <div style={{ marginTop: 14 }}>
        <button className="btn green" onClick={addTeacher}>{busy ? 'Creating…' : 'Create Teacher Account'}</button>
      </div>
    </div>
  );
}

export function Notifications({ notifs, tests, user, reload, onMsg }) {
  const [busy, setBusy] = useState(false);
  const expiring = tests.filter(t => {
    const exp = t.linkExpiresAt || t.endAt;
    return t.published && exp && Date.parse(exp) > Date.now() && Date.parse(exp) - Date.now() < 3 * 24 * 3600 * 1000;
  }).map(t => ({
    id: 'expiring-' + t.token, type: 'expiring', title: 'Link expiring soon',
    body: t.title + ' closes at ' + fmtDate(t.linkExpiresAt || t.endAt) + '.',
    createdAt: t.updatedAt || '', computed: true, readByJson: '[]',
  }));
  const all = [...expiring, ...notifs];
  const isRead = n => { try { return JSON.parse(n.readByJson || '[]').includes(user.email); } catch { return false; } };

  async function markRead(n) {
    if (n.computed || isRead(n)) return;
    setBusy(true);
    try {
      const readBy = [...JSON.parse(n.readByJson || '[]'), user.email];
      await updateDoc(doc(db, 'attempts', n.id), { readByJson: JSON.stringify(readBy) });
      await reload();
    } catch (e) { onMsg({ type: 'err', text: e.code || e.message }); }
    setBusy(false);
  }
  async function markAll() {
    setBusy(true);
    try {
      for (const n of notifs.filter(x => !isRead(x))) {
        const readBy = [...JSON.parse(n.readByJson || '[]'), user.email];
        await updateDoc(doc(db, 'attempts', n.id), { readByJson: JSON.stringify(readBy) });
      }
      await reload();
    } catch (e) { onMsg({ type: 'err', text: e.code || e.message }); }
    setBusy(false);
  }

  return (
    <div className="card">
      <h2>Notifications ({all.filter(n => !isRead(n)).length} unread)</h2>
      <p className="muted">In-app notifications for test publishing, new submissions and expiring links.
        Phone push notifications need extra Firebase messaging setup and are not enabled.</p>
      <button className="btn ghost small" onClick={markAll}>{busy ? 'Working…' : 'Mark All as Read'}</button>
      {all.length === 0 && <p className="muted" style={{ marginTop: 12 }}>No notifications yet.</p>}
      {all.map(n => (
        <div key={n.id} className={'notif' + (isRead(n) ? '' : ' unread')}>
          <b>{n.title}</b> <span className="badge draft">{n.type}</span>
          <div>{n.body}</div>
          <div className="muted">{fmtDate(n.createdAt)}</div>
          {!n.computed && !isRead(n) && (
            <button className="btn ghost small" style={{ marginTop: 6 }} onClick={() => markRead(n)}>Mark as Read</button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Settings({ settings, setSettings, audit, onMsg, role, theme, setTheme }) {
  const d = settings.defaults || {};
  const [form, setForm] = useState({
    siteName: settings.siteName || '', institution: settings.institution || '',
    durationMin: d.durationMin || 30, marksPerQ: d.marksPerQ ?? 1,
    negative: d.negative ?? 0, passingPct: d.passingPct ?? 50,
  });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function save() {
    if (role !== 'admin') { onMsg({ type: 'err', text: 'Only the Super Admin can change system settings.' }); return; }
    setBusy(true);
    try {
      const next = await saveSettings(settings, {
        siteName: form.siteName.trim(), institution: form.institution.trim(),
        defaults: {
          durationMin: Number(form.durationMin) || 30, marksPerQ: Number(form.marksPerQ) || 1,
          negative: Number(form.negative) || 0, passingPct: Number(form.passingPct) || 50,
        },
      });
      setSettings(next);
      onMsg({ type: 'ok', text: 'Settings saved.' });
    } catch (e) { onMsg({ type: 'err', text: 'Could not save: ' + (e.code || e.message) }); }
    setBusy(false);
  }

  return (
    <>
      <div className="card">
        <h2>Settings</h2>
        <label>Website Name</label>
        <input value={form.siteName} onChange={e => set('siteName', e.target.value)} placeholder="OTMS — Online Test Management System" />
        <label>Institution Name</label>
        <input value={form.institution} onChange={e => set('institution', e.target.value)} placeholder="Your school / academy name" />
        <h2 style={{ marginTop: 20 }}>Default Test Settings</h2>
        <div className="row">
          <div><label>Duration (minutes)</label><input type="number" min="1" value={form.durationMin} onChange={e => set('durationMin', e.target.value)} /></div>
          <div><label>Marks per Question</label><input type="number" step="0.25" min="0" value={form.marksPerQ} onChange={e => set('marksPerQ', e.target.value)} /></div>
          <div><label>Negative Marking</label><input type="number" step="0.25" min="0" value={form.negative} onChange={e => set('negative', e.target.value)} /></div>
          <div><label>Passing %</label><input type="number" min="0" max="100" value={form.passingPct} onChange={e => set('passingPct', e.target.value)} /></div>
        </div>
        <div className="checkrow">
          <input type="checkbox" checked={theme === 'dark'}
            onChange={e => setTheme(e.target.checked ? 'dark' : 'light')} />
          <span>Dark mode</span>
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="btn green" onClick={save}>{busy ? 'Saving…' : 'Save Settings'}</button>
        </div>
      </div>
      <div className="card">
        <h2>Audit Log</h2>
        <p className="muted">Recent admin and teacher actions.</p>
        {audit.length === 0 ? <p className="muted">No actions recorded yet.</p> : (
          <div className="tablewrap"><table>
            <thead><tr><th>Time</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>{audit.slice(0, 60).map(a => (
              <tr key={a.id}><td className="muted">{fmtDate(a.createdAt)}</td>
                <td>{a.actorEmail}</td><td>{a.action}</td><td>{a.detail}</td></tr>))}
            </tbody></table></div>
        )}
      </div>
    </>
  );
}
