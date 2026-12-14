import { verifyAdmin, fsCreate, fsPatch, fsGet, keysDocId, randomToken, send } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, test, questions } = req.body || {};
    const email = await verifyAdmin(idToken);
    if (!email) return send(res, 403, { error: 'Admin login zaroori hai (aslamsamejo45@gmail.com se sign in karen).' });
    if (!test || !String(test.title || '').trim()) return send(res, 400, { error: 'Test title likhen.' });
    if (!Array.isArray(questions) || !questions.length) return send(res, 400, { error: 'Kam az kam ek question add karen.' });
    for (const q of questions) {
      if (!q.q || !Array.isArray(q.options) || q.options.length < 2 || q.correct < 0 || q.correct >= q.options.length)
        return send(res, 400, { error: 'Ek question adhura hai — question, options aur correct answer check karen.' });
    }
    const token = test.token || randomToken(10);
    let version = 1, createdAt = new Date().toISOString();
    if (test.token) {
      const existing = await fsGet('portalTests/otms-' + token);
      if (existing) { version = (existing.version || 1) + 1; createdAt = existing.createdAt || createdAt; }
    }
    // Answer keys go to a get-only, unlistable doc; students never receive them.
    await fsCreate('portalAttempts', keysDocId(token, version), {
      otmsKeys: true, token, version,
      keysJson: JSON.stringify(questions.map(q => ({ correct: q.correct, explanation: q.explanation || '' }))),
      createdAt: new Date().toISOString(),
    });
    await fsPatch('portalTests/otms-' + token, {
      otms: true, token, version,
      title: String(test.title).trim(), subject: String(test.subject || '').trim(),
      chapter: '', instructions: String(test.instructions || ''),
      durationMin: Math.max(1, Number(test.durationMin) || 30),
      marksPerQ: Number(test.marksPerQ) || 1,
      negative: Number(test.negative) || 0,
      passingPct: Number(test.passingPct) || 50,
      showResult: test.showResult !== false,
      maxAttempts: Math.max(1, Number(test.maxAttempts) || 1),
      published: !!test.published,
      questionCount: questions.length,
      questionsJson: JSON.stringify(questions.map(q => ({ q: q.q, options: q.options }))),
      questions: [], // empty so the old Online Test Portal student list ignores OTMS tests
      createdAt, updatedAt: new Date().toISOString(),
    }, idToken);
    return send(res, 200, { ok: true, token, version });
  } catch (e) {
    return send(res, 500, { error: 'Save nahi hua: ' + e.message });
  }
}
