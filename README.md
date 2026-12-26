<div align="center">

# <img align="top" width="44" src="assets/icon.svg" alt=""> Pogo

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ggdgaencdhcoblgbpbegicfpkbbjenck?label=chrome%20web%20store&labelColor=black&color=6d3bf5)](https://chromewebstore.google.com/detail/ggdgaencdhcoblgbpbegicfpkbbjenck)
[![release](https://img.shields.io/github/v/release/donleqt/pogo?labelColor=black&color=6d3bf5)](https://github.com/donleqt/pogo/releases/latest)
[![CI](https://github.com/donleqt/pogo/actions/workflows/ci.yml/badge.svg)](https://github.com/donleqt/pogo/actions/workflows/ci.yml)
[![license | MIT](https://img.shields.io/badge/license-MIT-6d3bf5?labelColor=black)](LICENSE)

Jump from the pull request you're looking at to the agent thread that owns it.

[Install](#install) •
[Actions](#actions) •
[Privacy](#privacy) •
[Contributing](CONTRIBUTING.md) •
[Releases](https://github.com/donleqt/pogo/releases)

</div>

![Asking about selected lines in a pull request with Pogo](https://github.com/user-attachments/assets/b10e4811-e796-45fe-8851-6f3394256f60)

## Demo

https://github.com/user-attachments/assets/9a236439-a5ac-48ad-ab1c-12ab7c570050

## Install

Pogo works with GitHub and [T3 Code](https://t3.codes), in Chrome 127 or later.

[Add Pogo from the Chrome Web Store](https://chromewebstore.google.com/detail/ggdgaencdhcoblgbpbegicfpkbbjenck), then pin it to the toolbar.

To run a release by hand instead:

1. Download the zip from the [latest release](https://github.com/donleqt/pogo/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin Pogo to the toolbar.

## Actions

- **Ask agent**, on the page: drafts your question with the file, the lines and a link. Drag over code in the diff or click a line number, then click the **Ask agent** button that appears there. Type, press <kbd>Enter</kbd> to add the question, and <kbd>Enter</kbd> again to draft it. Turn it on in the popup or the settings. Your question stays under its lines until you press **Done** or ask the next one.
- **Several questions**: ask about more lines before that second <kbd>Enter</kbd>, and add text for all of them in the bottom right corner. One message has everything.
- **Open thread**: opens the thread without a message.
- **Babysit**: asks the thread to look after the pull request until it is ready to merge.
- **Catch up**: asks for a summary of where the pull request stands.
- **Handle my comments**: asks the thread to deal with the open review comments.
- **Improve evidence**: asks for better proof that the change works.

Add, edit, reorder or remove actions in the settings, behind the gear in the popup. An update never changes a list you edited, with one exception: actions that use `{question}`, `{file}`, `{lines}` or `{link}` are removed, because you now ask about lines on the page. To get a new or changed action, edit the list yourself or restore the defaults.

**Open in**, also in the settings, picks T3 Code in the browser or the desktop app.

**Review requests** in the popup opens GitHub's list of pull requests waiting for your review.

**Ask agent and review count**, in the settings, is one switch for both. The count is the number of pull requests that ask you personally for a review, on the Pogo icon and in the popup. It needs you to be signed in to GitHub in the same browser. The switch is off until you turn it on.

**Answers from T3 Code**, in the settings, shows in the corner of a pull request what your agent is doing there. Click it for the last answer, or the icon at its end for the thread. T3 Code has to run on the same computer. The switch is off until you turn it on and connect with a code from T3 Code.

Press <kbd>Alt</kbd>+<kbd>P</kbd> with lines selected to ask about them, once **Ask agent** is on. Otherwise it runs the first action in the popup, which is **Open thread** until you change the list. Change the shortcut at `chrome://extensions/shortcuts`.

## Privacy

Pogo reads the address of the tab you are on when you open it or press its
shortcut. Choosing an action opens a link that contains the pull request
address and the drafted message, if the action has one. The link goes to T3
Code's website or, if you choose the desktop app, straight to the app.

If you turn on **Ask agent and review count**, Chrome's prompt says "read and
change" for GitHub. Pogo then does three things there:

- Its script loads on GitHub pages and does nothing outside pull requests. On a
  pull request it reads which lines you select and draws its own buttons, box
  and list of questions. What you type there is part of the page, so GitHub
  could read it. The drafted message names the files and the lines, links to
  them and has the questions and the text you type, never the code. Pogo never
  posts to GitHub.
- When you ask about lines, it reads from GitHub which commits the diff compares
  and the file you ask about, to link to the exact commit. When you load a pull
  request that still shows your questions, it reads their files again, to show
  each question at the right lines. The files never leave the page.
- It asks GitHub every few minutes, and when you open Pogo, how many pull
  requests wait for your review, using the login your browser already has. The
  number stays in your browser.

Turning the switch off removes the access, and the script stops in every tab.

If you turn on **Answers from T3 Code** and connect:

- The key Pogo gets can read all your threads in T3 Code on this computer. It
  cannot send or change anything, and Pogo refuses a key that can.
- Pogo uses it to look up the threads linked to a pull request: when you open
  Pogo there and, with **Ask agent** on, for as long as you have the pull
  request in front of you. That is every 30 seconds, and every few seconds while
  the agent works, waits for you or has your drafted questions. It never asks
  for a tab you are not looking at.
- It reads the messages of those threads only to show the last answer when you
  open it, and to find your drafted questions and their answer. It never opens
  your other threads.
- The key stays in Pogo's own storage in your browser, where no web page can
  read it. An answer is never saved.
- What Pogo shows on the pull request is part of the page, so GitHub could read
  it: what the agent is doing and, while you have it open, the name of the
  thread, the last answer and the names of your first two actions.
- Pogo talks only to T3 Code on this computer, never to another one.

To end it, turn the switch off or press **Disconnect**. Pogo then forgets the
key at once. Remove its entry in T3 Code too, under **Settings → Sharing &
access → Authorized clients**.

Pogo sends nothing else anywhere.

Pogo keeps your actions and settings in your browser. It also keeps the
questions you add there and the text you type for all of them, with the files,
line numbers and links but never the code, until you press **Done** or Chrome
starts again. Once they are drafted, your next question replaces them. Text you
typed too late for a draft stays for the next one. Turning Pogo off at
`chrome://extensions` ends the list too. If Chrome updates Pogo before you load
a pull request again, the list may stay until you press **Done** or Chrome next
starts with Pogo on. Pogo's use of information follows the Chrome Web Store User
Data Policy, including the Limited Use requirements.

No AI, no analytics, no tracking, no account.
