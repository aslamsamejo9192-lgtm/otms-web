import { verifyStaff, fsGet, fsCreate, fsPatch, fsDelete, qbankKeyDocId, randomToken, writeAudit, send } from './_lib.js';

// Question Bank: question text/options in a listable doc, correct answer in a
// get-only unguessable doc so students can never read bank answer keys.
export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, action } = req.body || {};
    const staff = await verifyStaff(idToken);
    if (!staff) return send(res, 403, { error: 'Admin or teacher sign-in required.' });

    if (action === 'save') {
      const items = Array.isArray(req.body.items) ? req.body.items : [];
      if (!items.length) return send(res, 400, { error: 'No questions to save.' });
      const saved = [];
      for (const q of items) {
        const corr = Array.isArray(q.correct) ? q.correct : [q.correct];
        if (!q.q || !Array.isArray(q.options) || q.options.length < 2 || !corr.length ||
            corr.some(c => c < 0 || c >= q.options.length)) continue;
        const id = q.id || randomToken(12);
        const keyVersion = Date.now().toString(36) + randomToken(4);
        await fsCreate('portalAttempts', qbankKeyDocId(id + ':' + keyVersion), {
          otmsQbankKey: true, qid: id,
          keyJson: JSON.stringify({ correct: corr, explanation: q.explanation || '' }),
          createdAt: new Date().toISOString(),
        });
        const doc = {
          otmsQbank: true, qid: id, ownerEmail: q.ownerEmail || staff.email,
          q: String(q.q), optionsJson: JSON.stringify(q.options),
          type: q.type || (corr.length > 1 ? 'multiple' : 'single'),
          subject: String(q.subject || ''), chapter: String(q.chapter || ''),
          difficulty: String(q.difficulty || 'Moderate'),
          deleted: false, questions: [], keyVersion,
          createdAt: q.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
        };
        if (staff.role === 'admin') await fsPatch('portalTests/otms-qbank-' + id, doc, idToken);
        else await fsPatch('attempts/otms-qbank-' + id, doc);
        saved.push(id);
      }
      await writeAudit(staff.email, 'qbank.saved', saved.length + ' question(s)');
      return send(res, 200, { ok: true, saved });
    }

    if (action === 'keys') {
      const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 300) : [];
      const keys = {};
      for (const it of items) {
        const d = await fsGet('portalAttempts/' + qbankKeyDocId(it.id + ':' + (it.keyVersion || '')));
        if (d && d.keyJson) { try { keys[it.id] = JSON.parse(d.keyJson); } catch (e) { /* skip */ } }
      }
      return send(res, 200, { ok: true, keys });
    }

    if (action === 'delete') {
      const { id, home } = req.body;
      if (!id) return send(res, 400, { error: 'Question id required.' });
      let done = false;
      if (home === 'portalTests' && staff.role === 'admin') done = await fsDelete('portalTests/otms-qbank-' + id, idToken);
      if (!done) {
        // attempts docs cannot be deleted under current rules — soft-delete flag.
        const path = (home === 'portalTests' ? 'portalTests/otms-qbank-' : 'attempts/otms-qbank-') + id;
        const cur = await fsGet(path);
        if (cur) await fsPatch(path, { ...cur, deleted: true, updatedAt: new Date().toISOString() },
          home === 'portalTests' ? idToken : undefined);
      }
      await writeAudit(staff.email, 'qbank.deleted', id);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'Unknown action.' });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
}
