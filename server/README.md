# PYQ Revision Planner – Secure Gemini Backend Server

This standalone Node.js + TypeScript backend keeps your **Google Gemini Developer API** key (`GEMINI_API_KEY`) strictly on the server so it is never bundled into the Android APK or iOS IPA.

## Security Guarantees

- Uses **Google Gemini Developer API (`@google/genai`)** exclusively (Free-Tier Flash models only).
- `GEMINI_API_KEY` is read ONLY from `server/.env` or server-side environment secrets.
- Never returned in HTTP responses, error payloads, or logs.
- Mobile clients authenticate with a separate optional `APP_ACCESS_TOKEN` and send an anonymous `x-client-id` for per-user quota fairness.
- Uploaded temporary PDFs sent through Gemini Files API are deleted immediately after processing finishes.

## 1. Local Development Setup (Your Computer)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Edit `server/.env` privately and set:
   - `GEMINI_API_KEY=` *(get a free key from Google AI Studio without linking billing — or use your personal Gemini API key configured for Google AI Studio / Antigravity, stored ONLY in `server/.env`)*
   - `GEMINI_MODEL=gemini-3.8-flash` *(Free-Tier Flash model)*
   - `APP_ACCESS_TOKEN=` *(optional shared passphrase for your friends)*
3. Install dependencies and start the backend:
   ```bash
   npm install
   npm run dev
   ```
4. **Sharing with friends on the same Wi-Fi / LAN**:
   - Note that if you run the backend only on your personal computer, **your computer must stay turned on and reachable** while you or your friends use Gemini AI features.
   - In the mobile app go to **Profile -> AI Backend Settings** and enter `http://<YOUR-LOCAL-IP>:8787` (and `APP_ACCESS_TOKEN` if configured).

## 2. Production / Shared Hosting Notes

If you want friends on different networks to use Gemini AI without keeping your personal PC online:
- Deploy `server/` to any Node 20+ HTTPS host (e.g., Render, Railway, Fly.io, Cloud Run free tiers).
- Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, and `APP_ACCESS_TOKEN` inside the hosting provider's **Environment Variables / Secrets** panel — **never** commit `.env` or put keys in mobile code.
- Point the mobile app's **Backend Server URL** in **Profile -> AI Backend Settings** to your `https://...` endpoint.

## 3. Gemini Free Tier Limits & Privacy Notice

- The Google Gemini Developer API Free Tier has strict Requests Per Minute (RPM), Tokens Per Minute (TPM), and Requests Per Day (RPD) limits shared by everyone using your backend project quota.
- Built-in safeguards include duplicate SHA-256 analysis caching, max PDF size (`20 MB`), max pages per analysis (`35`), rate limits, and per-user (`12/day`) + global (`60/day`) caps.
- Under Google AI Studio's Free Tier terms, submitted prompts and PDFs may be used by Google to improve its products. Students see this notice and must give explicit consent before uploading documents.
