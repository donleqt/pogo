---
name: verify
description: Run the built extension in a real browser to prove a change works. Use when asked to verify, reproduce, or screenshot the popup, an action, the box on the page, the settings screen, or the keyboard shortcut.
---

# Verify Pogo

`drive.ts` opens a page in Chromium with the built extension loaded, clicks
Pogo in the toolbar, and prints what the popup says and which link an action
opens. It can also ask about lines on the page, and change the actions on the
settings screen first. T3 Code never loads: that browser reaches only GitHub's
hosts.

## Set up

Run everything from the root of the checkout you changed.

```sh
pnpm install
pnpm exec playwright install chromium
```

## Drive

Build before every run. The driver loads `.output/chrome-mv3`, so a skipped
build tests the old code.

```sh
pnpm build
node .claude/skills/verify/drive.ts https://github.com/microsoft/playwright/pull/1 --click Babysit
```

This prints:

```text
page: https://github.com/microsoft/playwright/pull/1
popup: "microsoft/playwright #1\nOpen thread\nBabysit\nCatch up\nHandle my comments\nImprove evidence\nReview requests"
opened: https://app.t3.codes/new?pr=microsoft/playwright/1&prompt=Babysit%20this…
{ pr: 'microsoft/playwright/1', prompt: 'Babysit this pull request until…' }
```

| Option                      | Does                                                               |
| --------------------------- | ------------------------------------------------------------------ |
| `--click <name>`            | clicks that button in the popup; without it the popup is only read |
| `--on`                      | turns on asking and the review count first                         |
| `--ask <question>`          | turns them on, then asks in the box on the page, with no popup     |
| `--also '<lines>=<text>'`   | adds a question about other lines to the list before `--ask`       |
| `--done`                    | presses Done after that                                            |
| `--shortcut`                | presses Alt+P on the page instead of opening the popup             |
| `--lines <lines>`           | drags over code first                                              |
| `--numbers <lines>`         | clicks line numbers first                                          |
| `--text <text>`             | selects the paragraph with this text first                         |
| `--as <address>`            | gives the page this address after it loads                         |
| `--settings`                | opens the settings from the popup, prints the list and captures it |
| `--add '<name>=<message>'`  | adds an action                                                     |
| `--edit '<name>=<message>'` | changes that action's message                                      |
| `--drag '<name>=<other>'`   | drags an action to the place of another                            |
| `--up <name>`               | moves an action up one place with the keyboard                     |
| `--remove <name>`           | removes an action and confirms                                     |
| `--actions '<json>'`        | stores this list of actions first                                  |
| `--out <folder>`            | saves the captures there instead of `.output/verify`               |
| `--headed`                  | shows the browser window                                           |

Settings changes run in the order of the table. The popup is then opened again,
so one run proves that a change reaches the next click:

```sh
node .claude/skills/verify/drive.ts https://github.com/microsoft/playwright/pull/1 \
  --add 'Rebase=Rebase {url}' --edit 'Catch up=Summarise {url}' \
  --drag 'Rebase=Babysit' --up 'Improve evidence' --remove Babysit --click 'Catch up'
```

It prints `settings:` with Open thread, Rebase, Catch up, Improve evidence and
Handle my comments, and opens a link whose `prompt` starts with `Summarise`.

An example of stored actions:

```sh
node .claude/skills/verify/drive.ts https://github.com/microsoft/playwright/pull/1 \
  --actions '[{"appliesTo":"pull-request","label":"Rebase","message":"Rebase {url}"}]' --click Rebase
```

Lines are `<path>:R28..R30`: `R` is the new side, `L` the old one. One line is
`<path>:R28`, and `<path>:R28..<other path>:R2` drags into another file. A
renamed file goes by its new path. The page may need `/files` in its address:

```sh
node .claude/skills/verify/drive.ts "https://github.com/microsoft/playwright/pull/42420/files?diff=split" \
  --lines packages/playwright/src/reporters/perfetto.ts:R28..R30 --ask 'Why a type?'
```

The `prompt` starts with
`About packages/playwright/src/reporters/perfetto.ts, lines 28-30 at 1c2acd3:`
and ends with the question. Without `at <commit>`, the link is to the pull
request: GitHub was slow, refused, or shows other code at that commit.

With `--also`, repeated for each earlier question, the `prompt` starts with
`2 questions about this pull request.` and has them in the order of the diff:

```sh
node .claude/skills/verify/drive.ts "https://github.com/microsoft/playwright/pull/42420/files?diff=split" \
  --also 'packages/playwright/src/reporters/perfetto.ts:R60..R61=Why here?' \
  --lines packages/playwright/src/reporters/perfetto.ts:R28..R30 --ask 'Why a type?' --done
```

Signed out, GitHub shows a pull request's files on its classic page only, and a
commit on the newer one. To test the newer page, open the commit under the pull
request's address:

