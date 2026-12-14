import crypto from 'crypto';
import { FIREBASE_CONFIG, FIRESTORE_DB_ID } from '../lib/config.js';

export const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/${FIRESTORE_DB_ID}/documents`;
export const ADMIN_EMAILS = ['aslamsamejo45@gmail.com', 'aslamsamejo9192@gmail.com'];

function hmac(s) {
  const secret = process.env.OTMS_SECRET || '';
  return crypto.createHmac('sha256', secret).update(s).digest('hex').slice(0, 40);
}
export function keysDocId(token, version) { return 'otms-keys-' + hmac(token + ':' + version); }
export function qbankKeyDocId(id) { return 'otms-qbankkey-' + hmac('qbank:' + id); }
export function teacherDocId(email) { return 'otms-teacher-' + String(email).toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
export function hashPassword(pw) { return crypto.createHash('sha256').update('otms:' + String(pw)).digest('hex'); }
export function randomToken(n = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(n)).map(b => chars[b % chars.length]).join('');
}
export function fsFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else if (typeof v === 'number') fields[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    else if (Array.isArray(v)) fields[k] = { arrayValue: { values: [] } };
    else fields[k] = { stringValue: String(v ?? '') };
  }
  return { fields };
}
export function readFields(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('booleanValue' in v) out[k] = v.booleanValue;
    else if ('integerValue' in v) out[k] = parseInt(v.integerValue, 10);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('timestampValue' in v) out[k] = v.timestampValue;
  }
  return out;
}
export async function fsGet(path) {
  const r = await fetch(`${FS_BASE}/${path}?key=${FIREBASE_CONFIG.apiKey}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('firestore-get-' + r.status);
  return readFields(await r.json());
}
export async function fsCreate(collection, docId, obj) {
  const r = await fetch(`${FS_BASE}/${collection}?documentId=${encodeURIComponent(docId)}&key=${FIREBASE_CONFIG.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fsFields(obj)),
  });
  if (!r.ok) throw new Error('firestore-create-' + r.status + ':' + (await r.text()).slice(0, 200));
  return true;
}
export async function fsPatch(path, obj, idToken) {
  const r = await fetch(`${FS_BASE}/${path}?key=${FIREBASE_CONFIG.apiKey}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: 'Bearer ' + idToken } : {}) },
    body: JSON.stringify(fsFields(obj)),
  });
  if (!r.ok) throw new Error('firestore-patch-' + r.status + ':' + (await r.text()).slice(0, 200));
  return true;
}
export async function fsDelete(path, idToken) {
  const r = await fetch(`${FS_BASE}/${path}?key=${FIREBASE_CONFIG.apiKey}`, {
    method: 'DELETE', headers: { ...(idToken ? { Authorization: 'Bearer ' + idToken } : {}) },
  });
  return r.ok;
}
// Find a test doc: admin tests live in portalTests, teacher tests in attempts.
export async function findTest(token) {
  const a = await fsGet('portalTests/otms-' + token);
  if (a && a.otms) return { test: a, home: 'portalTests', docId: 'otms-' + token };
  const b = await fsGet('attempts/otms-test-' + token);
  if (b && b.otmsTest) return { test: b, home: 'attempts', docId: 'otms-test-' + token };
  return null;
}
export async function verifyUser(idToken) {
  if (!idToken) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_CONFIG.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const data = await r.json();
  const email = (data.users && data.users[0] && data.users[0].email || '').toLowerCase();
  return email || null;
}
export async function verifyAdmin(idToken) {
  const email = await verifyUser(idToken);
  return email && ADMIN_EMAILS.includes(email) ? email : null;
}
// Returns { email, role: 'admin'|'teacher' } or null.
export async function verifyStaff(idToken) {
  const email = await verifyUser(idToken);
  if (!email) return null;
  if (ADMIN_EMAILS.includes(email)) return { email, role: 'admin' };
  const t = await fsGet('portalTests/' + teacherDocId(email));
  if (t && t.otmsTeacher && t.active !== false) return { email, role: 'teacher' };
  return null;
}
export async function writeNotif(ownerEmail, type, title, body) {
  try {
    await fsCreate('attempts', 'otms-notif-' + randomToken(14), {
      otmsNotif: true, ownerEmail: ownerEmail || '', type, title, body,
      readByJson: '[]', createdAt: new Date().toISOString(),
    });
  } catch (e) { /* notifications are best-effort */ }
}
export async function writeAudit(actorEmail, action, detail) {
  try {
    await fsCreate('attempts', 'otms-audit-' + randomToken(14), {
      otmsAudit: true, actorEmail: actorEmail || '', action, detail: detail || '',
      createdAt: new Date().toISOString(),
    });
  } catch (e) { /* audit is best-effort */ }
}
export function send(res, status, obj) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}
