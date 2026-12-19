const encoder = new TextEncoder();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const otpLifetimeMs = 10 * 60 * 1000;
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const tokenAudience = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class RemoteApiError extends Error {
  constructor(service, status, code) {
    super(`${service} request failed (${status}).`);
    this.service = service;
    this.status = status;
    this.code = code;
  }
}

let cachedAccessToken = '';
let accessTokenExpiresAt = 0;
let cachedPrivateKey;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
    if (origin && !allowedOrigins.includes(origin)) {
      return jsonResponse({ error: 'This website is not allowed to use the registration service.' }, 403);
    }

    const corsHeaders = origin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    } : {};

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      const url = new URL(request.url);
      if (request.method !== 'POST') throw new HttpError(405, 'Use POST for this request.');
      if (url.pathname === '/scan-id') {
        // ID photos are far bigger than registration data, so this route reads its own body.
        const scanBody = await readJsonBody(request, idScanMaxBodyBytes);
        return jsonResponse(await scanIdWithDeepIdv(request, env, scanBody), 200, corsHeaders);
      }
      if (url.pathname !== '/send-otp' && url.pathname !== '/register') {
        throw new HttpError(404, 'Registration endpoint not found.');
      }

      const body = await readJsonBody(request);
      const result = url.pathname === '/send-otp'
        ? await sendOtp(request, env, body)
        : await registerWithOtp(env, body);
      return jsonResponse(result, 200, corsHeaders);
    } catch (error) {
      if (error instanceof HttpError) return jsonResponse({ error: error.message }, error.status, corsHeaders);
      if (error instanceof RemoteApiError) {
        console.error(`${error.service} request failed with status ${error.status}.`);
        return jsonResponse({ error: publicRemoteError(error) }, 502, corsHeaders);
      }
      console.error('Registration Worker request failed.', error);
      return jsonResponse({ error: 'The registration service could not complete the request. Please try again.' }, 500, corsHeaders);
    }
  },
};

function jsonResponse(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

async function readJsonBody(request, maxBytes = 16 * 1024) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > maxBytes) throw new HttpError(413, 'Request is too large.');
  if (!request.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    throw new HttpError(415, 'Send registration data as JSON.');
  }

  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Request is too large.');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Request data is not valid JSON.');
  }
}

function requireConfig(env) {
  const required = [
    'BREVO_API_KEY',
    'FIREBASE_API_KEY',
    'FIREBASE_PROJECT_ID',
    'FIREBASE_SERVICE_ACCOUNT_JSON',
    'OTP_FROM_EMAIL',
    'OTP_HASH_SECRET',
    'OTP_DB',
  ];
  const missing = required.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing Worker configuration: ${missing.join(', ')}`);
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validateEmail(value) {
  const email = normalizeEmail(value);
  if (!emailPattern.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
  return email;
}

function requiredText(value, field, maxLength = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `Please provide a valid ${field}.`);
  }
  return value.trim();
}

function validateRegistration(data) {
  const email = validateEmail(data.email);
  const password = typeof data.password === 'string' ? data.password : '';
  const code = typeof data.code === 'string' ? data.code.trim() : '';
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the six-digit email code.');
  if (password.length < 6 || password.length > 128) {
    throw new HttpError(400, 'Password must be between 6 and 128 characters.');
  }

  const birthdate = requiredText(data.birthdate, 'birthdate', 10);
  const parsedBirthdate = new Date(`${birthdate}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)
    || Number.isNaN(parsedBirthdate.getTime())
    || parsedBirthdate.toISOString().slice(0, 10) !== birthdate) {
    throw new HttpError(400, 'Enter a valid birthdate.');
  }

  const today = new Date();
  let age = today.getUTCFullYear() - parsedBirthdate.getUTCFullYear();
  if (today.getUTCMonth() < parsedBirthdate.getUTCMonth()
    || (today.getUTCMonth() === parsedBirthdate.getUTCMonth()
      && today.getUTCDate() < parsedBirthdate.getUTCDate())) age -= 1;
  if (age < 13 || age > 120) {
    throw new HttpError(400, 'You must be between 13 and 120 years old to register.');
  }

  return {
    email,
    code,
    password,
    profile: {
      first_name: requiredText(data.firstName, 'first name'),
      middle_name: typeof data.middleName === 'string' ? data.middleName.trim().slice(0, 100) : '',
      last_name: requiredText(data.lastName, 'last name'),
      name_extension: typeof data.nameExtension === 'string' ? data.nameExtension.trim().slice(0, 30) : '',
      birthdate,
      municipality: requiredText(data.municipality, 'municipality'),
      barangay: requiredText(data.barangay, 'barangay'),
    },
  };
}

function generateOtp() {
  const range = 0x100000000;
  const max = Math.floor(range / 1000000) * 1000000;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= max);
  return String(value[0] % 1000000).padStart(6, '0');
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function safeEqual(first, second) {
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}

