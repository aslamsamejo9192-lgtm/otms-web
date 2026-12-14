import React, { useEffect, useRef, useState } from 'react';
import { db, doc, getDoc } from './firebase.js';
import { api, LETTERS, fmtDate } from './ui.jsx';

function seededShuffle(arr, seedStr) {
  let seed = 0;
  for (const c of seedStr) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function StudentTest({ token }) {
  const [test, setTest] = useState(undefined);
  const [phase, setPhase] = useState('info'); // info | exam | done
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [institution, setInstitution] = useState('');
  const [password, setPassword] = useState('');
  const [order, setOrder] = useState([]); // display index -> original question index
  const [optOrder, setOptOrder] = useState([]); // per original question: display option -> original option
  const [answers, setAnswers] = useState([]); // per original question: array of original option indexes or null
  const [review, setReview] = useState([]);
  const [cur, setCur] = useState(0);
  const [left, setLeft] = useState(0);
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(0);
  const startedAt = useRef(0);
  const submitted = useRef(false);
  const saveKey = 'otms-attempt-' + token;

  useEffect(() => {
    (async () => {
      try {
        let snap = await getDoc(doc(db, 'portalTests', 'otms-' + token));
        if (!snap.exists() || !snap.data().otms) snap = await getDoc(doc(db, 'attempts', 'otms-test-' + token));
        if (!snap.exists() || !(snap.data().otms || snap.data().otmsTest)) { setTest(null); return; }
        const t = snap.data();
        t.questions = JSON.parse(t.questionsJson || '[]');
        setTest(t);
      } catch (e) { setTest(null); setMsg({ type: 'err', text: 'Could not load the test: ' + (e.code || e.message) }); }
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

  useEffect(() => {
    if (phase !== 'exam' || !test || !test.tabSwitchWarn) return;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        setTabSwitches(n => n + 1);
        setMsg({ type: 'err', text: 'Warning: you switched away from the test tab. This is being counted.' });
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [phase, test]);

  useEffect(() => {
    if (phase === 'exam') {
      try { localStorage.setItem(saveKey, JSON.stringify({ name, roll, answers, review, startedAt: startedAt.current })); } catch (e) { /* ignore */ }
    }
  }, [answers, review, phase]);

  async function start() {
    if (!name.trim() || !roll.trim()) { setMsg({ type: 'err', text: 'Enter your name and roll number, then start the test.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (test.hasPassword) await api('/api/verify-password', { token, password });
    } catch (e) { setMsg({ type: 'err', text: e.message }); setBusy(false); return; }
    const seed = token + ':' + roll.trim().toLowerCase();
    const idx = test.questions.map((_, i) => i);
    setOrder(test.randomizeQuestions ? seededShuffle(idx, seed) : idx);
    setOptOrder(test.questions.map((q, i) =>
      test.randomizeOptions ? seededShuffle(q.options.map((_, oi) => oi), seed + ':' + i) : q.options.map((_, oi) => oi)));
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(saveKey) || 'null'); } catch (e) { /* ignore */ }
    if (saved && saved.roll === roll && Array.isArray(saved.answers) && saved.answers.length === test.questions.length) {
      setAnswers(saved.answers); setReview(saved.review || new Array(test.questions.length).fill(false));
      startedAt.current = saved.startedAt || Date.now();
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setLeft(Math.max(10, (test.durationMin || 30) * 60 - elapsed));
      setMsg({ type: 'info', text: 'Your previous answers were restored.' });
    } else {
      setAnswers(new Array(test.questions.length).fill(null));
      setReview(new Array(test.questions.length).fill(false));
      startedAt.current = Date.now();
      setLeft((test.durationMin || 30) * 60);
    }
    setCur(0);
    setPhase('exam');
    setBusy(false);
  }

  async function submit(auto) {
    if (submitted.current) return;
    submitted.current = true;
    setConfirm(false); setBusy(true); setMsg(null);
    try {
      const data = await api('/api/submit', {
        token, name: name.trim(), roll: roll.trim(), institution: institution.trim(),
        answers, password, tabSwitches,
        timeTakenSec: Math.round((Date.now() - startedAt.current) / 1000),
      });
      try { localStorage.removeItem(saveKey); } catch (e) { /* ignore */ }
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

  if (test === undefined) return shell(<div className="card">Opening your test…</div>);
  if (!test) return shell(<div className="card"><h2>Test not found</h2>
    <p>This link is incorrect or the test was deleted. Please ask your teacher for the correct link.</p>
    {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}</div>);

  const now = Date.now();
  if (phase === 'info') {
    if (!test.published) return shell(<div className="card"><h2>{test.title}</h2>
      <p>This test is not published yet. The same link will work once your teacher publishes it.</p></div>);
    if (test.linkEnabled === false) return shell(<div className="card"><h2>{test.title}</h2>
      <p>This test link has been disabled by the teacher.</p></div>);
    if (test.startAt && now < Date.parse(test.startAt)) return shell(<div className="card"><h2>{test.title}</h2>
      <p>This test has not started yet. It opens at <b>{fmtDate(test.startAt)}</b>.</p></div>);
    if (test.endAt && now > Date.parse(test.endAt)) return shell(<div className="card"><h2>{test.title}</h2>
      <p>This test has ended. Submissions are closed.</p></div>);
    if (test.linkExpiresAt && now > Date.parse(test.linkExpiresAt)) return shell(<div className="card"><h2>{test.title}</h2>
      <p>This test link has expired. Please ask your teacher for a new link.</p></div>);
  }

  if (phase === 'done' && result) {
    const shareText = result.testTitle + ' — ' + name + ' (Roll ' + roll + ')' +
      (result.showResult ? ': ' + result.obtained + '/' + result.totalMarks + ' (' + result.percentage + '%) ' + (result.pass ? 'PASS' : 'FAIL') : '') +
      (result.reference ? ' • Ref ' + result.reference : '');
    return shell(
      <div className="card">
        <h2 className="center">{result.testTitle}</h2>
        <p className="center muted">{name} • Roll {roll}</p>
        {result.reference && <p className="center muted">Result Reference: <b>{result.reference}</b></p>}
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
            {result.allowShare && (
              <div className="row" style={{ marginTop: 14 }}>
                <button className="btn green" onClick={async () => {
                  if (navigator.share) { try { await navigator.share({ text: shareText }); } catch (e) { /* cancelled */ } }
                  else {
                    try { await navigator.clipboard.writeText(shareText); setMsg({ type: 'ok', text: 'Result copied. You can paste and share it.' }); }
                    catch (e) { setMsg({ type: 'info', text: shareText }); }
                  }
                }}>Share Result</button>
                <a className="btn ghost" target="_blank" rel="noreferrer"
                  href={'https://wa.me/?text=' + encodeURIComponent(shareText)}>Share on WhatsApp</a>
              </div>
            )}
            {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
            {result.allowReview && result.review && (
              <>
                <h2 style={{ marginTop: 20 }}>Answer Review</h2>
                {result.review.map((r, i) => (
                  <div key={i} style={{ marginBottom: 14 }}>
                    <div className="qtext">Q{i + 1}. {r.q}</div>
                    {r.options.map((o, oi) => (
                      <div key={oi} className={'option ' + (r.correct.includes(oi) ? 'right'
                        : (r.your && r.your.includes(oi) ? 'wrong' : ''))} style={{ cursor: 'default' }}>
                        <span className="letter">{LETTERS[oi]}</span><span>{o}
                          {r.correct.includes(oi) ? ' ✓' : ''}
                          {r.your && r.your.includes(oi) && !r.correct.includes(oi) ? ' ✗ (your answer)' : ''}</span>
                      </div>
                    ))}
                    {!r.your && <p className="muted">You did not attempt this question.</p>}
                    {r.explanation && <p className="muted">Explanation: {r.explanation}</p>}
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <p className="center" style={{ fontSize: 17 }}>✓ Your test has been submitted. Your teacher will share the result.</p>
        )}
      </div>
    );
  }

  if (phase === 'exam') {
    const qi = order[cur];
    const q = test.questions[qi];
    const answered = answers.filter(a => a && a.length).length;
    const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');
    const chosen = answers[qi] || [];
    function choose(origOi) {
      setAnswers(a => a.map((v, j) => {
        if (j !== qi) return v;
        if (q.multi) {
          const curArr = v || [];
          return curArr.includes(origOi) ? curArr.filter(x => x !== origOi) : [...curArr, origOi].sort();
        }
        return [origOi];
      }));
    }
    return shell(
      <>
        <div className="card">
          <div className="row" style={{ alignItems: 'center' }}>
            <div><b>{test.title}</b>
              <div className="muted">{name} • Roll {roll} • {answered}/{test.questions.length} answered
                {test.tabSwitchWarn && tabSwitches > 0 ? ' • Tab switches: ' + tabSwitches : ''}</div></div>
            <div style={{ flex: '0 1 auto' }}><span className={'timer' + (left < 60 ? ' low' : '')}>⏱ {mm}:{ss}</span></div>
          </div>
          {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
          <div className="palette">
            {order.map((origIdx, i) => (
              <button key={i}
                className={((answers[origIdx] && answers[origIdx].length) ? 'answered ' : '') +
                  (review[origIdx] ? 'review ' : '') + (i === cur ? 'current' : '')}
                onClick={() => setCur(i)}>{i + 1}</button>
            ))}
          </div>
          <p className="muted">Green = answered • Yellow = marked for review • Tap a number to jump to that question. Answers save automatically on this device.</p>
        </div>
        <div className="card">
          <div className="muted">Question {cur + 1} of {test.questions.length}
            {q.multi ? ' • Select all correct answers' : ''}</div>
          <div className="qtext">{q.q}</div>
          {(optOrder[qi] || q.options.map((_, oi) => oi)).map((origOi, dispOi) => (
            <button key={origOi} className={'option' + (chosen.includes(origOi) ? ' sel' : '')}
              onClick={() => choose(origOi)}>
              <span className="letter">{LETTERS[dispOi]}</span><span>{q.options[origOi]}</span>
            </button>
          ))}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={() => cur > 0 ? setCur(cur - 1) : setMsg({ type: 'info', text: 'This is the first question.' })}>← Previous</button>
            <button className="btn gold" onClick={() => setReview(r => r.map((v, j) => j === qi ? !v : v))}>
              {review[qi] ? 'Remove Review Mark' : 'Mark for Review'}</button>
            <button className="btn ghost" onClick={() => setAnswers(a => a.map((v, j) => j === qi ? null : v))}>Clear Answer</button>
            {cur < test.questions.length - 1
              ? <button className="btn" onClick={() => setCur(cur + 1)}>Next →</button>
              : <button className="btn green" onClick={() => setConfirm(true)}>Submit Test</button>}
          </div>
          {cur < test.questions.length - 1 && (
            <div style={{ marginTop: 10 }}>
              <button className="btn green" style={{ width: '100%' }} onClick={() => setConfirm(true)}>Submit Test</button>
            </div>
          )}
        </div>
        {confirm && (
          <div className="modal-bg"><div className="modal">
            <h2>Submit this test?</h2>
            <p>Answered: <b>{answered}</b> • Unanswered: <b>{test.questions.length - answered}</b></p>
            <p className="muted">Answers cannot be changed after submission.</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirm(false)}>Go Back</button>
              <button className="btn green" onClick={() => submit(false)}>{busy ? 'Submitting…' : 'Yes, Submit'}</button>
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
        <div className="stat"><b>{Math.round(test.questionCount * (test.marksPerQ || 1) * 100) / 100}</b><span>Total Marks</span></div>
        <div className="stat"><b>{test.subject || '—'}</b><span>Subject</span></div>
      </div>
      {test.instructions && <div className="msg info">{test.instructions}</div>}
      <p className="muted">No account is needed. Enter your name and roll number to start.
        {test.negative > 0 ? ' Each wrong answer deducts ' + test.negative + ' mark(s).' : ' There is no negative marking.'}
        {test.tabSwitchWarn ? ' Switching tabs during the test will be counted.' : ''}</p>
      {msg && <div className={'msg ' + msg.type}>{msg.text}</div>}
      <label>Student Name *</label>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
      <label>Roll Number *</label>
      <input value={roll} onChange={e => setRoll(e.target.value)} placeholder="Roll number" />
      <label>Institution / Class (optional)</label>
      <input value={institution} onChange={e => setInstitution(e.target.value)} placeholder="School / College / Class" />
      {test.hasPassword && (
        <>
          <label>Test Password *</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)}
            placeholder="Password given by your teacher" />
        </>
      )}
      <div style={{ marginTop: 18 }}>
        <button className="btn green" style={{ width: '100%', fontSize: 17 }} onClick={start}>
          {busy ? 'Checking…' : '▶ Start Test'}</button>
      </div>
    </div>
  );
}
