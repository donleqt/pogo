# Pogo

A Chrome extension that opens the agent thread that owns the pull request in the current tab.

## Architecture

`page context -> actions -> thread bridge`

- `lib/page-context.ts` turns the current tab into typed facts. Only this file knows GitHub.
- `lib/actions.ts` holds the actions, read from stored settings. Add an action by adding one entry to the list. One with `{question}` in its message shows as a text box.
- `lib/thread-bridge.ts` sends a message to a pull request's thread. Only this file knows T3 Code.

The popup and the keyboard shortcut join the three. The settings screen (`entrypoints/options`) edits the stored actions and where threads open.

`lib/review-count.ts` puts the number of waiting reviews on the icon. `lib/page-context.ts` reads it from GitHub. The settings screen and the page after the first install (`entrypoints/welcome`) turn it on. Add no other layers.

## Rules

- Ask for `activeTab`, `scripting` and `storage` at install, and nothing else. The only optional access is the review count's: `alarms` and `https://github.com/*`, requested when the user turns it on and removed when they turn it off. The privacy section in the README must stay true.
- Only read GitHub, never write to it. When its answer is not clearly a count for a signed-in user, show no number.
- Use `scripting` only to read which lines are selected on the open pull request, and only when the user opens Pogo or presses its shortcut. Never put the selected code in a message or a link.
- Pogo never calls an AI model.
- UI text shows only what the user acts on: no protocols, endpoints or ids.
- Build UI from `components`, which shadcn generates. Add one with `pnpm dlx shadcn@latest add <name>` and leave the files as they come.
- Write the expression inline instead of naming it once. No wrappers that only forward.
- Omit file extensions in imports.
- Put a test next to its source. Use WXT's in-memory browser instead of mocks.

## Commands

- `pnpm format` fixes lint and format errors.
- `pnpm type-check`, `pnpm test` and `pnpm test:e2e` must pass.

Work is tracked in this repo's GitHub Issues.

After opening a pull request, comment `@coderabbitai review` on it. CodeRabbit does not review this repo on its own.

## Writing docs

- Write only what the reader needs to act. Cut a line if the doc still works
  without it.
- README follows a fixed layout: logo, up to three badges, one-line pitch,
  links, screenshot, demo video, install steps, one line per action.
