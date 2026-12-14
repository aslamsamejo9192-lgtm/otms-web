// Scoring supports single-correct and multiple-correct questions.
// keys[i].correct may be a number (legacy) or an array of option indexes.
// answers[i] may be a number, an array of numbers, or null.
export function normCorrect(k) {
  if (!k) return [];
  if (Array.isArray(k.correct)) return k.correct.map(Number);
  if (k.correct === undefined || k.correct === null) return [];
  return [Number(k.correct)];
}
export function normAnswer(a) {
  if (a === null || a === undefined || a === -1) return null;
  if (Array.isArray(a)) return a.length ? a.map(Number) : null;
  return [Number(a)];
}
export function scoreAttempt({ questions, keys, answers, marksPerQ, negative, passingPct }) {
  let correct = 0, wrong = 0, unattempted = 0;
  const review = questions.map((q, i) => {
    const yours = normAnswer(answers && answers[i] !== undefined ? answers[i] : null);
    const right = normCorrect(keys[i]);
    if (!yours) unattempted++;
    else if (yours.length === right.length && yours.every(v => right.includes(v))) correct++;
    else wrong++;
    return {
      q: q.q, options: q.options, multi: !!q.multi, type: q.type || 'single',
      your: yours, correct: right, explanation: (keys[i] && keys[i].explanation) || '',
    };
  });
  const totalMarks = Math.round(questions.length * marksPerQ * 100) / 100;
  const obtained = Math.round((correct * marksPerQ - wrong * negative) * 100) / 100;
  const percentage = totalMarks ? Math.round((obtained / totalMarks) * 10000) / 100 : 0;
  return { correct, wrong, unattempted, obtained, totalMarks, percentage, pass: percentage >= passingPct, review };
}
