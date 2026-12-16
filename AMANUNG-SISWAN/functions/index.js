const crypto = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { defineSecret, defineString } = require('firebase-functions/params');
const { HttpsError, onCall } = require('firebase-functions/v2/https');

initializeApp();

const BREVO_API_KEY = defineSecret('BREVO_API_KEY');
const OTP_HASH_SECRET = defineSecret('OTP_HASH_SECRET');
const OTP_FROM_EMAIL = defineString('OTP_FROM_EMAIL');
const db = getFirestore();
const auth = getAuth();
const otpCollection = db.collection('registration_otps');

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function emailDocumentId(email) {
  return crypto.createHash('sha256').update(email).digest('hex');
}

function ipDocumentId(ip) {
  return crypto.createHash('sha256').update(ip || 'unknown').digest('hex');
}

function otpHash(email, code) {
  return crypto.createHmac('sha256', OTP_HASH_SECRET.value()).update(`${email}:${code}`).digest('hex');
}

function safeEqual(first, second) {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return firstBuffer.length === secondBuffer.length && crypto.timingSafeEqual(firstBuffer, secondBuffer);
}

function requiredText(value, field, maxLength = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new HttpsError('invalid-argument', `Please provide a valid ${field}.`);
  }
  return value.trim();
}

async function sendEmail(email, code) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': BREVO_API_KEY.value(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'Amanung Siswan', email: OTP_FROM_EMAIL.value() },
      to: [{ email }],
      subject: 'Your Amanung Siswan verification code',
      textContent: `Your verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
      htmlContent: `<p>Your Amanung Siswan verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes.</p><p>If you did not request this code, you can ignore this email.</p>`,
    }),
  });

  if (!response.ok) {
    console.error('Brevo rejected OTP email:', response.status, await response.text());
    throw new HttpsError('internal', 'We could not send the verification email. Please try again shortly.');
  }
}

exports.sendRegistrationOtp = onCall({
  region: 'us-central1',
  secrets: [BREVO_API_KEY, OTP_HASH_SECRET],
}, async (request) => {
  const email = normalizeEmail(request.data?.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  }

  try {
    await auth.getUserByEmail(email);
    throw new HttpsError('already-exists', 'An account with this email already exists.');
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error.code !== 'auth/user-not-found') throw new HttpsError('internal', 'We could not check this email. Please try again.');
  }

  const now = Date.now();
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const reference = otpCollection.doc(emailDocumentId(email));
  const ipReference = db.collection('otp_ip_limits').doc(ipDocumentId(request.rawRequest.ip));

  await db.runTransaction(async (transaction) => {
    const [snapshot, ipSnapshot] = await Promise.all([
      transaction.get(reference),
      transaction.get(ipReference),
    ]);
    const previous = snapshot.data() || {};
    const ipLimit = ipSnapshot.data() || {};
    const withinWindow = previous.sendWindowStart && now - previous.sendWindowStart < 60 * 60 * 1000;
    const withinIpWindow = ipLimit.windowStart && now - ipLimit.windowStart < 60 * 60 * 1000;
    if (previous.sentAt && now - previous.sentAt < 60 * 1000) {
      throw new HttpsError('resource-exhausted', 'Wait one minute before requesting another code.');
    }
    if (withinWindow && previous.sendCount >= 5) {
      throw new HttpsError('resource-exhausted', 'Too many codes requested. Try again in an hour.');
    }
    if (withinIpWindow && ipLimit.sendCount >= 10) {
      throw new HttpsError('resource-exhausted', 'Too many verification requests from this connection. Try again in an hour.');
    }

    transaction.set(reference, {
      email,
      codeHash: otpHash(email, code),
      expiresAt: now + 10 * 60 * 1000,
      sentAt: now,
      sendWindowStart: withinWindow ? previous.sendWindowStart : now,
      sendCount: withinWindow ? previous.sendCount + 1 : 1,
      attempts: 0,
      consumed: false,
    });
    transaction.set(ipReference, {
      windowStart: withinIpWindow ? ipLimit.windowStart : now,
      sendCount: withinIpWindow ? ipLimit.sendCount + 1 : 1,
    });
  });

  await sendEmail(email, code);
  return { sent: true };
});

exports.registerWithEmailOtp = onCall({
  region: 'us-central1',
  secrets: [OTP_HASH_SECRET],
}, async (request) => {
  const email = normalizeEmail(request.data?.email);
  const code = typeof request.data?.code === 'string' ? request.data.code.trim() : '';
  const password = typeof request.data?.password === 'string' ? request.data.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  if (!/^\d{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the six-digit email code.');
  if (password.length < 6 || password.length > 128) throw new HttpsError('invalid-argument', 'Password must be between 6 and 128 characters.');

  const birthdate = requiredText(request.data?.birthdate, 'birthdate', 10);
  const parsedBirthdate = new Date(`${birthdate}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate) || Number.isNaN(parsedBirthdate.getTime()) || parsedBirthdate.toISOString().slice(0, 10) !== birthdate) {
    throw new HttpsError('invalid-argument', 'Enter a valid birthdate.');
  }
  const today = new Date();
  let age = today.getUTCFullYear() - parsedBirthdate.getUTCFullYear();
  if (today.getUTCMonth() < parsedBirthdate.getUTCMonth() || (today.getUTCMonth() === parsedBirthdate.getUTCMonth() && today.getUTCDate() < parsedBirthdate.getUTCDate())) age -= 1;
  if (age < 13 || age > 120) throw new HttpsError('invalid-argument', 'You must be between 13 and 120 years old to register.');

  const profile = {
    first_name: requiredText(request.data?.firstName, 'first name'),
    middle_name: typeof request.data?.middleName === 'string' ? request.data.middleName.trim().slice(0, 100) : '',
    last_name: requiredText(request.data?.lastName, 'last name'),
    name_extension: typeof request.data?.nameExtension === 'string' ? request.data.nameExtension.trim().slice(0, 30) : '',
    birthdate,
    municipality: requiredText(request.data?.municipality, 'municipality'),
    barangay: requiredText(request.data?.barangay, 'barangay'),
  };
  const reference = otpCollection.doc(emailDocumentId(email));
  const now = Date.now();
  const result = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference);
    const otp = snapshot.data();
    if (!otp || otp.consumed || !otp.codeHash || otp.email !== email) return 'missing';
    if (otp.expiresAt < now) return 'expired';
    if (otp.attempts >= 5) return 'locked';
    if (!safeEqual(otp.codeHash, otpHash(email, code))) {
      transaction.update(reference, { attempts: otp.attempts + 1 });
      return 'invalid';
    }
    transaction.update(reference, { consumed: true, consumedAt: now });
    return 'valid';
  });

  if (result === 'missing') throw new HttpsError('failed-precondition', 'Request a new verification code first.');
  if (result === 'expired') throw new HttpsError('deadline-exceeded', 'That code has expired. Request a new one.');
  if (result === 'locked') throw new HttpsError('resource-exhausted', 'Too many incorrect attempts. Request a new code.');
  if (result === 'invalid') throw new HttpsError('permission-denied', 'That verification code is incorrect.');

  let createdUser;
  try {
    createdUser = await auth.createUser({
      email,
      password,
      emailVerified: true,
      displayName: `${profile.first_name} ${profile.last_name}`,
    });
    await db.collection('users').doc(createdUser.uid).set({
      ...profile,
      user_id: createdUser.uid,
      email,
      role: 'Contributor',
      current_streak: 1,
      total_points: 50,
      pet_name: 'Taliling (Chick)',
      pet_type: 'bird',
      created_at: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    if (createdUser) await auth.deleteUser(createdUser.uid).catch(() => {});
    if (error.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'An account with this email already exists.');
    if (error instanceof HttpsError) throw error;
    console.error('Could not create registered account:', error);
    throw new HttpsError('internal', 'We could not finish creating your account. Please request a new code and try again.');
  }

  const customToken = await auth.createCustomToken(createdUser.uid);
  return { customToken };
});