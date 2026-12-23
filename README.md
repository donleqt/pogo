<div align="center">

# <img align="top" width="44" src="assets/icon.svg" alt=""> Pogo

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

![Pogo open on a pull request](https://github.com/user-attachments/assets/c1b40ee9-f8fd-464f-b02e-4a85b0c20965)

## Demo

https://github.com/user-attachments/assets/ddfd5319-5a07-43e6-85cc-c5be1bce2caf

## Install

Pogo works with GitHub and [T3 Code](https://t3.codes).

1. Download the zip from the [latest release](https://github.com/donleqt/pogo/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin Pogo to the toolbar.

## Actions

- **Babysit**: asks the thread to look after the pull request until it is ready to merge.
- **Catch up**: asks for a summary of where the pull request stands.
- **Handle my comments**: asks the thread to deal with the open review comments.
- **Improve evidence**: asks for better proof that the change works.

Add, edit, reorder or remove actions in the settings, behind the gear in the popup.

**Review requests** in the popup opens GitHub's list of pull requests waiting for your review.

Press <kbd>Alt</kbd>+<kbd>P</kbd> to run the first action. Change the shortcut at `chrome://extensions/shortcuts`.

## Privacy

Pogo reads the address of the tab you are on, and only when you open it or
press its shortcut. Choosing an action opens a link in your agent app that
contains the pull request address and the drafted message. Pogo sends nothing
else anywhere. No analytics, no tracking, no account.
