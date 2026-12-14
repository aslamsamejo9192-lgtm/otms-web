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
  if (!rows.length) return { questions: [], errors: ['CSV khali hai'] };
  const head = rows[0].map(h => String(h).trim().toLowerCase());
  const idx = name => head.indexOf(name.toLowerCase());
  const qi = idx('question'), ai = idx('optionA'), bi = idx('optionB'), ci = idx('optionC'),
        di = idx('optionD'), ei = idx('optionE'), ki = idx('correctAnswer'), xi = idx('explanation');
  if (qi < 0 || ai < 0 || bi < 0 || ki < 0) {
    return { questions: [], errors: ['CSV header ghalat hai. Columns: subject,chapter,topic,question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,difficulty,source'] };
  }
  const questions = [], errors = [];
  rows.slice(1).forEach((r, n) => {
    const q = String(r[qi] || '').trim();
    const options = [ai, bi, ci, di, ei].map(i => (i >= 0 ? String(r[i] || '').trim() : '')).filter(Boolean);
    const raw = String(r[ki] || '').trim();
    let correct = -1;
    if (/^[A-Ea-e]$/.test(raw)) correct = raw.toUpperCase().charCodeAt(0) - 65;
    else if (/^\d+$/.test(raw)) correct = parseInt(raw, 10) - 1;
    else correct = options.findIndex(o => o.toLowerCase() === raw.toLowerCase());
    if (!q || options.length < 2 || correct < 0 || correct >= options.length) {
      errors.push('Row ' + (n + 2) + ' skip: question/options/answer theek nahi');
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
