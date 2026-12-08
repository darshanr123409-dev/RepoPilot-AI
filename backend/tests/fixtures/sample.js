import express from 'express';

export class AuthController {
  login(req, res) {
    return res.json({ ok: true });
  }
}

export function verifyToken(token) {
  return Boolean(token && token.length > 5);
}

const app = express();
app.get('/api/status', (_req, res) => res.send('ok'));
