# Framewise

**Ask a video a question. Get a concise answer and jump to the moment it came from.**

Framewise turns the CS410 MP3 VideoRAG assignment into a small, serverless video question-answering app. Add a short video file or a public YouTube link, ask a question in plain English, and get an answer grounded in the video. The app asks Gemini to include approximate timestamps when they help, with clickable time links for YouTube sources and jump-to-time controls for uploaded clips.

The original assignment explored timestamped transcripts, visual descriptions, BM25 retrieval, question routing, summaries, and evaluation. This portfolio version focuses on one clear workflow: direct multimodal video Q&A. It is a new application, not a copy of the course notebook or a claim that the assignment itself was deployed.

## What it does

- Accepts MP4, MOV, WebM, MPEG, AVI, and 3GP uploads up to 25 MB.
- Accepts public YouTube watch, Shorts, embed, live, and short links.
- Supports follow-up questions about the same video during the current browser session.
- Keeps the Gemini API key on the server and signs uploaded-video references so clients cannot change them.
- Lets users delete an uploaded Gemini file early; otherwise Gemini's Files API retains uploads temporarily for up to 48 hours.
- Runs as a single container on Google Cloud Run. The Cloud Run service can scale down when idle.

## Run locally

You need Python 3.12+ and a Gemini API key. Get a key in [Google AI Studio](https://aistudio.google.com/apikey).

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Add your key and a long random `SESSION_SECRET` to `.env`. The server loads this file for local development. For example:

```powershell
$env:GEMINI_API_KEY = "your-key"
$env:SESSION_SECRET = "a-long-random-secret"
uvicorn main:app --reload
```

Open <http://127.0.0.1:8000>.

Set `APP_ACCESS_CODE` to require a shared passcode for uploads and questions. Leave it unset for local use. The browser stores the passcode in session storage for the current tab session.

## Deploy to Google Cloud Run

Cloud Run is a serverless container platform. Deploying requires a Google Cloud project with billing enabled and the Cloud Run and Cloud Build APIs enabled. Gemini API calls also require a Gemini API key with video input available.

1. Create the secrets without putting their values in source control:

   ```powershell
   # Set the API key in this PowerShell session before adding the version below.
   $env:GEMINI_API_KEY = Read-Host 'Gemini API key'
   gcloud secrets create GEMINI_API_KEY --replication-policy=automatic
   $env:GEMINI_API_KEY | gcloud secrets versions add GEMINI_API_KEY --data-file=-
   $sessionSecret = python -c "import secrets; print(secrets.token_urlsafe(48))"
   $sessionSecret | gcloud secrets create SESSION_SECRET --replication-policy=automatic --data-file=-
   ```

   You can create an optional `APP_ACCESS_CODE` secret if you want to protect a shared demo.

2. Allow the Cloud Run runtime service account to read the secrets. Use the service account attached to your service, and grant `roles/secretmanager.secretAccessor` only for these secrets.

3. Deploy from this directory:

   ```powershell
   gcloud run deploy framewise `
     --source . `
     --region us-central1 `
     --allow-unauthenticated `
     --timeout 900 `
     --memory 1Gi `
     --set-env-vars GEMINI_MODEL=gemini-3.8-flash `
     --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest,SESSION_SECRET=SESSION_SECRET:latest
   ```

   Add `APP_ACCESS_CODE=APP_ACCESS_CODE:latest` to `--set-secrets` if you created it. The frontend stays public, but the shared code is required for paid Gemini actions.

4. Open the service URL printed by `gcloud run deploy` and, if configured, enter the shared code with the gear button.

The upload endpoint caps request files at 25 MB so uploads fit comfortably below Cloud Run's standard HTTP/1 request limit. The Gemini Files API supports larger files, but this starter app does not yet use a direct-to-object-storage upload flow.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | — | Server-side Gemini Developer API key. Required. |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model used for video Q&A. |
| `SESSION_SECRET` | Local-only fallback | Signs temporary video references. Set a long random value in deployment. |
| `APP_ACCESS_CODE` | unset | Optional shared passcode for Gemini-backed endpoints. |
| `PORT` | `8080` | HTTP port used by the container. |

## Data and cost notes

- Uploaded files are sent to the Gemini Files API for video processing. This app does not write uploaded videos to its own persistent storage.
- Gemini Files API uploads are temporary and may remain available for up to 48 hours unless deleted earlier in the app. The “Remove” action asks Gemini to delete the active upload and clears the conversation in the browser.
- Public YouTube URL input is a preview feature in Gemini. The app accepts public videos only; provider pricing and limits can change.
- Each question sends the video reference and recent chat turns to Gemini. Model usage, quotas, response latency, and billing depend on the Google account and selected model.
- A shared access code helps avoid casual use of a public demo, but it is not user-level authentication or production abuse protection. Add account sign-in, rate limits, quotas, and monitoring before exposing it broadly.

## Stack

Python · FastAPI · Google Gen AI SDK · Gemini video understanding · vanilla JavaScript · Google Cloud Run

## Project origin

Reimagined from the VideoRAG work in **CS410 MP3**. The course notebook remains separate; this repository contains the portfolio application and its own deployment path.
