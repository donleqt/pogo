# Pogo

A Chrome extension that opens the agent thread that owns the pull request in the current tab.

## Architecture

`page context -> actions -> thread bridge`

- `lib/page-context.ts` turns the current tab into typed facts. Only this file knows GitHub.
- `lib/actions.ts` holds the actions, read from stored settings. Add an action by adding one entry to the list.
- `lib/thread-bridge.ts` sends a message to a pull request's thread. Only this file knows T3 Code's links.
- `lib/t3-code.ts` reads from T3 Code on this computer what the agent does in the pull request's thread, the last thing it said, and what became of the drafted questions. Only this file knows its API, and only the background script calls it. The rest gets a status, a title and a reply.

The popup and the keyboard shortcut join the three. The settings screen (`entrypoints/options`) edits the stored actions and where threads open.

`entrypoints/ask.content` draws the "Ask agent" button at the selected lines on GitHub, its box and the listed questions under them, and one element in the bottom right corner, each inside a shadow root. In the corner (`agent-corner.tsx`) is the status of the thread, a small button that opens a panel, with one at its end that opens the thread, on every page of a pull request. Listed questions take its place on the pages with code: before the draft as the composer (`composer.tsx`), with the questions, a note for all of them and the draft button, and after it with what the agent does with them. `use-agent.ts` has the one timer that asks for all of it, and only while the user looks. `use-placement.ts` keeps the corner clear of GitHub's own chat. Pogo's buttons and keys take only events with `isTrusted`, because a script on the page can send others. `lib/page-context.ts` reads the lines and finds their place on the page, and `spot.ts` puts the button next to the pointer. `use-keys.ts` keeps what the user types from GitHub's shortcuts. The background script passes the questions to the thread bridge. `lib/ask.ts` adds the script to GitHub's pages and takes it away. The script names no `matches` of its own, because WXT turns them into access at install.

`lib/question-list.ts` holds the rules of the list and its message. A question goes on the list before it is drafted, also when it is the only one. The note ends the message and counts toward its limit. The page saves it when the user stops typing, not on every key. Only the background script writes the list, through `lib/ask.ts` and one change at a time, so two tabs never lose each other's questions. Of two notes, the last one saved stays. The lists are in `storage.local`, so an update of Pogo keeps them, one per pull request, until the user presses Done or Chrome starts again. Turning Pogo off at `chrome://extensions` ends them too. An update before a pull request is loaded again can keep them until Done or the next start with Pogo on.

`lib/review-count.ts` puts the number of waiting reviews on the icon. `lib/page-context.ts` reads it from GitHub.

One switch, `lib/access.ts`, turns on both asking and the count. It is Chrome's own permission, with no stored setting next to it. The settings screen, the popup and the page after the first install (`entrypoints/welcome`) show it.

A second switch, in the settings only, is the connection in `lib/t3-code.ts`, also with no stored setting next to it. Add no other layers.

## Rules

- Ask for `activeTab`, `scripting` and `storage` at install, and nothing else. The only optional access is the switch's: `alarms` and `https://github.com/*`, requested when the user turns it on and removed when they turn it off. After a change to the on-page script, check that the built manifest has no `host_permissions` and no `content_scripts`. The privacy section in the README must stay true.
- `127.0.0.1` and `localhost`, over http, are allowed only for the **Answers from T3 Code** switch, by the owner's decision. It needs no permission. Ask T3 Code for `orchestration:read` and accept nothing else, call only what reads, and check which program answers before it gets a code or a token.
- The key, the token and the code stay in the background script and its database. Pogo's own page may only pass on the code the user pasted. Never put them in `chrome.storage`, which the script on GitHub's pages can read, or in a page, a link, a log or an error.
- The agent's reply is text from outside. Keep it out of storage, and show it without its HTML, images or any link that is not `https:`.
- Only read GitHub, never write to it. When its answer is not clearly a count for a signed-in user, show no number.
- When the switch is on, Pogo may run on GitHub pages, read which lines are selected on a pull request, and draw its own button, box, questions and corner there. Once the box is open, it may also read the diff's commits and the file asked about from GitHub. When a pull request with listed questions is loaded, it may read their files again, once each. Use `scripting` only for that. Pogo never posts to GitHub, and neither the code nor a hash of it goes in a message, a link, storage or a log.
- Name a commit in a message only when every line GitHub has drawn of that file, as far as Pogo can read it, reads the same there. Otherwise link to the pull request.
- Show a listed question under its lines only while they read the same as when it was asked. Otherwise show it at the top of its file.
- Pogo never calls an AI model.
- UI text shows only what the user acts on: no protocols, endpoints or ids.
- Build UI from `components`, which shadcn generates. Add one with `pnpm dlx shadcn@latest add <name>` and leave the files as they come.
- Write the expression inline instead of naming it once. No wrappers that only forward.
- Omit file extensions in imports.
- Put a test next to its source. Use WXT's in-memory browser instead of mocks.

## Commands

- `pnpm format` fixes lint and format errors.
- `pnpm type-check`, `pnpm test` and `pnpm test:e2e` must pass.

Releases go to the Chrome Web Store through `.github/workflows/store.yml`. Approve its `chrome-web-store` deployment only once the owner said yes to that release and the store draft is checked.

A bot opens the release pull request, so CI does not run on it. Close and reopen it as the owner to start the checks.

Work is tracked in this repo's GitHub Issues.

After opening a pull request, comment `@coderabbitai review` on it. CodeRabbit does not review this repo on its own.

## Writing docs

- Write only what the reader needs to act. Cut a line if the doc still works
  without it.
- README follows a fixed layout: logo, up to three badges, one-line pitch,
  links, demo video, intro link, install steps, one line per action.
