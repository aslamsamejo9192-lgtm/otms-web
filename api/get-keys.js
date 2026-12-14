import { verifyAdmin, fsGet, keysDocId, send } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, token, version } = req.body || {};
    const email = await verifyAdmin(idToken);
    if (!email) return send(res, 403, { error: 'Admin login zaroori hai.' });
    const doc = await fsGet('portalAttempts/' + keysDocId(token, version || 1));
    if (!doc) return send(res, 404, { error: 'Answer keys nahi milen.' });
    return send(res, 200, { keys: JSON.parse(doc.keysJson || '[]') });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
}
