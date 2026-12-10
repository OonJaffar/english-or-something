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

`VITE_PLAYER_DOWNLOAD_URL` is an optional build-scoped public URL for the Windows player installer. Set it after hosting the installer at a URL that ordinary site visitors can access. The main GitHub repository is private, so its release assets are not public downloads.

Do not put any of these secrets in `netlify.toml`, frontend source, or a committed `.env` file. Netlify does not read local `.env` files during a hosted build. The repository ignores `.env` and other local environment files.

## Local development

`npm run dev` always uses the JSON files in `data/` and uploads in `uploads/`. The `server/index.ts` local entry point does not require Supabase credentials, so local development keeps working without a cloud project. Set `ADMIN_PASSWORD` in the local `.env`; local sessions use a development-only signing secret if `SESSION_SECRET` is omitted.

## Build settings

The Netlify build command is `npm run build`. The publish directory is `dist`. The build compiles both the TypeScript API and Vite frontend.

## Upload and media notes

Netlify’s buffered Function request limit is 6 MB, with a 4.5 MB effective binary limit. The admin page therefore asks the API for a time-limited upload token, then sends image and MP4 bytes directly to Supabase Storage using resumable TUS uploads. Large video files do not pass through a Function.

The API issues short-lived signed video URLs after checking access. Signed URLs can be copied while valid, and no browser player can prevent all screen recording. Use a licensed DRM/video platform if that level of content control is required.

## Windows player

Lesson playback is available only inside the Langua Player desktop app. Run `npm run desktop:dist` on Windows to create `release/Langua-Player-Setup.exe`. Pushing a `player-v*` tag runs the GitHub Actions release workflow and attaches the installer to that private repository's release. To let normal site visitors download it, host a public copy and set `VITE_PLAYER_DOWNLOAD_URL` in Netlify's build environment.

The app streams lessons instead of saving MP4 files to disk. Its Electron window uses Windows capture exclusion, which hides it from many standard capture APIs on Windows 10 version 2004 and newer. It is best-effort, not DRM: other capture methods, external cameras, and copied short-lived video links remain possible. The `/api/media` player header is also a client gate, not a security boundary.

## Migrating local data

The workspace copy currently has empty account, course, and code JSON files and no uploaded media. If another project copy has data, first create the Supabase schema, then add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to a private local `.env`. Run `npm run migrate:local` from the project folder that contains the JSON records and `uploads/` files you want to migrate; the script reads data from its own project folder. It copies account/course/code records, entitlements, thumbnails, and MP4s to the configured Supabase project. Keep `.env` out of Git and remove temporary credentials after migration if you prefer.
