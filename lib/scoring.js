export function scoreAttempt({ questions, keys, answers, marksPerQ, negative, passingPct }) {
  let correct = 0, wrong = 0, unattempted = 0;
  const review = questions.map((q, i) => {
    const a = answers && answers[i] !== undefined ? answers[i] : null;
    const k = keys[i] || {};
    if (a === null || a === undefined || a === -1) unattempted++;
    else if (Number(a) === Number(k.correct)) correct++;
    else wrong++;
    return { q: q.q, options: q.options, your: a === undefined ? null : a, correct: k.correct, explanation: k.explanation || '' };
  });
  const totalMarks = questions.length * marksPerQ;
  const obtained = Math.round((correct * marksPerQ - wrong * negative) * 100) / 100;
  const percentage = totalMarks ? Math.round((obtained / totalMarks) * 10000) / 100 : 0;
  return { correct, wrong, unattempted, obtained, totalMarks, percentage, pass: percentage >= passingPct, review };
}
