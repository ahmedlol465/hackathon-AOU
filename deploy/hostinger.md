# Running Sanad on Hostinger Node hosting

Target: the **Unlimited** plan's Node.js web app (shared hosting, not a VPS). One Node process
serves the built web app and the API; Postgres lives on Neon.

`<domain>` below is the address the app is published on.

## Before the first deploy

1. **Postgres on Neon.** Create a project, then copy the **direct** connection string (the host
   without `-pooler`). The app takes a session advisory lock at boot, and the pooler drops it.
2. **A subdomain.** hPanel → Domains → Subdomains. Give the app its own hostname so it never
   shares one with the two sites already on the plan.

## The web app in hPanel

hPanel → Websites → Web Apps → Create:

| Field | Value |
| --- | --- |
| Source | GitHub, `ahmedlol465/hackathon-AOU`, branch `main` |
| Framework preset | Express (the start command is explicit, so the preset only seeds defaults) |
| Node | 22 |
| Build command | `npm run build` |
| Start command | `npm start` (runs `node apps/api/dist/serve.js`) |

`npm run build` typechecks both sides, then writes the server to `apps/api/dist` and the web app to
`apps/web/dist`. The production entry serves the API under `/api` and everything else from the web
build, falling back to `index.html` so a client-side route survives a reload.

## Environment variables

Copy `deploy/api.env.example` into the app's environment variables and fill it in.

Required:

| Variable | Why |
| --- | --- |
| `JWT_SECRET` | Signs sessions. 32+ random characters. |
| `DATABASE_URL` | Neon direct connection string. Migrations run at boot. |
| `WEB_BASE_URL` | `https://<domain>`; used in verification and reset links. |
| `PUBLIC_MEDIA_BASE_URL` | `https://<domain>`; the app signs public image links against it. |
| `CRON_SECRET` | Guards `/api/internal/sweep`. Without it the route does not exist. |
| `SKIP_VECTOR=1` | Skips the one migration that needs the pgvector extension. Embeddings are stored as jsonb and compared in JS, so nothing is lost. |
| `LLM_PROVIDERS_JSON` (or legacy `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`) | Post generation. Store route keys in the private environment value. |

Optional: `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` for generated images, `META_*` for real
publishing, `SMTP_*` + `MAIL_FROM` for mail, `TAVILY_API_KEY` + `EVIDENCE_ALLOWED_DOMAINS` for
audience evidence.

Leave out `PORT` (the host assigns it), `IMAGE_STORAGE_DIR` (image bytes then go to Postgres) and
`REDIS_URL` (the plan has no Redis; jobs run in-process and recover through Postgres).

## Cron: keep scheduled publishing running

The plan stops the process when nobody is visiting, and the timers inside it stop with it. Add one
cron job (hPanel → Advanced → Cron Jobs):

    */5 * * * * curl -s -H "x-cron-key: <the CRON_SECRET value>" https://<domain>/api/internal/sweep

Cron jobs on this plan do not inherit the app's environment, so paste the key itself rather than
`$CRON_SECRET`. Jobs run in UTC and are stopped after 30 minutes.

The route runs the generation recovery pass and the scheduled-publishing sweep once, and answers
`{"ok":true,"sweptAt":"..."}`. A wrong key answers 401; a URL missing `/api` answers 404 JSON.

## Checking a deploy

- `https://<domain>/api/health` → `{"status":"ok"}`
- `https://<domain>/` → the app shell, and a reload of `/settings` lands on the same page
- `https://<domain>/api/internal/sweep` with the key → `{"ok":true,"sweptAt":"..."}`