async function sendOtp(request, env, data) {
  requireConfig(env);
  const email = validateEmail(data.email);
  const now = Date.now();
  const emailHash = await hmacHex(env.OTP_HASH_SECRET, `email:${email}`);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipHash = await hmacHex(env.OTP_HASH_SECRET, `ip:${ip}`);
  const emailLimit = await env.OTP_DB.prepare(`
    INSERT INTO otp_email_limits (email_hash, window_start, send_count, last_sent_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(email_hash) DO UPDATE SET
      window_start = CASE
        WHEN excluded.last_sent_at - otp_email_limits.window_start >= 3600000 THEN excluded.last_sent_at
        ELSE otp_email_limits.window_start
      END,
      send_count = CASE
        WHEN excluded.last_sent_at - otp_email_limits.window_start >= 3600000 THEN 1
        ELSE otp_email_limits.send_count + 1
      END,
      last_sent_at = excluded.last_sent_at
    WHERE excluded.last_sent_at - otp_email_limits.last_sent_at >= 60000
      AND (excluded.last_sent_at - otp_email_limits.window_start >= 3600000 OR otp_email_limits.send_count < 5)
    RETURNING send_count
  `).bind(emailHash, now, now).first();
  if (!emailLimit) throw new HttpError(429, 'Too many codes requested. Wait one minute or try again in an hour.');

  const ipLimit = await env.OTP_DB.prepare(`
    INSERT INTO otp_ip_limits (ip_hash, window_start, send_count, last_sent_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_start = CASE
        WHEN excluded.last_sent_at - otp_ip_limits.window_start >= 3600000 THEN excluded.last_sent_at
        ELSE otp_ip_limits.window_start
      END,
      send_count = CASE
        WHEN excluded.last_sent_at - otp_ip_limits.window_start >= 3600000 THEN 1
        ELSE otp_ip_limits.send_count + 1
      END,
      last_sent_at = excluded.last_sent_at
    WHERE excluded.last_sent_at - otp_ip_limits.window_start >= 3600000 OR otp_ip_limits.send_count < 10
    RETURNING send_count
  `).bind(ipHash, now, now).first();
  if (!ipLimit) throw new HttpError(429, 'Too many verification requests from this connection. Try again in an hour.');

  const { accessToken } = await getServiceAccountContext(env);
  await ensureEmailIsAvailable(env, email, accessToken);

  const code = generateOtp();
  const codeHash = await hmacHex(env.OTP_HASH_SECRET, `${email}:${code}`);
  await env.OTP_DB.prepare(`
    INSERT INTO registration_otps (email_hash, code_hash, expires_at, attempts, consumed)
    VALUES (?, ?, ?, 0, 0)
    ON CONFLICT(email_hash) DO UPDATE SET
      code_hash = excluded.code_hash,
      expires_at = excluded.expires_at,
      attempts = 0,
      consumed = 0
  `).bind(emailHash, codeHash, now + otpLifetimeMs).run();

  try {
    await sendBrevoEmail(env, email, code);
  } catch (error) {
    await env.OTP_DB.prepare('UPDATE registration_otps SET consumed = 1 WHERE email_hash = ? AND code_hash = ?')
      .bind(emailHash, codeHash).run();
    throw error;
  }

  await env.OTP_DB.batch([
    env.OTP_DB.prepare('DELETE FROM registration_otps WHERE expires_at < ?').bind(now - dayMs),
    env.OTP_DB.prepare('DELETE FROM otp_email_limits WHERE window_start < ?').bind(now - dayMs),
    env.OTP_DB.prepare('DELETE FROM otp_ip_limits WHERE window_start < ?').bind(now - dayMs),
  ]);
  return { sent: true };
}

async function sendBrevoEmail(env, email, code) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Amanung Siswan', email: env.OTP_FROM_EMAIL },
      to: [{ email }],
      subject: 'Your Amanung Siswan verification code',
      textContent: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
      htmlContent: `<p>Your Amanung Siswan verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes.</p><p>If you did not request this code, you can ignore this email.</p>`,
    }),
  });

  if (!response.ok) {
    console.error('Brevo rejected OTP email with status', response.status);
    throw new HttpError(502, 'Brevo could not send the code. Check the API key and verify the sender address.');
  }
}

async function ensureEmailIsAvailable(env, email, accessToken) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: [email], targetProjectId: env.FIREBASE_PROJECT_ID }),
    },
  );
  let result;
  try {
    result = await parseRemoteResponse(response, 'Firebase Authentication');
  } catch (error) {
    if (error instanceof RemoteApiError && error.code.includes('EMAIL_NOT_FOUND')) return;
    throw error;
  }
  if (result.users?.length) throw new HttpError(409, 'An account with this email already exists.');
}

