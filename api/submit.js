import { fsGet, fsCreate, findTest, keysDocId, randomToken, hashPassword, writeNotif, send } from './_lib.js';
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
    const { token, name, roll, institution, answers, timeTakenSec, password, tabSwitches } = req.body || {};
    if (!token || !String(name || '').trim() || !String(roll || '').trim())
      return send(res, 400, { error: 'Name and roll number are required.' });
    const found = await findTest(token);
    if (!found) return send(res, 404, { error: 'This test link is invalid or the test was deleted.' });
    const test = found.test;
    if (!test.published) return send(res, 403, { error: 'This test is not published yet.' });
    if (test.linkEnabled === false) return send(res, 403, { error: 'This test link has been disabled by the teacher.' });
    const now = Date.now();
    if (test.startAt && now < Date.parse(test.startAt))
      return send(res, 403, { error: 'This test has not started yet. It opens at ' + new Date(test.startAt).toLocaleString() + '.' });
    if (test.endAt && now > Date.parse(test.endAt))
      return send(res, 403, { error: 'This test has ended. Submissions are closed.' });
    if (test.linkExpiresAt && now > Date.parse(test.linkExpiresAt))
      return send(res, 403, { error: 'This test link has expired.' });
    const keysDoc = await fsGet('portalAttempts/' + keysDocId(token, test.version || 1));
    if (!keysDoc) return send(res, 500, { error: 'Answer key not found. Please tell your teacher.' });
    if (test.hasPassword && keysDoc.passwordHash !== hashPassword(password || ''))
      return send(res, 403, { error: 'Incorrect test password.' });
    const rollNorm = String(roll).trim().toLowerCase();
    const already = await countAttempts(token, rollNorm);
    if (already >= (test.maxAttempts || 1))
      return send(res, 403, { error: 'This roll number has already attempted the test. Another attempt is not allowed.' });
    const questions = JSON.parse(test.questionsJson || '[]');
    const keys = JSON.parse(keysDoc.keysJson || '[]');
    const result = scoreAttempt({
      questions, keys, answers: Array.isArray(answers) ? answers : [],
      marksPerQ: test.marksPerQ || 1, negative: test.negative || 0, passingPct: test.passingPct || 50,
    });
    const attemptId = 'otms-' + randomToken(16);
    const reference = 'OTMS-' + randomToken(8).toUpperCase();
    await fsCreate('attempts', attemptId, {
      otms: true, token, testTitle: test.title || '', subject: test.subject || '',
      category: test.category || '', ownerEmail: test.ownerEmail || '',
      studentName: String(name).trim(), roll: String(roll).trim(), institution: String(institution || ''),
      correct: result.correct, wrong: result.wrong, unattempted: result.unattempted,
      obtained: result.obtained, totalMarks: result.totalMarks, percentage: result.percentage,
      pass: result.pass, timeTakenSec: Number(timeTakenSec) || 0,
      tabSwitches: Number(tabSwitches) || 0, reference,
      answersJson: JSON.stringify(answers || []),
      submittedAt: new Date().toISOString(),
    });
    await writeNotif(test.ownerEmail || '', 'submission', 'New submission',
      String(name).trim() + ' (Roll ' + String(roll).trim() + ') submitted ' + (test.title || 'a test') + ' — ' + result.percentage + '%.');
    const out = {
      ok: true, attemptId, reference, showResult: !!test.showResult, testTitle: test.title,
      allowShare: !!test.allowShare, allowReview: test.allowReview !== false,
    };
    if (test.showResult) {
      const { review, ...rest } = result;
      Object.assign(out, rest);
      if (out.allowReview) {
        out.review = review.map(r => ({
          ...r,
          correct: test.showAnswers === false ? [] : r.correct,
          explanation: test.showExplanations === false ? '' : r.explanation,
        }));
        out.showAnswers = test.showAnswers !== false;
      }
    }
    return send(res, 200, out);
  } catch (e) {
    return send(res, 500, { error: 'Submission failed: ' + e.message });
  }
}
