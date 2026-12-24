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

![Pogo asking about selected lines in a pull request](https://github.com/user-attachments/assets/890394ae-83ed-49ff-8b42-933372f881af)

## Demo

https://github.com/user-attachments/assets/a15ca8f4-481b-4847-92db-4ec4de0d7808

## Install

Pogo works with GitHub and [T3 Code](https://t3.codes), in Chrome 127 or later.

[Add Pogo from the Chrome Web Store](https://chromewebstore.google.com/detail/ggdgaencdhcoblgbpbegicfpkbbjenck), then pin it to the toolbar.

To run a release by hand instead:

1. Download the zip from the [latest release](https://github.com/donleqt/pogo/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin Pogo to the toolbar.

## Actions

- **Ask about these lines**: drafts your question with the file, the lines and a link. Drag over code in the diff or click line numbers first, then type the question in the popup.
- **Open thread**: opens the thread without a message.
- **Babysit**: asks the thread to look after the pull request until it is ready to merge.
- **Catch up**: asks for a summary of where the pull request stands.
- **Handle my comments**: asks the thread to deal with the open review comments.
- **Improve evidence**: asks for better proof that the change works.

Add, edit, reorder or remove actions in the settings, behind the gear in the popup. An update never changes a list you edited. To get a new or changed action, edit the list yourself or restore the defaults.

**Open in**, also in the settings, picks T3 Code in the browser or the desktop app.

**Review requests** in the popup opens GitHub's list of pull requests waiting for your review.

**Show review count**, in the settings, puts the number of pull requests that ask you personally for a review on the Pogo icon and in the popup. It is off until you turn it on. It needs you to be signed in to GitHub in the same browser.

Press <kbd>Alt</kbd>+<kbd>P</kbd> to run the first action in the popup, or to type its question. Until you change the list, that is **Open thread**, or **Ask about these lines** when you have lines selected. Change the shortcut at `chrome://extensions/shortcuts`.

## Privacy

Pogo reads the address of the tab you are on and, on a pull request, which
lines are selected in the diff. It reads them only when you open it or press
its shortcut. Choosing an action opens a link that contains the pull request
address and the drafted message, if the action has one. The link goes to T3
Code's website or, if you choose the desktop app, straight to the app. The
message can name the file and the lines you selected and has the question you
type, never the code.

If you turn on **Show review count**, Pogo asks GitHub every few minutes, and
when you open it, how many pull requests wait for your review, using the login
your browser already has. Chrome's prompt says "read and change"; Pogo only
reads. The number stays in your browser. Turning the switch off removes the
access.

Pogo sends nothing else anywhere.

Pogo keeps your actions and settings in your browser. Its use of information
follows the Chrome Web Store User Data Policy, including the Limited Use
requirements.

No AI, no analytics, no tracking, no account.
