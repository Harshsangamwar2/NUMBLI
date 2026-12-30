# NUMBLI — Daily Brain Training & Competitive Learning

Dark-purple gamified learning platform for **Mathematics**, **Physics**, **Computer Science**, **Programming**, and **Quantitative Finance** — built with React, TypeScript, Tailwind CSS, Framer Motion, Neon PostgreSQL, Vercel Serverless Functions, Firebase Cloud Messaging (FCM), and Capacitor Android.

> No AI assistant, chatbot, or fake social data is included. All rankings, streaks, friendships, and progress come directly from Neon PostgreSQL.

## Quick Start

```bash
npm install
cp .env.example .env
# Add DATABASE_URL (Neon), SESSION_SECRET, GOOGLE_CLIENT_ID, etc.
npm run db:setup   # Applies db/schema.sql & seeds subjects, achievements, flashcards & starter questions
npm run dev        # Starts Vite dev server
```

## Production Environment Variables (Vercel)

| Variable | Scope | Purpose |
|---|---|---|
| `DATABASE_URL` | Server | Neon PostgreSQL pooled connection string |
| `SESSION_SECRET` | Server | 32-byte random hex for HMAC-signed session cookies & Blitz nonces |
| `GOOGLE_CLIENT_ID` | Server | Google OAuth 2.0 Client ID (token verification via JWKS) |
| `VITE_GOOGLE_CLIENT_ID` | Client | Same Google OAuth Client ID for the Sign-In button |
| `FIREBASE_PROJECT_ID` | Server | Firebase project ID for FCM HTTP v1 |
| `FIREBASE_CLIENT_EMAIL` | Server | Firebase service account email |
| `FIREBASE_PRIVATE_KEY` | Server | Firebase service account private key (`\n` escaped) |
| `VITE_FIREBASE_*` | Client | Firebase web config + `VITE_FIREBASE_VAPID_KEY` |
| `CRON_SECRET` | Server | Shared bearer secret for the notification scheduler |
| `VITE_API_BASE_URL` | Android only | Live Vercel URL (e.g. `https://numbli.vercel.app`) |

## 5 Daily Push Notifications (IST)

Default schedule stored per user in `notification_preferences` (timezone-aware):
- **08:00** — Daily learning reminder
- **11:00** — Quick brain challenge
- **14:00** — Practice reminder / real friend activity
- **18:00** — Daily challenge or 60s Blitz
- **21:00** — Streak and daily progress reminder

Because Vercel Hobby Cron runs once daily, `.github/workflows/notify-scheduler.yml` runs every **15 minutes at \$0** and triggers `POST /api/notifications?action=dispatch` with `Authorization: Bearer $CRON_SECRET`. Set repository secrets `NUMBLI_APP_URL` and `CRON_SECRET` in GitHub Settings → Secrets and variables → Actions. (Alternatively, point a free `cron-job.org` job to the same endpoint every 15 minutes.)

## Android App (Capacitor)

```bash
# Set VITE_API_BASE_URL=https://your-vercel-app.vercel.app in .env
npx cap add android   # first time only
npm run cap:sync      # builds web bundle & syncs into Android project
npm run cap:android   # opens Android Studio to build APK / AAB
```
Place `google-services.json` from Firebase Console inside `android/app/` for native Android FCM delivery.

## Database Architecture (`db/schema.sql`)

25 normalized PostgreSQL tables including `users`, `user_profiles`, `subjects`, `topics`, `questions`, `answer_options`, `learning_sessions`, `user_answers`, `xp_transactions`, `streaks`, `achievements`, `user_achievements`, `daily_missions`, `user_daily_missions`, `flashcards`, `flashcard_progress`, `friendships`, `activity_feed`, `competitions`, `competition_results`, `leaderboard_snapshots`, `device_tokens`, `notification_preferences`, `scheduled_notifications`, `notification_history`, and `rate_limits`.
