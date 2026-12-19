import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { enableIndexedDbPersistence, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Auth and Firestore only need the API key, auth domain and project ID.
// The other values are optional, so they are left out when not set.
const env = import.meta.env;
const firebaseConfig = Object.fromEntries(Object.entries({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || (env.VITE_FIREBASE_PROJECT_ID ? `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com` : ''),
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}).filter(([, value]) => value));

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
// Placeholder values keep the app loading when Firebase is not set up yet; firebaseConfigured stays false.
const app = initializeApp(firebaseConfigured ? firebaseConfig : { apiKey: 'not-configured', projectId: 'not-configured', appId: 'not-configured' });
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

enableIndexedDbPersistence(db).catch((err) => {
  if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') console.warn('Firestore persistence could not be enabled.', err);
});