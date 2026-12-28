# rishubot-server

A small Node.js/Express backend that gives the Angular app in [`../`](../) a real
AI brain, powered by the Anthropic Claude API. It implements exactly the
endpoints `src/app/core/api/*.ts` already expects, so no frontend components
needed to change — only `environment.development.ts` flips a flag.

## What it does

- `POST /api/chat/stream` — streams a Claude reply back as newline-delimited
  JSON (`{"blocks":[{"type":"text","markdown":"..."}]}\n` per chunk), matching
  `AgentService.streamMessage`'s expected framing. Persists both the user's
  message and the assistant's reply.
- `GET/POST/DELETE /api/conversations[/:id]` — conversation CRUD, matching
  `ChatService`.
- `GET /api/models` — the same placeholder model list the UI already shows;
  each model id is mapped to a real Claude model + effort level in
  [`src/claude.js`](src/claude.js).
- `POST /api/uploads` — stores an uploaded file on disk and returns an
  `Attachment` record (not sent to Claude yet — see "What's not wired up" below).

Conversations/messages are persisted to a single JSON file at
`server/data/db.json` (created automatically). That's enough for personal/dev
use; swap `src/store.js` for a real database later without touching any route.

## Setup

```bash
cd server
npm install
cp .env.example .env
```

Open `.env` and set your Claude API key:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Get a key at <https://console.anthropic.com/> (Account Settings → API Keys).
If you've already run `ant auth login` on this machine, you can leave
`ANTHROPIC_API_KEY` unset — the SDK picks up that session automatically.

