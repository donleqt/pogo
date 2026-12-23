# Contributing

Open an issue before a large change.

## Set up

Install [mise](https://mise.jdx.dev), then:

```sh
mise install
pnpm install
pnpm dev
```

`pnpm dev` opens a browser with Pogo loaded.

## Before you open a pull request

```sh
pnpm format
pnpm type-check
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

Give the pull request a [Conventional Commits](https://www.conventionalcommits.org) title, such as `feat: add a review action`. It becomes the changelog entry.

[AGENTS.md](AGENTS.md) describes how the code is laid out.
