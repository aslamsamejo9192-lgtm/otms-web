import { fsGet, fsCreate, keysDocId, randomToken, send } from './_lib.js';
import { scoreAttempt } from '../lib/scoring.js';
import { FIREBASE_CONFIG, FIRESTORE_DB_ID } from '../lib/config.js';

async function countAttempts(token, roll) {
  const { initializeApp, getApps } = await import('firebase/app');
  const { getFirestore, collection, getDocs } = await import('firebase/firestore');
  const app = getApps()[0] || initializeApp(FIREBASE_CONFIG);
  const db = getFirestore(app, FIRESTORE_DB_ID);
  const snap = await getDocs(collection(db, 'attempts'));
  let n = 0;
  snap.forEach(d => {
    const a = d.data();
    if (a.otms && a.token === token && String(a.roll || '').trim().toLowerCase() === roll) n++;
  });
  return n;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { token, name, roll, institution, answers, timeTakenSec } = req.body || {};
    if (!token || !String(name || '').trim() || !String(roll || '').trim())
      return send(res, 400, { error: 'Naam aur roll number zaroori hai.' });
    const test = await fsGet('portalTests/otms-' + token);
    if (!test || !test.otms) return send(res, 404, { error: 'Ye test link ghalat hai ya test delete ho gaya hai.' });
    if (!test.published) return send(res, 403, { error: 'Ye test abhi publish nahi hai.' });
    const rollNorm = String(roll).trim().toLowerCase();
    const already = await countAttempts(token, rollNorm);
    if (already >= (test.maxAttempts || 1))
      return send(res, 403, { error: 'Is roll number se attempt ho chuka hai. Dobara attempt allowed nahi.' });
    const keysDoc = await fsGet('portalAttempts/' + keysDocId(token, test.version || 1));
    if (!keysDoc) return send(res, 500, { error: 'Test ki answer key nahi mili. Teacher ko batayen.' });
    const questions = JSON.parse(test.questionsJson || '[]');
    const keys = JSON.parse(keysDoc.keysJson || '[]');
    const result = scoreAttempt({
      questions, keys, answers: Array.isArray(answers) ? answers : [],
      marksPerQ: test.marksPerQ || 1, negative: test.negative || 0, passingPct: test.passingPct || 50,
    });
    const attemptId = 'otms-' + randomToken(16);
    await fsCreate('attempts', attemptId, {
      otms: true, token, testTitle: test.title || '', subject: test.subject || '',
      studentName: String(name).trim(), roll: String(roll).trim(), institution: String(institution || ''),
      correct: result.correct, wrong: result.wrong, unattempted: result.unattempted,
      obtained: result.obtained, totalMarks: result.totalMarks, percentage: result.percentage,
      pass: result.pass, timeTakenSec: Number(timeTakenSec) || 0,
      answersJson: JSON.stringify(answers || []),
      submittedAt: new Date().toISOString(),
    });
    const out = { ok: true, attemptId, showResult: !!test.showResult, testTitle: test.title };
    if (test.showResult) Object.assign(out, result);
    return send(res, 200, out);
  } catch (e) {
    return send(res, 500, { error: 'Submit nahi hua: ' + e.message });
  }
}
