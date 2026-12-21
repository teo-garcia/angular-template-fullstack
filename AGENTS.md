# Angular app

Started from
[`angular-template-fullstack`](https://github.com/teo-garcia/angular-template-fullstack).
Setup, commands, and settings are in the README.

## Done means

- `pnpm check` passes.
- `pnpm test:e2e` passes after a visual or routing change. It runs axe on the
  home and not-found pages in light and dark; add each new page to that list.

## Gotchas

- `schema.d.ts` is generated from a backend's API document. After the backend
  changes, run `pnpm api:types`; types in `types.ts` follow from it.
- The browser calls `/api/v1` on this app, which forwards it to `API_BASE_URL`.
  Cookies and authorization are deliberately not forwarded; decide that when the
  project adds login.
- A new external script, font, image, or API host must be added to
  `src/lib/security-headers.ts`, or the browser blocks it.
- The app is zoneless: change state through signals, or the view does not
  update.
- `src/server.ts` renders pages on the server, where `window` and relative URLs
  do not exist.
- Keep per-visitor state out of module-level variables: the server shares them
  between requests. Create it in the injector, as `app.config.ts` does for the
  query cache.
