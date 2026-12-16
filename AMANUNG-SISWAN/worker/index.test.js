import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './index.js';

test('allows preflight requests from configured origins', async () => {
  const response = await worker.fetch(new Request('https://worker.test/send-otp', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:5173' },
  }), { ALLOWED_ORIGINS: 'http://localhost:5173' });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
});

test('rejects origins not on the allowlist', async () => {
  const response = await worker.fetch(new Request('https://worker.test/send-otp', {
    method: 'POST',
    headers: {
      Origin: 'https://untrusted.example',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: 'person@example.com' }),
  }), { ALLOWED_ORIGINS: 'http://localhost:5173' });

  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('returns a clear not-found response for unknown endpoints', async () => {
  const response = await worker.fetch(new Request('https://worker.test/unknown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }), { ALLOWED_ORIGINS: 'http://localhost:5173' });

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Registration endpoint not found.' });
});
