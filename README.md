# Amanung-Siswan
Amanung Siswan is a platform for learning and sharing the Kapampangan language.

## Local development

The Firebase web configuration is read from `AMANUNG-SISWAN/.env.local`. Copy
`AMANUNG-SISWAN/.env.example` to that path and fill in the values from
**Firebase Console → Project settings → General → Your apps**. The registration
flow also needs `VITE_OTP_API_URL` set to the deployed registration Worker's
base URL (the `https://…workers.dev` URL printed by `wrangler deploy`, without
an endpoint path such as `/send-otp`).

Restart the Vite development server after changing `.env.local`.

## ID scanning setup

The registration form can capture an ID with the device camera or accept an
image upload. Scans are sent through the registration Cloudflare Worker to
Mindee's V2 Extraction API; the API key is never exposed in the browser. The
user is shown the extracted values and confidence scores to review and edit
before adding them to the form.

Configure a Mindee V2 extraction model with fields named `first_name`,
`middle_name`, `last_name`, `name_extension`, `birthdate`, `municipality`, and
`barangay` (aliases such as `given_names`, `surname`, `date_of_birth`, `city`,
and `brgy` are also recognized). Then set `MINDEE_MODEL_ID` in
`AMANUNG-SISWAN/worker/wrangler.toml` and add the V2 API key as a Worker secret:

```powershell
Set-Location .\AMANUNG-SISWAN\worker
npx wrangler secret put MINDEE_API_KEY
npx wrangler deploy
```

Keep the key out of `.env.local`, frontend source, and `wrangler.toml`. Add
the production site origin to the Worker's `ALLOWED_ORIGINS` before deploying.
Camera preview requires HTTPS (except on localhost); image upload remains
available when camera access is unavailable.

After deployment, set `VITE_OTP_API_URL=https://<worker-url>` in
`AMANUNG-SISWAN/.env.local` and restart the Vite dev server. The URL is public;
only the Mindee API key must remain secret.
