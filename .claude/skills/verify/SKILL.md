---
name: verify
description: Run the built extension in a real browser to prove a change works. Use when asked to verify, reproduce, or screenshot the popup, an action, or the keyboard shortcut.
---

# Verify Pogo

`drive.ts` opens a page in Chromium with the built extension loaded, clicks
Pogo in the toolbar, and prints what the popup says and which link an action
opens. T3 Code never loads: that browser reaches only GitHub's hosts.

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
popup: "microsoft/playwright #1\n\nBabysit"
opened: https://app.t3.codes/new?pr=microsoft/playwright/1&prompt=Babysit%20this…
{ pr: 'microsoft/playwright/1', prompt: 'Babysit this pull request until…' }
```

| Option               | Does                                                                |
| -------------------- | ------------------------------------------------------------------- |
| `--click <label>`    | runs the action with that button; without it the popup is only read |
| `--shortcut`         | presses Alt+P on the page instead of opening the popup              |
| `--actions '<json>'` | stores this list of actions first                                   |
| `--out <folder>`     | saves the captures there instead of `.output/verify`                |
| `--headed`           | shows the browser window                                            |

An example of stored actions:

```sh
node .claude/skills/verify/drive.ts https://github.com/microsoft/playwright/pull/1 \
  --actions '[{"appliesTo":"pull-request","label":"Rebase","message":"Rebase {url}"}]' --click Rebase
```

Cover each case the change touches:

- **Pull request:** the popup lists the actions, and `pr` and `prompt` match.
- **Any other page**, such as
  `https://github.com/microsoft/playwright/issues/30000`: the popup says
  `Nothing to do here.` and `--shortcut` prints `opened: nothing`.
- **Shortcut:** `--shortcut` opens the first action's link on a pull request.
  Check this before you trust an `opened: nothing`.

For a bug fix, run the same command on the base branch's build first and show
that it fails there.

## Capture

Every run overwrites `page.png`, and a popup run also overwrites
`popup-light.png` and `popup-dark.png`. Give each run its own `--out` to keep
both sides of a before and after. Look at each picture before you use it, and
attach it to the pull request; `.output` is ignored by git.

## Traps

- **The number must be a pull request's.** GitHub redirects `/pull/<n>` to
  `/issues/<n>` when it is an issue, and the popup then says
  `Nothing to do here.` Check the `page:` line. Private repos show a 404,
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
- **`popup.html` opened as a tab proves nothing.** It becomes the current tab,
  so it never finds the pull request.
- **`keyboard.press` never fires the shortcut.** The driver sends a raw key
  event with macOS's own code for P. Change both key codes when the shortcut
  changes. Other systems are untested.