async function registerWithOtp(env, data) {
  requireConfig(env);
  const registration = validateRegistration(data);
  const emailHash = await hmacHex(env.OTP_HASH_SECRET, `email:${registration.email}`);
  await verifyAndConsumeOtp(env, emailHash, registration.email, registration.code);
  const { serviceAccount, accessToken } = await getServiceAccountContext(env);

  let userId = '';
  let profileCreated = false;
  try {
    userId = await createVerifiedFirebaseUser(env, registration, accessToken);
    const profile = {
      ...registration.profile,
      user_id: userId,
      email: registration.email,
      role: 'Contributor',
      current_streak: 1,
      total_points: 50,
      pet_name: 'Taliling (Chick)',
      pet_type: 'bird',
      created_at: new Date().toISOString(),
    };
    await createFirestoreProfile(env, profile, accessToken);
    profileCreated = true;
    return { customToken: await createCustomToken(serviceAccount, userId) };
  } catch (error) {
    if (userId) {
      if (profileCreated) await deleteFirestoreProfile(env, userId, accessToken);
      await deleteFirebaseUser(env, userId, accessToken);
    }
    if (error instanceof RemoteApiError && error.code === 'EMAIL_EXISTS') {
      throw new HttpError(409, 'An account with this email already exists.');
    }
    throw error;
  }
}

async function verifyAndConsumeOtp(env, emailHash, email, code) {
  const row = await env.OTP_DB.prepare(`
    SELECT code_hash, expires_at, attempts, consumed
    FROM registration_otps WHERE email_hash = ?
  `).bind(emailHash).first();
  if (!row || row.consumed || !row.code_hash) {
    throw new HttpError(412, 'Request a new verification code first.');
  }
  if (row.expires_at < Date.now()) throw new HttpError(410, 'That code has expired. Request a new one.');
  if (row.attempts >= 5) throw new HttpError(429, 'Too many incorrect attempts. Request a new code.');

  const submittedHash = await hmacHex(env.OTP_HASH_SECRET, `${email}:${code}`);
  if (!safeEqual(row.code_hash, submittedHash)) {
    await env.OTP_DB.prepare(`
      UPDATE registration_otps SET attempts = attempts + 1
      WHERE email_hash = ? AND consumed = 0 AND attempts < 5
    `).bind(emailHash).run();
    throw new HttpError(403, 'That verification code is incorrect.');
  }

  const consumed = await env.OTP_DB.prepare(`
    UPDATE registration_otps SET consumed = 1
    WHERE email_hash = ? AND code_hash = ? AND consumed = 0 AND expires_at >= ? AND attempts < 5
  `).bind(emailHash, row.code_hash, Date.now()).run();
  if (consumed.meta.changes !== 1) throw new HttpError(412, 'That code was already used. Request a new one.');
}

async function createVerifiedFirebaseUser(env, registration, accessToken) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetProjectId: env.FIREBASE_PROJECT_ID,
        email: registration.email,
        password: registration.password,
        displayName: `${registration.profile.first_name} ${registration.profile.last_name}`,
        emailVerified: true,
        returnSecureToken: true,
      }),
    },
  );
  const result = await parseRemoteResponse(response, 'Firebase Authentication');
  if (!result.localId) throw new Error('Firebase Authentication did not return a user ID.');
  return result.localId;
}

async function createFirestoreProfile(env, profile, accessToken) {
  const fields = {};
  for (const [key, value] of Object.entries(profile)) {
    if (key === 'created_at') {
      fields[key] = { timestampValue: value };
    } else if (typeof value === 'number') {
      fields[key] = { integerValue: String(value) };
    } else {
      fields[key] = { stringValue: value };
    }
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/users?documentId=${encodeURIComponent(profile.user_id)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  await parseRemoteResponse(response, 'Firestore');
}

async function deleteFirebaseUser(env, userId, accessToken) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId: userId, targetProjectId: env.FIREBASE_PROJECT_ID }),
    },
  );
  if (!response.ok) console.error('Firebase Authentication rollback failed with status', response.status);
}

async function deleteFirestoreProfile(env, userId, accessToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/users/${encodeURIComponent(userId)}`;
  const response = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) console.error('Firestore profile rollback failed with status', response.status);
}

async function getServiceAccountContext(env) {
  requireConfig(env);
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
  }

  if (cachedAccessToken && accessTokenExpiresAt > Date.now() + 60_000) {
    return { serviceAccount, accessToken: cachedAccessToken };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const assertion = await signJwt(serviceAccount, {
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  });
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const tokenResult = await parseRemoteResponse(response, 'Google OAuth');
  cachedAccessToken = tokenResult.access_token;
  accessTokenExpiresAt = Date.now() + Number(tokenResult.expires_in) * 1000;
  return { serviceAccount, accessToken: cachedAccessToken };
}

async function signJwt(serviceAccount, claims) {
  const privateKey = await importPrivateKey(serviceAccount.private_key);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify(claims));
  const unsignedToken = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    encoder.encode(unsignedToken),
  );
  return `${unsignedToken}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function createCustomToken(serviceAccount, userId) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return signJwt(serviceAccount, {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: tokenAudience,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
    uid: userId,
  });
}

