# Netlify deployment setup

## Services

Create a Supabase project. It provides the Postgres database and Storage used by production. In the Supabase SQL Editor, run the complete file at `supabase/schema.sql`. This creates the required tables, two Storage buckets, and two restricted RPC functions.

The `course-covers` bucket is public so course cards can show thumbnails. The `lesson-videos` bucket is private; the API signs short-lived viewing URLs only after checking course access.

Create or link a Netlify site to this project. Netlify builds the static frontend from `dist` and runs the Express API as a Function. The project includes the API rewrite in `netlify.toml`.

## Netlify environment variables

Add these in the Netlify site’s Environment Variables settings with the Functions scope. None need to be exposed as Vite build variables:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL from Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service-role key from Supabase; never expose it in frontend code |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key, used only for signed browser uploads |
| `ADMIN_PASSWORD` | Private password for the publisher profile `T.Suhaib nabeel` |
| `SESSION_SECRET` | Random secret with at least 32 characters, used to sign eight-hour HttpOnly session cookies |

`SUPABASE_STORAGE_TUS_ENDPOINT` is optional. Set it only if your Supabase project uses a custom Storage endpoint; otherwise the code derives the recommended resumable-upload endpoint from `SUPABASE_URL`.

The desktop-app dialog links directly to the `player-v1.0.3` GitHub Release asset and shows the supplied SHA-256 checksum. The release is in the private GitHub repository, so ordinary site visitors without repository read access cannot download it.

For existing Supabase projects, run `supabase/migrations/003_account_moderation.sql` in the Supabase SQL Editor before using publisher account moderation. New projects get the `banned_at` column from `supabase/schema.sql`.

Create a Cloudflare Turnstile widget for the website's hostname. Add both `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to Netlify's Function environment; the secret stays server-side. The app serves the public site key to the registration/sign-in dialog and verifies each token on the server. Supabase-backed deployments refuse to start without both keys. Local file-backed development can leave both unset; setting only one makes the API refuse to start.

Do not put any of these secrets in `netlify.toml`, frontend source, or a committed `.env` file. Netlify does not read local `.env` files during a hosted build. The repository ignores `.env` and other local environment files.

## Local development

`npm run dev` always uses the JSON files in `data/` and uploads in `uploads/`. The `server/index.ts` local entry point does not require Supabase credentials, so local development keeps working without a cloud project. Set `ADMIN_PASSWORD` in the local `.env`; local sessions use a development-only signing secret if `SESSION_SECRET` is omitted.

## Build settings

The Netlify build command is `npm run build`. The publish directory is `dist`. The build compiles both the TypeScript API and Vite frontend.

## Upload and media notes

Netlify’s buffered Function request limit is 6 MB, with a 4.5 MB effective binary limit. The admin page therefore asks the API for a time-limited upload token, then sends image and MP4 bytes directly to Supabase Storage using resumable TUS uploads. Large video files do not pass through a Function.

The API issues two-hour signed video URLs after checking the student session and course entitlement. Signed URLs can be copied while valid, and no player can prevent all screen recording. Use a licensed DRM/video platform if that level of content control is required.

Each one-time course code grants the account a full-course entitlement. The first two lessons remain previews. The publisher can set the initial code batch to 0–10,000 and create additional batches of up to 10,000 codes for an existing course at any time. Plain codes are returned once for download; only their hashes are stored.

## Windows player

The Electron player loads this site's own React application in a separate Windows window. The player uses the existing API for account creation, sign-in, course code redemption, entitlement checks, uploads, and lesson streaming. This preserves the existing cookie session and server-side Supabase access rules. The desktop package contains no Supabase service-role key and does not need Supabase keys of its own; keep `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_PUBLISHABLE_KEY` in the Netlify Function environment as described above.

The website's **I have Langua** action opens the `langua://open` Windows protocol. The installer registers this protocol and the app focuses its open player/setup window when the link is clicked. Browsers cannot reliably detect whether the app is installed, so the action is shown with an explanatory label. Build and install an updated Windows installer before expecting this action to work; previously released builds do not register the protocol.

### Run the Windows player locally

Start the web app in one terminal:

```powershell
npm run dev
```

In a second terminal, point the player at Vite and start Electron:

```powershell
$env:LANGUA_SITE_URL = 'http://localhost:5173'
npm run desktop:dev
```

On its first launch, the setup screen defaults to `https://english-or-something.netlify.app`. It saves the selected URL on the computer. Sign in or create a student account in the app; use the existing course code field to unlock the full course. Free preview videos also require an account session in the player.

### Build and publish the Windows installer

The repository can build an unpacked x64 app folder or an x64 NSIS `.exe` installer. It does not currently build an `.msi`.

To build a portable app folder:

```powershell
npm run desktop:pack
```

Run `release\win-unpacked\Langua Player.exe` from that folder. Keep the sibling files alongside the `.exe`.

```powershell
npm run desktop:dist
```

The output is `release/Langua-Player-Setup.exe`. To publish a GitHub release from a normal Windows terminal:

```powershell
git tag player-v1.0.0
git push origin player-v1.0.0
```

The tag starts `.github/workflows/player-release.yml`. The "Watch with the Langua Player" dialog links to the release asset and displays the provided SHA-256 value. Since the repository is private, students need GitHub read access to download it. To make it available to all students, publish the release from a public repository or host the installer at a public HTTPS URL and update the download link in `src/site/App.tsx`.

The Electron window uses Windows capture exclusion on Windows 10 version 2004 and newer. It reduces capture in supported paths, but external cameras and some recording tools may still capture the screen. The `/api/media` player header is only a client gate; access is enforced by the signed-in API session and course entitlement.

### Commit and push web/player changes

From the project folder, stage and push the changes with:

```powershell
git add server/app.ts server/stores/types.ts server/stores/local.ts server/stores/supabase.ts src/site/App.tsx src/site/AdminDialog.tsx src/site/DesktopPlayer.tsx src/styles.css desktop/setup.html NETLIFY_DEPLOY.md
git commit -m "Add course code batches and desktop player workspace"
git push origin main
```

## Migrating local data

The workspace copy currently has empty account, course, and code JSON files and no uploaded media. If another project copy has data, first create the Supabase schema, then add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to a private local `.env`. Run `npm run migrate:local` from the project folder that contains the JSON records and `uploads/` files you want to migrate; the script reads data from its own project folder. It copies account/course/code records, entitlements, thumbnails, and MP4s to the configured Supabase project. Keep `.env` out of Git and remove temporary credentials after migration if you prefer.
