import React, { useMemo, useState } from 'react';
import { api, download, fmtDate, LETTERS } from './ui.jsx';
import { toCsv } from '../lib/csv.js';

export function AttemptsTable({ rows, onView }) {
  return (
    <div className="tablewrap"><table>
      <thead><tr><th>Student</th><th>Roll</th><th>Test</th><th>Score</th><th>%</th><th>Result</th><th>Submitted</th>{onView && <th></th>}</tr></thead>
      <tbody>{rows.map(a => (
        <tr key={a.id}>
          <td><b>{a.studentName}</b>{a.institution ? <div className="muted">{a.institution}</div> : null}
            {a.reference ? <div className="muted">{a.reference}</div> : null}</td>
          <td>{a.roll}</td><td>{a.testTitle}</td>
          <td>{a.obtained}/{a.totalMarks}</td><td>{a.percentage}%</td>
          <td><span className={'badge ' + (a.pass ? 'pass' : 'fail')}>{a.pass ? 'PASS' : 'FAIL'}</span></td>
          <td className="muted">{fmtDate(a.submittedAt)}</td>
          {onView && <td><button className="btn ghost small" onClick={() => onView(a)}>Answer Sheet</button></td>}
        </tr>))}
      </tbody></table></div>
  );
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function Results({ tests, attempts, user, settings, onMsg, heading }) {
  const [token, setToken] = useState('all');
  const [search, setSearch] = useState('');
  const [passFilter, setPassFilter] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('marks');
  const [sheet, setSheet] = useState(null); // {attempt, review}
  const [qperf, setQperf] = useState(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    let r = attempts.filter(a => token === 'all' || a.token === token);
    const s = search.trim().toLowerCase();
    if (s) r = r.filter(a => (a.studentName + ' ' + a.roll).toLowerCase().includes(s));
    if (passFilter === 'pass') r = r.filter(a => a.pass);
    if (passFilter === 'fail') r = r.filter(a => !a.pass);
    if (from) r = r.filter(a => a.submittedAt && a.submittedAt.slice(0, 10) >= from);
    if (to) r = r.filter(a => a.submittedAt && a.submittedAt.slice(0, 10) <= to);
    const sorted = [...r];
    if (sort === 'marks') sorted.sort((a, b) => (b.obtained || 0) - (a.obtained || 0) || (b.percentage || 0) - (a.percentage || 0));
    else if (sort === 'pct') sorted.sort((a, b) => (b.percentage || 0) - (a.percentage || 0));
    else if (sort === 'name') sorted.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)));
    else sorted.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
    return sorted;
  }, [attempts, token, search, passFilter, from, to, sort]);

  const head = ['Rank', 'Student Name', 'Roll Number', 'Institution', 'Test', 'Correct', 'Wrong', 'Unattempted',
    'Obtained', 'Total', 'Percentage', 'Result', 'Time Taken (sec)', 'Tab Switches', 'Reference', 'Submitted At'];
  const bodyRows = () => rows.map((a, i) => [i + 1, a.studentName, a.roll, a.institution || '', a.testTitle,
    a.correct, a.wrong, a.unattempted, a.obtained, a.totalMarks, a.percentage, a.pass ? 'PASS' : 'FAIL',
    a.timeTakenSec || 0, a.tabSwitches || 0, a.reference || '', a.submittedAt || '']);

  function downloadCsv() { download('otms-results.csv', toCsv([head, ...bodyRows()]), 'text/csv'); }
  function downloadExcel() {
    const html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><table border="1">' +
      '<tr>' + head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
      bodyRows().map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
      '</table></body></html>';
    download('otms-results.xls', html, 'application/vnd.ms-excel');
  }

  async function openSheet(a) {
    setBusy(true);
    try {
      const test = tests.find(t => t.token === a.token);
      const questions = test ? JSON.parse(test.questionsJson || '[]') : [];
      const idToken = await user.getIdToken();
      const { keys } = await api('/api/get-keys', { idToken, token: a.token, version: test ? test.version : undefined });
      const answers = JSON.parse(a.answersJson || '[]');
      const review = questions.map((q, i) => ({
        q: q.q, options: q.options,
        your: answers[i] === undefined || answers[i] === null ? null
          : (Array.isArray(answers[i]) ? answers[i] : [answers[i]]),
        correct: Array.isArray(keys[i]?.correct) ? keys[i].correct : [keys[i]?.correct ?? 0],
        explanation: keys[i]?.explanation || '',
      }));
      setSheet({ attempt: a, review });
    } catch (e) { onMsg({ type: 'err', text: 'Could not open answer sheet: ' + e.message }); }
    setBusy(false);
  }

  async function questionPerformance() {
    if (token === 'all') { onMsg({ type: 'err', text: 'Select one test first to see question-wise performance.' }); return; }
    setBusy(true);
    try {
      const test = tests.find(t => t.token === token);
      const questions = test ? JSON.parse(test.questionsJson || '[]') : [];
      const idToken = await user.getIdToken();
      const { keys } = await api('/api/get-keys', { idToken, token, version: test ? test.version : undefined });
      const testAttempts = attempts.filter(a => a.token === token);
      const perf = questions.map((q, i) => {
        const right = Array.isArray(keys[i]?.correct) ? keys[i].correct : [keys[i]?.correct ?? 0];
        let correct = 0, wrong = 0, blank = 0;
        testAttempts.forEach(a => {
          const ans = JSON.parse(a.answersJson || '[]')[i];
          const yours = ans === null || ans === undefined ? null : (Array.isArray(ans) ? ans : [ans]);
          if (!yours || !yours.length) blank++;
          else if (yours.length === right.length && yours.every(v => right.includes(v))) correct++;
          else wrong++;
        });
        return { q: q.q, correct, wrong, blank, total: testAttempts.length };
      });
      setQperf({ title: test ? test.title : '', perf });
    } catch (e) { onMsg({ type: 'err', text: e.message }); }
    setBusy(false);
  }

  return (
    <div className="card">
      <div className="printonly">
        <h2>{(settings && settings.siteName) || 'OTMS'} — Results Report</h2>
        <p>{(settings && settings.institution) || ''} • Printed {new Date().toLocaleString()}</p>
      </div>
      <h2>{heading || 'Results & Reports'}</h2>
      <div className="row noprint">
        <div><label>Test</label>
          <select value={token} onChange={e => setToken(e.target.value)}>
            <option value="all">All Tests</option>
            {tests.map(t => <option key={t.token} value={t.token}>{t.title}</option>)}
          </select></div>
        <div><label>Search (name / roll)</label>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" /></div>
        <div><label>Pass / Fail</label>
          <select value={passFilter} onChange={e => setPassFilter(e.target.value)}>
            <option value="all">All</option><option value="pass">Pass only</option><option value="fail">Fail only</option>
          </select></div>
        <div><label>Sort By</label>
          <select value={sort} onChange={e => setSort(e.target.value)}>
            <option value="marks">Marks (ranking)</option>
            <option value="pct">Percentage</option>
            <option value="name">Student name</option>
            <option value="date">Latest first</option>
          </select></div>
      </div>
      <div className="row noprint">
        <div><label>From Date</label><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label>To Date</label><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        <div style={{ flex: '2 1 260px', alignSelf: 'end', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn green small" onClick={downloadCsv}>CSV Report</button>
          <button className="btn green small" onClick={downloadExcel}>Excel Report</button>
          <button className="btn ghost small" onClick={() => window.print()}>PDF Report (Print)</button>
          <button className="btn ghost small" onClick={questionPerformance}>{busy ? 'Working…' : 'Question-wise Performance'}</button>
        </div>
      </div>
      <p className="muted">{rows.length} attempt(s) shown.</p>
      {rows.length === 0 ? <p className="muted">No results match these filters.</p> : (
        <div className="tablewrap"><table>
          <thead><tr><th>#</th><th>Student</th><th>Roll</th><th>Test</th><th>Correct/Wrong/Blank</th>
            <th>Score</th><th>%</th><th>Result</th><th className="noprint"></th></tr></thead>
          <tbody>{rows.map((a, i) => (
            <tr key={a.id}><td>{i + 1}</td>
              <td><b>{a.studentName}</b>{a.reference ? <div className="muted">{a.reference}</div> : null}</td>
              <td>{a.roll}</td><td>{a.testTitle}</td>
              <td>{a.correct}/{a.wrong}/{a.unattempted}</td><td>{a.obtained}/{a.totalMarks}</td><td>{a.percentage}%</td>
              <td><span className={'badge ' + (a.pass ? 'pass' : 'fail')}>{a.pass ? 'PASS' : 'FAIL'}</span></td>
              <td className="noprint"><button className="btn ghost small" onClick={() => openSheet(a)}>Answer Sheet</button></td></tr>))}
          </tbody></table></div>
      )}

      {qperf && (
        <div className="modal-bg" onClick={() => setQperf(null)}>
          <div className="modal wide" onClick={e => e.stopPropagation()}>
            <h2>Question-wise Performance — {qperf.title}</h2>
            {qperf.perf.length === 0 ? <p className="muted">No questions found for this test.</p> : (
              <div className="tablewrap"><table>
                <thead><tr><th>#</th><th>Question</th><th>Correct</th><th>Wrong</th><th>Blank</th><th>Correct %</th></tr></thead>
                <tbody>{qperf.perf.map((p, i) => (
                  <tr key={i}><td>{i + 1}</td><td>{p.q}</td><td>{p.correct}</td><td>{p.wrong}</td><td>{p.blank}</td>
                    <td>{p.total ? Math.round((p.correct / p.total) * 100) : 0}%</td></tr>))}
                </tbody></table></div>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn ghost" onClick={() => setQperf(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div className="modal-bg" onClick={() => setSheet(null)}>
          <div className="modal wide" onClick={e => e.stopPropagation()}>
            <h2>Answer Sheet — {sheet.attempt.testTitle}</h2>
            <p className="muted">{sheet.attempt.studentName} • Roll {sheet.attempt.roll}
              {sheet.attempt.institution ? ' • ' + sheet.attempt.institution : ''}
              {sheet.attempt.reference ? ' • ' + sheet.attempt.reference : ''}</p>
            <p><b>Score: {sheet.attempt.obtained}/{sheet.attempt.totalMarks} ({sheet.attempt.percentage}%)</b>{' '}
              <span className={'badge ' + (sheet.attempt.pass ? 'pass' : 'fail')}>{sheet.attempt.pass ? 'PASS' : 'FAIL'}</span></p>
            <p className="muted">Correct {sheet.attempt.correct} • Wrong {sheet.attempt.wrong} • Blank {sheet.attempt.unattempted}
              {' '}• Time taken {Math.round((sheet.attempt.timeTakenSec || 0) / 60)} min
              {sheet.attempt.tabSwitches ? ' • Tab switches ' + sheet.attempt.tabSwitches : ''}</p>
            {sheet.review.map((r, i) => (
              <div key={i} style={{ marginBottom: 14 }}>
                <div className="qtext">Q{i + 1}. {r.q}</div>
                {r.options.map((o, oi) => (
                  <div key={oi} className={'option ' + (r.correct.includes(oi) ? 'right'
                    : (r.your && r.your.includes(oi) ? 'wrong' : ''))} style={{ cursor: 'default' }}>
                    <span className="letter">{LETTERS[oi]}</span><span>{o}
                      {r.correct.includes(oi) ? ' ✓' : ''}
                      {r.your && r.your.includes(oi) && !r.correct.includes(oi) ? ' ✗ (student answer)' : ''}</span>
                  </div>
                ))}
                {!r.your && <p className="muted">Not attempted.</p>}
                {r.explanation && <p className="muted">Explanation: {r.explanation}</p>}
              </div>
            ))}
            <div className="row noprint">
              <button className="btn green" onClick={() => window.print()}>Print / Save PDF</button>
              <button className="btn ghost" onClick={() => setSheet(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
