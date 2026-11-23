# Firebase Authentication and Email OTP

## Configure the web app

1. Copy `.env.example` to `.env.local` and fill in the web app values from Firebase Project Settings.
2. In Firebase Console, enable **Authentication > Sign-in method > Email/Password** and create a Firestore database.
3. Install and sign in to the Firebase CLI, then select the Firebase project:

```powershell
npm install -g firebase-tools
firebase login
firebase use --add
```

4. Deploy Cloud Functions on the Node.js 22 runtime. If custom-token signing is denied, grant the function runtime service account the `Service Account Token Creator` role.

## Configure email OTP

The callable functions send codes through Resend. Verify a sending domain with Resend, then create the two Firebase function secrets:

```powershell
firebase functions:secrets:set RESEND_API_KEY
firebase functions:secrets:set OTP_HASH_SECRET
```

Use a long, randomly generated value for `OTP_HASH_SECRET`. Copy `functions/.env.example` to `functions/.env.<your-project-id>` and set `OTP_FROM_EMAIL` to the sender address verified with Resend.

Install the function dependencies and deploy the API and Firestore rules:

```powershell
cd functions
npm install
cd ..
firebase deploy --only functions,firestore:rules
```

The app uses the `us-central1` callable-functions region. OTPs expire after 10 minutes, allow five verification attempts, and are limited to five sends per email per hour, ten sends per IP per hour, and one send per email per minute.