**Using Amazon Bedrock instead?** If your only key is an AWS Bedrock API key
(`bedrock-api-key-...`, from AWS Console → Amazon Bedrock → API keys),
`src/claude.js` auto-detects that prefix and calls Bedrock's `bedrock-runtime`
endpoint directly (bypassing `@anthropic-ai/bedrock-sdk`, whose bearer-token
handling doesn't work against that endpoint — confirmed by testing). You also
need:

```
AWS_REGION=us-east-2   # the region you generated the key in
```

A **short-term key** ("Generate short-term key" in the console) only works
in that one region and expires after 12 hours — you'll need to regenerate it
and update `.env` regularly. A **long-term key** (the "Long-term keys"
section) doesn't expire, so prefer that for anything beyond a quick test.

Then run it:

```bash
npm run dev    # auto-restarts on file changes
# or
npm start
```

You should see:

```
rishubot backend listening on http://localhost:3000
```

## Wiring up the frontend

In the Angular frontend's `src/environments/environment.development.ts`, set:

```ts
export const environment = {
  production: false,
  useMockApi: false,
  apiBaseUrl: 'http://localhost:3000/api',
};
```

So as long as this server is running on port 3000, `ng serve` will talk to it
for real instead of the built-in mock AI engine. To go back to the
zero-backend mock mode, flip `useMockApi` back to `true`.

If you run the backend on a different port, update `PORT` in `server/.env`
*and* `apiBaseUrl` in `environment.development.ts` to match.

## Deploying the API with Amplify Hosting Compute

This Git repository contains the backend at its root. For this repository,
set the backend Amplify app's **Root directory** to `.` (or leave it blank).
If you move this folder into a monorepo as `server/`, use `server` as the app
root and configure the monorepo build spec at the repository root as described
below.

The checked-in `amplify.yml` runs `npm ci` and `npm run build`, then publishes
`.amplify-hosting` as the deployment artifact. The build creates the required
`static/`, `compute/default/`, and `deploy-manifest.json` structure. The
manifest routes all requests to the Express compute resource, whose entry
point is `compute/default/server.js`; its runtime is Node.js 22 and it listens
on port 3000. No static-site fallback is configured.

In the backend Amplify app, set the build spec to use `amplify.yml`. Configure
`ANTHROPIC_API_KEY` as a runtime secret. CORS always allows
`https://rishubot.amplify.app` and `http://localhost:4200`; `CORS_ORIGIN` may
add other exact origins as a comma-separated list. Do not set it to `*`.
The build does not include `.env` or any other local secrets.

For a monorepo whose backend is in `server/`, put this equivalent build spec
in the **repository root** `amplify.yml` (not inside `server/`) and set the
backend app's **Root directory** and `AMPLIFY_MONOREPO_APP_ROOT` to `server`:

```yaml
version: 1
applications:
  - appRoot: server
    frontend:
      buildPath: /
      phases:
        preBuild:
          commands:
            - npm ci --prefix server
        build:
          commands:
            - npm run build --prefix server
      artifacts:
        baseDirectory: server/.amplify-hosting
        files:
          - '**/*'
      cache:
        paths:
          - server/node_modules/**/*
```

After deployment, set the Angular production API base URL to
`https://server-ksigat.amplify.app/api` and `useMockApi: false`, then rebuild
and redeploy the Angular app separately. The Angular source is not part of
this repository, so its environment files are not changed here.

Check `GET /` and `GET /api/health` after deployment. Amplify Hosting Compute
only provides writable ephemeral storage at `/tmp`; this app uses it for the
JSON store and uploaded files. That data is not durable across compute
instances or deployments; use a managed database and object storage before
relying on it for production data.

Amplify Hosting Compute only provides writable ephemeral storage at `/tmp`.
The compute entrypoint uses it for the JSON store and uploaded files so API
requests do not write into the read-only deployment bundle. That data is not
durable across compute instances or deployments; use a managed database and
object storage before relying on it for production data.

## Deploying the API on AWS ECS Express Mode

As an alternative to Amplify Hosting Compute, deploy this server as a separate
ECS Express Mode service:

1. Build and push the image from the `server/` directory to Amazon ECR.
2. Create an ECS Express Mode service from that image, listening on port `8080`.
   Configure its health check to use `GET /api/health`.
3. Set `ANTHROPIC_API_KEY` as a secret from AWS Secrets Manager. Set `PORT=8080`
   and `CORS_ORIGIN=https://rishubot.amplify.app` as service environment variables.
4. After the service is healthy, copy its HTTPS URL. Set `useMockApi: false` and
   `apiBaseUrl: '<service-https-url>/api'` in the frontend's
   `src/environments/environment.ts`, then rebuild and redeploy the Amplify app.

Do not put the API key in Angular or Amplify frontend build variables. This
server currently has no user authentication, and its JSON-file conversation
store and uploaded files use container-local storage; add authentication and
persistent storage before relying on it for a public production service.

## Choosing/tuning the model

By default every "model" in the UI's model-select dropdown maps to
`claude-sonnet-5-5` at a tuned effort level (see `MODEL_PROFILES` in
[`src/claude.js`](src/claude.js)) — "Rishu Fast" uses `claude-haiku-5-5` for
lower latency. Override the default via `server/.env`:

```
ANTHROPIC_MODEL=claude-opus-5-5     # more capable, pricier than Sonnet
ANTHROPIC_EFFORT=low                # low | medium | high | xhigh | max
ANTHROPIC_MAX_TOKENS=8192
```

On Bedrock, model IDs also get a cross-region-inference prefix automatically
(`us.anthropic.claude-sonnet-5-5`, etc. — see `inferenceProfilePrefix()` in
`src/claude.js`). Bedrock mode calls the non-streaming `InvokeModel` endpoint
(simpler and more reliable than decoding Bedrock's AWS-event-stream framing
for `invoke-with-response-stream`) and reveals the full reply word-by-word
server-side, so the UI still feels like it's streaming even though the whole
answer arrives in one response.

## What's not wired up yet

- **File/image attachments aren't sent to Claude.** The upload endpoint
  stores the file and returns it to the UI (still marked `analyzed: false`),
  but the chat endpoint only sends plain text. Wiring an attached image into
  `rishu-vision`'s request as a Claude vision `image` content block is a
  natural next step.
- **No auth.** Anyone who can reach this server can use your API key's
  quota. Fine for local/personal use; add real auth before deploying it
  anywhere public.
- **Rich response blocks (charts, diagrams, step lists, tables) only come
  from the mock engine.** Real Claude replies render as a single streaming
  markdown block — which already covers fenced code blocks, tables, and
  lists via the existing markdown renderer.

## Security

Never commit `server/.env` (it's gitignored) or put your API key in any
frontend file — it would ship to every browser that loads the app. This
server is the only thing that should ever see `ANTHROPIC_API_KEY`.
