# Screenshot Generation Tools (`tools/screenshots/`)

These scripts generate and verify the repository screenshot gallery stored under [`screenshots/`](../../screenshots/) using **only** a local test database and synthetic demo data.

## Prerequisites (Standalone Mode)

1. Create a gitignored file `tools/screenshots/.env.test` (see [`tools/screenshots/.env.test.example`](./.env.test.example)):
   ```env
   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/medibridge_screenshots_test
   API_URL=http://127.0.0.1:5000/api
   CLIENT_URL=http://127.0.0.1:5173
   ```
   > **Safety guard:** `seed.mjs` inspects the MongoDB URI database name and **refuses to run** unless the database name contains `"test"` (case-insensitive). Never point this at a production Atlas cluster.
2. Start the local backend pointed at the same test database (`backend/`):
   ```bash
   cd backend && npm run dev
   ```
3. Start the local frontend (`frontend/`):
   ```bash
   cd frontend && npm run dev
   ```
4. Seed demo flows, capture screenshots, and verify `README.md` + PII hygiene:
   ```bash
   npm run shots:seed
   npm run shots:capture
   npm run shots:check
   ```

## Isolated All-in-One Mode (No Global `mongod` Required)

If no local `mongod` service is running on your workstation, use the self-contained runner which boots an ephemeral `MongoMemoryReplSet` (`medibridge_screenshots_test`), builds a local `dist-e2e` bundle, runs `seed.mjs` against real Express REST endpoints, executes `capture.mjs` in Playwright Chromium, and tears down cleanly:

```bash
node tools/screenshots/run-isolated.mjs
npm run shots:check
```