async function importPrivateKey(pem) {
  if (cachedPrivateKey) return cachedPrivateKey;
  const base64 = pem.replace(/\\n/g, '\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  cachedPrivateKey = await crypto.subtle.importKey(
    'pkcs8',
    bytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return cachedPrivateKey;
}

function base64UrlEncode(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function parseRemoteResponse(response, service) {
  let result;
  try {
    result = await response.json();
  } catch {
    throw new RemoteApiError(service, response.status, 'INVALID_RESPONSE');
  }
  if (!response.ok) {
    throw new RemoteApiError(service, response.status, result?.error?.message || 'UNKNOWN');
  }
  return result;
}

function publicRemoteError(error) {
  if (error.code.includes('EMAIL_EXISTS')) return 'An account with this email already exists.';
  if (error.code.includes('WEAK_PASSWORD')) return 'Password must be at least 6 characters.';
  if (error.code.includes('INVALID_EMAIL')) return 'Enter a valid email address.';
  if (error.service === 'Firestore') return 'The account could not be saved to Firestore. Check the Worker service-account permissions.';
  return 'The registration service could not connect to Firebase. Check its Worker configuration and try again.';
}

// ---------- ID scanning through DeepIDV ----------
// The browser sends one ID photo; this Worker forwards it to DeepIDV with the secret API key
// and returns only the fields the registration form needs. Every scan is billed by DeepIDV,
// so each IP address may scan at most idScanHourlyLimit times an hour.

const idScanMaxBodyBytes = 6 * 1024 * 1024;
const idScanHourlyLimit = 10;
const deepIdvScanUrl = 'https://api.deepidv.com/v1/document/scan';
const deepIdvDocumentTypes = new Set(['passport', 'drivers_license', 'national_id', 'auto']);

async function scanIdWithDeepIdv(request, env, body) {
  if (!env.DEEPIDV_API_KEY || !env.OTP_DB || !env.OTP_HASH_SECRET) {
    throw new HttpError(503, 'ID scanning is not set up on the server yet.');
  }

  const image = typeof body.image === 'string' ? body.image.replace(/^data:image\/[a-z+]+;base64,/i, '') : '';
  if (!image || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(image)) throw new HttpError(400, 'Send the ID photo as a base64 image.');
  const documentType = deepIdvDocumentTypes.has(body.documentType) ? body.documentType : 'auto';

  await limitIdScans(request, env);

  const response = await fetch(deepIdvScanUrl, {
    method: 'POST',
    headers: { 'x-api-key': env.DEEPIDV_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image, documentType }),
  });
  let result = {};
  try {
    result = await response.json();
  } catch {
    result = {};
  }

  if (!response.ok) {
    console.error(`DeepIDV scan failed with status ${response.status}.`);
    if (response.status === 402) throw new HttpError(503, 'ID scanning credits have run out. Enter your details manually.');
    if (response.status === 429) throw new HttpError(429, 'The ID scanner is busy. Wait a moment and try again.');
    if (response.status === 400) throw new HttpError(422, 'The ID could not be read. Try a clearer, well-lit photo.');
    throw new HttpError(502, 'The ID scanning service is not available right now.');
  }

  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 200) : '');
  return {
    documentType: text(result.documentType),
    fullName: text(result.fullName),
    firstName: text(result.firstName),
    lastName: text(result.lastName),
    dateOfBirth: text(result.dateOfBirth),
    address: text(result.address),
    confidence: typeof result.confidence === 'number' ? result.confidence : null,
  };
}

async function limitIdScans(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipHash = await hmacHex(env.OTP_HASH_SECRET, `scan-ip:${ip}`);
  const now = Date.now();
  const row = await env.OTP_DB.prepare(`
    INSERT INTO id_scan_ip_limits (ip_hash, window_start, scan_count)
    VALUES (?1, ?2, 1)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_start = CASE
        WHEN ?2 - id_scan_ip_limits.window_start >= 3600000 THEN ?2
        ELSE id_scan_ip_limits.window_start
      END,
      scan_count = CASE
        WHEN ?2 - id_scan_ip_limits.window_start >= 3600000 THEN 1
        ELSE id_scan_ip_limits.scan_count + 1
      END
    RETURNING scan_count
  `).bind(ipHash, now).first();
  if (row && row.scan_count > idScanHourlyLimit) {
    throw new HttpError(429, 'Too many ID scans from this network. Try again in an hour or enter your details manually.');
  }
}
