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

test('scan-id says when DeepIDV is not configured', async () => {
  const response = await worker.fetch(new Request('https://worker.test/scan-id', {
    method: 'POST',
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: 'aGVsbG8=' }),
  }), { ALLOWED_ORIGINS: 'http://localhost:5173' });

  assert.equal(response.status, 503);
});

test('scan-id forwards the photo to DeepIDV and returns only the needed fields', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({
      documentType: 'national_id', fullName: 'DELA CRUZ, JUAN SANTOS', firstName: 'JUAN', lastName: 'DELA CRUZ',
      dateOfBirth: '1990-04-12', address: 'SAN FERNANDO, PAMPANGA', documentNumber: 'SECRET-123', confidence: 0.95,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const db = { prepare: () => ({ bind: () => ({ first: async () => ({ scan_count: 1 }) }) }) };
  try {
    const response = await worker.fetch(new Request('https://worker.test/scan-id', {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: 'data:image/jpeg;base64,aGVsbG8=', documentType: 'national_id' }),
    }), { ALLOWED_ORIGINS: 'http://localhost:5173', DEEPIDV_API_KEY: 'test-key', OTP_HASH_SECRET: 'secret', OTP_DB: db });

    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.firstName, 'JUAN');
    assert.equal(result.documentNumber, undefined);
    assert.equal(calls[0].url, 'https://api.deepidv.com/v1/document/scan');
    assert.equal(calls[0].init.headers['x-api-key'], 'test-key');
    assert.deepEqual(JSON.parse(calls[0].init.body), { image: 'aGVsbG8=', documentType: 'national_id' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('scan-id stops after the hourly limit', async () => {
  const db = { prepare: () => ({ bind: () => ({ first: async () => ({ scan_count: 11 }) }) }) };
  const response = await worker.fetch(new Request('https://worker.test/scan-id', {
    method: 'POST',
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: 'aGVsbG8=' }),
  }), { ALLOWED_ORIGINS: 'http://localhost:5173', DEEPIDV_API_KEY: 'test-key', OTP_HASH_SECRET: 'secret', OTP_DB: db });

  assert.equal(response.status, 429);
});
