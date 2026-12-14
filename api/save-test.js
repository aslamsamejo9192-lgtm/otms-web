import { verifyStaff, fsCreate, fsPatch, findTest, keysDocId, randomToken, hashPassword, writeNotif, writeAudit, send } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, test, questions } = req.body || {};
    const staff = await verifyStaff(idToken);
    if (!staff) return send(res, 403, { error: 'Sign in with an admin or teacher account to save tests.' });
    if (!test || !String(test.title || '').trim()) return send(res, 400, { error: 'Enter a test title.' });
    if (!Array.isArray(questions) || !questions.length) return send(res, 400, { error: 'Add at least one question.' });
    for (const q of questions) {
      const corr = Array.isArray(q.correct) ? q.correct : [q.correct];
      if (!q.q || !Array.isArray(q.options) || q.options.length < 2 || !corr.length ||
          corr.some(c => c < 0 || c >= q.options.length))
        return send(res, 400, { error: 'One question is incomplete — check the question, options and correct answer.' });
    }
    const token = test.token || randomToken(10);
    let version = 1, createdAt = new Date().toISOString(), ownerEmail = staff.email, wasPublished = false;
    if (test.token) {
      const found = await findTest(token);
      if (found) {
        if (staff.role !== 'admin' && found.test.ownerEmail && found.test.ownerEmail !== staff.email)
          return send(res, 403, { error: 'This test belongs to another teacher.' });
        version = (found.test.version || 1) + 1;
        createdAt = found.test.createdAt || createdAt;
        ownerEmail = found.test.ownerEmail || staff.email;
        wasPublished = !!found.test.published;
      }
    }
    // Answer keys + test password hash go to a get-only, unlistable doc.
    const keysObj = {
      otmsKeys: true, token, version,
      keysJson: JSON.stringify(questions.map(q => ({
        correct: Array.isArray(q.correct) ? q.correct : [q.correct],
        explanation: q.explanation || '',
      }))),
      createdAt: new Date().toISOString(),
    };
    if (test.password) keysObj.passwordHash = hashPassword(test.password);
    else if (test.keepPassword && test.token) {
      // carry the previous password hash forward
      const { fsGet } = await import('./_lib.js');
      const prev = await fsGet('portalAttempts/' + keysDocId(token, version - 1));
      if (prev && prev.passwordHash) keysObj.passwordHash = prev.passwordHash;
    }
    await fsCreate('portalAttempts', keysDocId(token, version), keysObj);

    const doc = {
      otms: true, otmsTest: true, token, version, ownerEmail,
      title: String(test.title).trim(),
      subject: String(test.subject || '').trim(),
      category: String(test.category || '').trim(),
      chapter: String(test.chapter || '').trim(),
      instructions: String(test.instructions || ''),
      durationMin: Math.max(1, Number(test.durationMin) || 30),
      marksPerQ: Number(test.marksPerQ) || 1,
      negative: Number(test.negative) || 0,
      passingPct: Number(test.passingPct) || 50,
      showResult: test.showResult !== false,
      showAnswers: test.showAnswers !== false,
      showExplanations: test.showExplanations !== false,
      allowReview: test.allowReview !== false,
      allowShare: !!test.allowShare,
      randomizeQuestions: !!test.randomizeQuestions,
      randomizeOptions: !!test.randomizeOptions,
      tabSwitchWarn: !!test.tabSwitchWarn,
      hasPassword: !!(test.password || (test.keepPassword && keysObj.passwordHash)),
      linkEnabled: test.linkEnabled !== false,
      startAt: String(test.startAt || ''), endAt: String(test.endAt || ''),
      linkExpiresAt: String(test.linkExpiresAt || ''),
      maxAttempts: Math.max(1, Number(test.maxAttempts) || 1),
      published: !!test.published,
      questionCount: questions.length,
      questionsJson: JSON.stringify(questions.map(q => ({
        q: q.q, options: q.options,
        type: q.type || (Array.isArray(q.correct) && q.correct.length > 1 ? 'multiple' : 'single'),
        multi: !!(Array.isArray(q.correct) && q.correct.length > 1),
        subject: q.subject || '', chapter: q.chapter || '', difficulty: q.difficulty || '',
      }))),
      questions: [], // empty so the old Online Test Portal student list ignores OTMS tests
      createdAt, updatedAt: new Date().toISOString(),
    };
    // Admin tests live in portalTests (admin-write rules); teacher tests live
    // in attempts because the rules only let the two admin emails write portalTests.
    if (staff.role === 'admin') await fsPatch('portalTests/otms-' + token, doc, idToken);
    else await fsPatch('attempts/otms-test-' + token, doc);
    await writeAudit(staff.email, test.token ? 'test.updated' : 'test.created', doc.title + ' (' + token + ')');
    if (doc.published && !wasPublished)
      await writeNotif(ownerEmail, 'published', 'Test published', doc.title + ' is now live for students.');
    return send(res, 200, { ok: true, token, version });
  } catch (e) {
    return send(res, 500, { error: 'Could not save: ' + e.message });
  }
}
