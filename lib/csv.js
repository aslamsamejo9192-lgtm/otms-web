// Parse CSV text into rows of strings (handles quoted commas/newlines).
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', inQ = false;
  const s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

// His 13-column format: subject,chapter,topic,question,optionA..optionE,correctAnswer,explanation,difficulty,source
export function questionsFromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { questions: [], errors: ['The CSV file is empty'] };
  const head = rows[0].map(h => String(h).trim().toLowerCase());
  const idx = name => head.indexOf(name.toLowerCase());
  const qi = idx('question'), ai = idx('optionA'), bi = idx('optionB'), ci = idx('optionC'),
        di = idx('optionD'), ei = idx('optionE'), ki = idx('correctAnswer'), xi = idx('explanation');
  if (qi < 0 || ai < 0 || bi < 0 || ki < 0) {
    return { questions: [], errors: ['CSV header is incorrect. Columns: subject,chapter,topic,question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,difficulty,source'] };
  }
  const questions = [], errors = [];
  rows.slice(1).forEach((r, n) => {
    const q = String(r[qi] || '').trim();
    const options = [ai, bi, ci, di, ei].map(i => (i >= 0 ? String(r[i] || '').trim() : '')).filter(Boolean);
    const raw = String(r[ki] || '').trim();
    let correct = -1;
    if (/^[A-Ea-e]$/.test(raw)) correct = raw.toUpperCase().charCodeAt(0) - 65;
    else if (/^[\sA-Ea-e,;\/]+$/.test(raw) && /[A-Ea-e]/.test(raw)) correct = raw.toUpperCase().match(/[A-E]/)[0].charCodeAt(0) - 65;
    else if (/^\d+$/.test(raw)) correct = parseInt(raw, 10) - 1;
    else correct = options.findIndex(o => o.toLowerCase() === raw.toLowerCase());
    if (!q || options.length < 2 || correct < 0 || correct >= options.length) {
      errors.push('Row ' + (n + 2) + ' skipped: question, options or answer is not valid');
      return;
    }
    questions.push({ q, options, correct, explanation: xi >= 0 ? String(r[xi] || '').trim() : '' });
  });
  return { questions, errors };
}

export function toCsv(rows) {
  return rows.map(r => r.map(c => {
    const v = String(c ?? '');
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\n');
}

// Extended import: also reads subject/chapter/difficulty and multi-correct
// answers written like "A,C" in the correctAnswer column.
export function questionsFromCsvFull(text) {
  const base = questionsFromCsv(text);
  const rows = parseCsv(text);
  if (!rows.length) return base;
  const head = rows[0].map(h => String(h).trim().toLowerCase());
  const idx = name => head.indexOf(name.toLowerCase());
  const si = idx('subject'), ci = idx('chapter'), di = idx('difficulty'), ki = idx('correctAnswer');
  // Re-walk rows to attach metadata + multi answers in the same order base kept them.
  const kept = [];
  rows.slice(1).forEach(r => {
    const q = String(r[idx('question')] || '').trim();
    if (!q) return;
    kept.push(r);
  });
  let qi = 0;
  const questions = base.questions.map(q => {
    // find matching source row by question text (first unused)
    let row = null;
    for (let i = qi; i < kept.length; i++) {
      if (String(kept[i][idx('question')] || '').trim() === q.q) { row = kept[i]; qi = i + 1; break; }
    }
    const out = { ...q, correct: [q.correct], type: 'single', subject: '', chapter: '', difficulty: 'Moderate' };
    if (row) {
      if (si >= 0) out.subject = String(row[si] || '').trim();
      if (ci >= 0) out.chapter = String(row[ci] || '').trim();
      if (di >= 0 && String(row[di] || '').trim()) out.difficulty = String(row[di]).trim();
      const raw = ki >= 0 ? String(row[ki] || '').trim() : '';
      const letters = raw.toUpperCase().match(/[A-E]/g);
      if (letters && letters.length > 1 && /^[\sA-Ea-e,;\/]+$/.test(raw)) {
        const arr = [...new Set(letters.map(l => l.charCodeAt(0) - 65))].filter(n => n < q.options.length);
        if (arr.length > 1) { out.correct = arr; out.type = 'multiple'; }
      }
    }
    return out;
  });
  return { questions, errors: base.errors };
}
