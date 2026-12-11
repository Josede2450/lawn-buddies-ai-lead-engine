# Frontend — Lawn Buddies AI Lead Engine

Next.js 16 (App Router) + TypeScript + Tailwind CSS 4 + shadcn/ui (Base UI) + Recharts.
See the [project README](../README.md) for setup. Common commands:

```bash
npm ci
npm run dev          # http://127.0.0.1:3000, proxies /api to the backend on :8000
npm run build && npx next start -H 127.0.0.1 -p 3000
npx eslint .
npx playwright test  # E2E against the running stack (backend + Ollama), uses installed Chrome
```