```sh
node .claude/skills/verify/drive.ts "https://github.com/microsoft/playwright/commit/1dea5150f4cb1ef1f394bd5423bd00423ff79e5c?diff=split" \
  --as https://github.com/microsoft/playwright/pull/42420/files \
  --numbers packages/playwright/src/reporters/perfetto.ts:R28..R30 --ask 'Why a type?'
```

Cover each case the change touches:

- **Pull request:** the popup lists the actions, and `pr` and `prompt` match.
  `Open thread` has no `prompt`.
- **Selected lines:** `--ask` with `--lines` and `--numbers`, each with `?diff=unified` and
  `?diff=split`, on the classic and the newer page. The message names the file,
  the lines and the link, and has no code in it.
- **Several questions:** `--also` with `--ask`. Edits, reloads, a push and two
  tabs are covered by `entrypoints/ask.content/list.e2e.ts`.
- **Text outside the diff:** with `--on --text`, `page.png` has no
  `Ask agent` button.
- **The switch:** the popup offers `Turn on Ask agent` under the actions. With
  `--on` that is gone. Open tabs, a redraw and an update are covered by `entrypoints/ask.content/ask.e2e.ts`.
- **Any other page**, such as
  `https://github.com/microsoft/playwright/issues/30000`: the popup says
  `Nothing to do here` and `--shortcut` prints `opened: nothing`.
- **Shortcut:** `--shortcut` opens the first action's link on a pull request.
  Check this before you trust an `opened: nothing`. With the switch on and lines
  selected it opens the box instead, so add `--ask`.
- **Settings:** the printed list matches the change, and the popup lists the
  actions in the same order. Restoring the defaults and restarting the browser
  are covered by `entrypoints/options/options.e2e.ts`.
- **Answers from T3 Code**, with the status in the corner: the driver does not
  cover it. The e2e tests do, with the stand-in in `test/t3-code.ts`. When T3
  Code changes, test against a real one: `t3 serve` with its own `--base-dir`,
  `--host 127.0.0.1` and a free port, and `MAP 127.0.0.1:3773 127.0.0.1:<port>`
  first in the browser's `--host-resolver-rules`. Never use the user's own.
- **Desktop app:** only the same e2e file covers it. The driver never chooses
  it, because the link would start the real app. No test sees Chrome's question
  before the app opens. To see it, build with a made-up scheme that a harmless
  app handles, and use a headed browser. Check Chrome 159 or older too, because
  160 changed when it offers to remember the answer.

For a bug fix, run the same command on the base branch's build first and show
that it fails there.

## Capture

Every run overwrites `page.png`, and a popup run also overwrites
`popup-light.png` and `popup-dark.png`. `--ask` adds a light and a dark picture
each of `selected`, `asked` and `opened`, and `--done` adds `done.png`. A settings run adds `settings-light.png`
and `settings-dark.png`, and `add.png`, `edit.png`, `drag.png` and `remove.png`
for the changes it makes. Give each run its own `--out` to keep
both sides of a before and after. Look at each picture before you use it, and
attach it to the pull request; `.output` is ignored by git.

## Traps

- **GitHub answers 429 after a burst of signed-out requests**, and the message
  then links to the pull request. Run one or two at a time, and try again after
  a minute.
- **Blank lines at the end of a drag are left out**, so the message can name
  fewer lines than you dragged over.
- **The number must be a pull request's.** GitHub redirects `/pull/<n>` to
  `/issues/<n>` when it is an issue, and the popup then says
  `Nothing to do here`. Check the `page:` line. Private repos show a 404,
  because the browser is signed out.
- **`context.route` does not stop the T3 Code tab.** Its first request leaves
  before Playwright attaches. Keep the block in `--host-resolver-rules`, and
  read the link from the browser's target list: the blocked tab's `page.url()`
  is `chrome-error://chromewebdata/`.
- **Block hosts with `127.0.0.1:9`, not `~NOTFOUND`.** A name that does not
  resolve makes Chrome look up `google.com` to test the connection.
- **Playwright cannot see the popup.** It is missing from `context.pages()` and
  from page screenshots and videos. The driver reaches it through the
  browser's DevTools session.
- **A 2x scale shrinks the headless screen.** `--force-device-scale-factor=2`
  leaves 400 by 300 points, which cuts off the fourth action. Set the scale in
  `--screen-info` with a larger screen.
- **`popup.html` opened as a tab proves nothing.** It becomes the current tab,
  so it never finds the pull request.
- **Signed in, the newer page has hashed class names.** Find things by its
  `data-` attributes, and keep the made-up pages in `test/diff-page.ts` like it.
- **Lines far away are not on the newer page.** On a large diff it draws only
  what is near, so `--lines` finds nothing further down. Use a small one.
- **`keyboard.press` never fires the shortcut.** The driver sends a raw key
  event with macOS's own code for P. Change both key codes when the shortcut
  changes. Other systems are untested.
