# Contributing to Loop

Thanks for helping improve Loop. Bug reports, design feedback, documentation fixes, and code contributions are welcome.

## Get started

Use Node.js 24 and npm. Follow the [local setup instructions](README.md#run-locally) to install dependencies and start the app. A local PostgreSQL database is useful when working on persistence or production room behavior. Spotify account sync requires your own Spotify client ID, as described in the README.

Before changing Next.js code, read the relevant guide in `node_modules/next/dist/docs/`. This project uses a version with API and convention changes.

## Make a change

1. Check existing issues before starting work. For a larger change, describe the behavior you intend to add or fix in an issue first.
2. Keep the change focused and include context in the pull request. For UI changes, include desktop and mobile screenshots. For behavior changes, explain how to reproduce the issue and how you verified the fix.
3. Add or update tests when changing search, Spotify import, or room synchronization behavior. Avoid including credentials, tokens, or personal playlist data in test fixtures or screenshots.
4. Run the relevant checks before opening a pull request.

```sh
node --test tests/*.test.mjs
npm run lint
npm run build
```

If a check cannot run locally, say which check was skipped and why in the pull request.

## Project map

- `src/app` contains pages, layouts, and API routes.
- `src/components` contains the player shell and screens.
- `src/hooks` and `src/stores` manage player interaction and state.
- `src/lib` holds shared services, including room and Spotify logic.
- `src/providers` contains the music provider integration.
- `prisma` contains the database schema and migrations.
- `tests` contains behavior tests.

## Pull requests

Describe the user facing change, link any related issue, and list the checks you ran. Keep unrelated formatting and generated files out of the change. Contributors and maintainers can discuss changes on the pull request before merging.
