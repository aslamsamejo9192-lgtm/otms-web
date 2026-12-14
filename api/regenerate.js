import { verifyStaff, fsGet, fsCreate, fsPatch, fsDelete, findTest, keysDocId, randomToken, writeAudit, send } from './_lib.js';

// Regenerate a test link: copy test + keys to a new token, disable the old one.
export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  try {
    const { idToken, token } = req.body || {};
    const staff = await verifyStaff(idToken);
    if (!staff) return send(res, 403, { error: 'Admin or teacher sign-in required.' });
    const found = await findTest(token);
    if (!found) return send(res, 404, { error: 'Test not found.' });
    const t = found.test;
    if (staff.role !== 'admin' && t.ownerEmail && t.ownerEmail !== staff.email)
      return send(res, 403, { error: 'This test belongs to another teacher.' });
    const newToken = randomToken(10);
    const keysDoc = await fsGet('portalAttempts/' + keysDocId(token, t.version || 1));
    if (!keysDoc) return send(res, 500, { error: 'Answer keys not found.' });
    await fsCreate('portalAttempts', keysDocId(newToken, 1), {
      otmsKeys: true, token: newToken, version: 1,
      keysJson: keysDoc.keysJson || '[]',
      ...(keysDoc.passwordHash ? { passwordHash: keysDoc.passwordHash } : {}),
      createdAt: new Date().toISOString(),
    });
    const doc = { ...t, token: newToken, version: 1, updatedAt: new Date().toISOString() };
    if (found.home === 'portalTests') await fsPatch('portalTests/otms-' + newToken, doc, idToken);
    else await fsPatch('attempts/otms-test-' + newToken, doc);
    // Invalidate the old link: delete if possible, otherwise disable it.
    let removed = false;
    if (found.home === 'portalTests') removed = await fsDelete('portalTests/otms-' + token, idToken);
    if (!removed) {
      const off = { ...t, published: false, linkEnabled: false, updatedAt: new Date().toISOString() };
      if (found.home === 'portalTests') await fsPatch('portalTests/otms-' + token, off, idToken);
      else await fsPatch('attempts/otms-test-' + token, off);
    }
    await writeAudit(staff.email, 'link.regenerated', (t.title || '') + ' ' + token + ' -> ' + newToken);
    return send(res, 200, { ok: true, token: newToken });
  } catch (e) {
    return send(res, 500, { error: 'Could not regenerate link: ' + e.message });
  }
}
