import { fsGet, findTest, keysDocId, hashPassword, send } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { token, password } = req.body || {};
    const found = await findTest(token);
    if (!found) return send(res, 404, { error: 'This test link is invalid or the test was deleted.' });
    if (!found.test.hasPassword) return send(res, 200, { ok: true });
    const keysDoc = await fsGet('portalAttempts/' + keysDocId(token, found.test.version || 1));
    if (!keysDoc || keysDoc.passwordHash !== hashPassword(password || ''))
      return send(res, 403, { error: 'Incorrect test password. Ask your teacher for the correct password.' });
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
}
