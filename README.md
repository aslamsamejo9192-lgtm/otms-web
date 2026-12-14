# OTMS — Online Test Management System

Testmoz-style online tests: admin creates a test, publishes it, shares the
`/test/<token>` link (WhatsApp etc.). Students open the link on any phone,
enter name + roll number (no account), take the timed MCQ test and submit.
Scoring happens server-side (`/api/submit`); answer keys are never sent to
the student browser.

## Backend
Reuses the existing Online Test Portal Firebase project
(`graphic-mode-k5p7n`, named database `ai-studio-examflow-…`) — no new
Firebase project. Because that database's security rules only allow the
existing collections, OTMS data lives in otms-prefixed documents:
- `portalTests/otms-<token>` — test + questions WITHOUT answers
  (`questions: []` so the old portal's student list ignores OTMS tests)
- `portalAttempts/otms-keys-<hmac>` — answer keys (get-only, cannot be listed)
- `attempts/otms-<random>` — scored attempts/results

Admin sign-in is the existing Online Test Portal admin account
(aslamsamejo45@gmail.com, Firebase Auth). Only that account (and the root
admin) can write tests, enforced by the existing Firestore rules.

## Env
- `OTMS_SECRET` (Vercel env var) — HMAC secret used to derive answer-key
  document IDs. Changing it orphans existing keys; do not rotate casually.

## Develop
`npm install && npm run dev` (api/ functions need `vercel dev` or deployment).
