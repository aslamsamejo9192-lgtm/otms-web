import { verifyStaff, fsGet, findTest, keysDocId, send } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, token, version } = req.body || {};
    const staff = await verifyStaff(idToken);
    if (!staff) return send(res, 403, { error: 'Admin or teacher sign-in required.' });
    const found = await findTest(token);
    if (found && staff.role !== 'admin' && found.test.ownerEmail && found.test.ownerEmail !== staff.email)
      return send(res, 403, { error: 'This test belongs to another teacher.' });
    const doc = await fsGet('portalAttempts/' + keysDocId(token, version || (found && found.test.version) || 1));
    if (!doc) return send(res, 404, { error: 'Answer keys not found.' });
    return send(res, 200, { keys: JSON.parse(doc.keysJson || '[]'), hasPassword: !!doc.passwordHash });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
}
