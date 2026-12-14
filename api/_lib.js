import crypto from 'crypto';
import { FIREBASE_CONFIG, FIRESTORE_DB_ID } from '../lib/config.js';

export const FS_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/${FIRESTORE_DB_ID}/documents`;
export const ADMIN_EMAILS = ['aslamsamejo45@gmail.com', 'aslamsamejo9192@gmail.com'];

export function keysDocId(token, version) {
  const secret = process.env.OTMS_SECRET || '';
  return 'otms-keys-' + crypto.createHmac('sha256', secret).update(token + ':' + version).digest('hex').slice(0, 40);
}
export function randomToken(n = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(n)).map(b => chars[b % chars.length]).join('');
}
export function fsFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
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
export async function verifyAdmin(idToken) {
  if (!idToken) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_CONFIG.apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const data = await r.json();
  const email = (data.users && data.users[0] && data.users[0].email || '').toLowerCase();
  return ADMIN_EMAILS.includes(email) ? email : null;
}
export function send(res, status, obj) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}
