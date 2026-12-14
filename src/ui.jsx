import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];
export const testLink = token => window.location.origin + '/test/' + token;
export const fmtDate = iso => iso ? new Date(iso).toLocaleString() : '—';
export const fmtDay = iso => iso ? new Date(iso).toLocaleDateString() : '—';

export async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Server error (' + r.status + ')');
  return data;
}

export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function StatusBadge({ t }) {
  const now = Date.now();
  let label = 'Draft', cls = 'draft';
  if (t.published) {
    if (t.linkEnabled === false) { label = 'Link Disabled'; cls = 'fail'; }
    else if (t.linkExpiresAt && now > Date.parse(t.linkExpiresAt)) { label = 'Link Expired'; cls = 'fail'; }
    else if (t.endAt && now > Date.parse(t.endAt)) { label = 'Expired'; cls = 'fail'; }
    else if (t.startAt && now < Date.parse(t.startAt)) { label = 'Scheduled'; cls = 'draft'; }
    else { label = 'Active'; cls = 'pub'; }
  }
  return <span className={'badge ' + cls}>{label}</span>;
}

export function BarChart({ title, data, color }) {
  const max = Math.max(1, ...data.map(d => d.value));
  return (
    <div className="card chartcard">
      <h2>{title}</h2>
      {data.every(d => !d.value) ? <p className="muted">No data yet.</p> : (
        <div className="barchart">
          {data.map((d, i) => (
            <div key={i} className="barcol" title={d.label + ': ' + d.value}>
              <div className="barval">{d.value || ''}</div>
              <div className="bar" style={{ height: Math.max(2, (d.value / max) * 110) + 'px', background: color || '#0b5ed7' }} />
              <div className="barlabel">{d.label}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function QrModal({ link, title, onClose }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    if (canvasRef.current) QRCode.toCanvas(canvasRef.current, link, { width: 260, margin: 2 }).catch(() => {});
  }, [link]);
  function save() {
    const a = document.createElement('a');
    a.href = canvasRef.current.toDataURL('image/png');
    a.download = 'otms-test-qr.png'; a.click();
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal center" onClick={e => e.stopPropagation()}>
        <h2>{title}</h2>
        <canvas ref={canvasRef} style={{ maxWidth: '100%' }} />
        <p className="muted" style={{ wordBreak: 'break-all' }}>{link}</p>
        <div className="row">
          <button className="btn green" onClick={save}>Download QR Code</button>
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export function friendlyAuth(err) {
  const c = (err && err.code) || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password')) return 'incorrect password.';
  if (c.includes('user-not-found')) return 'this email is not registered.';
  if (c.includes('email-already-in-use')) return 'this email already has an account. The teacher can sign in with the existing password, or use Forgot Password.';
  if (c.includes('weak-password')) return 'password is too weak (at least 6 characters).';
  if (c.includes('too-many-requests')) return 'too many attempts, please wait a while and try again.';
  if (c.includes('invalid-email')) return 'invalid email address.';
  return c || (err && err.message) || 'unknown error';
}
