/**
 * Minimal Express server that accepts outbound UR webhooks.
 * Verifies HMAC-SHA256 signature from header X-UR-Signature.
 *
 * Run: npm install express && node server.js
 */
const crypto = require('crypto');
const express = require('express');

const app = express();
const WEBHOOK_SECRET = process.env.UR_WEBHOOK_SECRET || 'replace-with-platform-webhook-secret';

app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  }),
);

function sign(secret, rawBody) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

app.post('/ur-webhook', (req, res) => {
  const sig = req.header('x-ur-signature');
  const event = req.header('x-ur-event');
  if (!sig || !req.rawBody) return res.status(400).send('missing signature');

  const expected = sign(WEBHOOK_SECRET, req.rawBody);
  const ok = crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig, 'hex'));

  if (!ok) return res.status(401).send('invalid signature');

  console.log(`[UR Webhook] ${event}`, req.body);
  res.json({ received: true });
});

app.listen(4010, () => {
  console.log('Webhook consumer listening on http://localhost:4010/ur-webhook');
});
