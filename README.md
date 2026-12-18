<div align="center">

# Angular Template Fullstack

**Production-ready Angular starter with SSR, TypeScript, Tailwind CSS, and
modern testing**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-24.15+-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-11+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular)](https://angular.dev)

Part of the [@teo-garcia/templates](https://github.com/teo-garcia/templates)
ecosystem

</div>

---

## Features

| Category         | Technologies                                              |
| ---------------- | --------------------------------------------------------- |
| **Framework**    | Angular 22 with standalone components and signals         |
| **Rendering**    | `@angular/ssr` with Express and zoneless change detection |
| **UI**           | Tailwind CSS 4, Lucide Angular                            |
| **Data**         | TanStack Query Angular adapter                            |
| **Type Safety**  | TypeScript with strict shared presets                     |
| **Testing**      | Vitest, Playwright smoke e2e                              |
| **Code Quality** | ESLint, Prettier, Husky, lint-staged                      |

---

## Requirements

- Node.js 24.15+
- pnpm 11+

---

## Quick Start

```bash
pnpm install
cp .env.example .env
pnpm dev
```

The app starts on `http://localhost:3000`.

---

Run `make help` to list the available shortcuts for the pnpm scripts.

---

## Scripts

| Command           | Description                            |
| ----------------- | -------------------------------------- |
| `pnpm dev`        | Start Angular dev server               |
| `pnpm build`      | Create production SSR build            |
| `pnpm start`      | Run production Express SSR server      |
| `pnpm test`       | Run unit tests with Vitest             |
| `pnpm test:e2e`   | Run Playwright smoke tests             |
| `pnpm coverage`   | Run tests with coverage                |
| `pnpm check`      | Run lint, typecheck, format, and tests |
| `pnpm lint:es`    | Lint and fix with ESLint               |
| `pnpm lint:ts`    | TypeScript type checking               |
| `pnpm format`     | Format with Prettier                   |
| `pnpm docker:dev` | Start Docker Compose dev stack         |

---

## Project Structure

| Path                  | Purpose                               |
| --------------------- | ------------------------------------- |
| `src/app/`            | Application shell, routes, pages      |
| `src/app/components/` | Shared UI components                  |
| `src/app/services/`   | Injectable services and query hooks   |
| `src/lib/`            | Server utilities and shared contracts |
| `src/server.ts`       | Express SSR server and API routes     |
| `public/`             | Static assets                         |
| `e2e/`                | Playwright smoke tests                |
| `docker/`             | Production and development images     |

---

## Environment

Copy `.env.example` and adjust values as needed.

| Variable                      | Purpose                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| `PORT`                        | Production server port                                             |
| `NODE_ENV`                    | Runtime environment                                                |
| `NG_APP_PUBLIC_URL`           | Canonical URL for SEO metadata                                     |
| `NG_ALLOWED_HOSTS`            | Comma-separated additional hostnames allowed for server rendering  |
| `NG_TRUST_PROXY_HEADERS`      | Comma-separated proxy headers to trust (empty by default)          |
| `METRICS_ENABLED`             | Set to `false` to disable `/api/metrics` (enabled by default)      |
| `OTEL_ENABLED`                | Set to `true` to enable OpenTelemetry traces (disabled by default) |
| `OTEL_SERVICE_NAME`           | Trace service name (defaults to `angular-template-fullstack`)      |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OTLP collector base URL for HTTP trace export                      |

Angular permits `localhost`, `127.0.0.1`, and `[::1]` by default. Set
`NG_ALLOWED_HOSTS` to the deployment hostnames (without ports), for example
`example.com,www.example.com`. Angular combines these with the local hosts and
validates hostnames used for rendering. Include internal hostnames used by
Kubernetes services and load-balancer health checks; wildcard subdomains such as
`*.example.com` are supported. Configure this variable in Docker too. An
incorrect host makes pages return HTTP 400, while `/api/health` still returns
200; check page requests as well as health checks when deploying.

Proxy headers are untrusted by default. Set `NG_TRUST_PROXY_HEADERS` only when
the app is behind a trusted proxy that overwrites them. Provide a
comma-separated list of `forwarded` or `x-forwarded-*` header names. Invalid
names stop the server at startup. See
[Angular's trusted proxy headers guidance](https://angular.dev/best-practices/security#configuring-trusted-proxy-headers).

---

## Docker

```bash
pnpm docker:dev
```

Uses `docker-compose.yml` with optional database and Redis profiles.

---

## Server Telemetry

`GET /api/metrics` exposes Prometheus request and Node process metrics. Block
public access to it at the proxy. Request IDs are accepted in `x-request-id`
when valid or generated by the server, and returned in the response. Production
requests are logged as JSON. To export server request traces, set
`OTEL_ENABLED=true` and configure the OTLP HTTP collector endpoint; the server
remains available if the collector is offline.

---

## Security Headers

`src/lib/security-headers.ts` is the header baseline: Content Security Policy,
Cross-Origin-Opener-Policy, Permissions-Policy, Referrer-Policy,
X-Content-Type-Options, and X-Frame-Options. `src/server.ts` sends them on every
response, including static assets and errors. HSTS is deployment-owned.

`pnpm test:e2e` also runs an axe-core accessibility check (serious and critical
violations fail) on the home and not-found pages in light and dark mode.

## Health Endpoint

`GET /api/health` returns a typed health payload from the SSR server. The home
page reads it through TanStack Query.

---

## Additional Resources

- [Angular documentation](https://angular.dev)
- [Angular SSR guide](https://angular.dev/guide/ssr)
