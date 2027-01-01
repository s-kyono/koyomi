# Koyomi for Google Calendar

> **One screen you built yourself, connected to the services you use.**

**English** | [日本語](README.ja.md)

Put your Google Calendar events anywhere in your Obsidian notes, and view, add, edit, and delete them there. Koyomi works on desktop and mobile. *Koyomi* (暦) is the Japanese word for "calendar".

The interface is in Japanese when Obsidian is set to Japanese, and in English for all other languages.

## Why Koyomi

Obsidian lets you shape both your notes and your workspace. If it can also be the doorway to other services, you can reach many features from one screen that you designed. Koyomi starts with the calendar, something you use every day.

Koyomi doesn't try to replace Google Calendar. Your events stay in Google Calendar, and Koyomi connects them to the notes where you need them.

## Features

| Feature | Details | Tested on a real device |
|:--|:--|:--|
| Today and tomorrow | Add a `gcal` block to any note | iPhone |
| Month calendar | Use the dedicated view or a `gcal-month` block. Shows calendar colors and holidays. Swipe to change months | iPhone |
| Add events | Title, time or all-day, location, notes, and color | iPhone |
| Edit and delete events | Change or remove an event from its details | iPhone |
| Notifications | Set them in Obsidian. Google Calendar delivers them | iPhone |
| Automatic refresh | When you open a note or return to the app | iPhone |
| Repeating events | Create them, change one occurrence, or delete one or all occurrences | Not yet |
| Time zones | Choose one when you add an event | Not yet |

Features marked "Not yet" pass automated tests but haven't been confirmed with a real Google Calendar. Try them with a test event first. Koyomi hasn't been tested on Windows or Android.

## Requirements

- Obsidian 1.11.4 or later
- A Google account
- Your own Google Cloud OAuth client. You create it once, and the setup takes several steps

## Get started

1. Follow the [Google setup guide](docs/google-setup.en.md) to connect your account.
2. Add one of these blocks to a note.

To show today's and tomorrow's events:

````markdown
```gcal
```
````

To show the month calendar:

````markdown
```gcal-month
```
````

To edit a block later, move the cursor into it with the arrow keys or switch to Source mode.

## Limitations

- Only Google Calendar is supported.
- Events aren't saved to your notes, so you can't search or query them.
- Guests, video meetings, and Google Tasks aren't supported. Use Google Calendar for these.

## Network use and privacy

- Koyomi connects to `accounts.google.com`, `oauth2.googleapis.com`, and `www.googleapis.com` to sign you in and to read and change your events.
- During sign-in, your browser also opens a static page on `s-kyono.github.io`. It passes Google's sign-in code back to Obsidian and doesn't store it. You can read [its source](docs/callback.html) or host your own copy.
- Your client secret and sign-in tokens are kept in Obsidian's `SecretStorage` on each device. They aren't written to `data.json`.
- Events are kept in memory only.
- There is no telemetry and no advertising. Your events are never sent to the developer.
- If you don't use Koyomi for seven days, it removes the sign-in tokens from that device.

## Use of internal Obsidian features

On iPhone, Koyomi changes the action of the bottom-right **+** button while a calendar is open. This relies on an undocumented part of Obsidian. If an Obsidian update breaks it, the button returns to its normal action.

## Verify a release

Starting with 1.1.0, you can check that the release files were built from this repository:

```bash
gh attestation verify main.js -R s-kyono/koyomi
```

## Quality

Koyomi treats correct time handling as seriously as security. Every release must pass the full test suite in several time zones, and checks that dates are correct in every time zone. See the [quality standards](docs/quality.md) (in Japanese).

## Feedback

Report problems and ideas in [Issues](https://github.com/s-kyono/koyomi/issues), in English or Japanese. Don't include your client secret or event details. See the [changelog](CHANGELOG.md) for what changed in each version.

## Contributing

Bug reports and pull requests are welcome, in English or Japanese. For a new feature, please open an issue first: Koyomi shares your Google Calendar with Obsidian, and doesn't aim to rebuild all of Google Calendar.

| Branch | Purpose | Create from | Open a pull request to |
|:--|:--|:--|:--|
| `main` | The released version | – | – |
| `develop` | The next version | `main` | `main` |
| `feature/<name>` | New features and other improvements | `develop` | `develop` |
| `bugfix/<name>` | Fixes for the released version | `main` | `main` |

1. Fork this repository and create a `feature/` or `bugfix/` branch.
2. Make your change, and add a test for it when you can.
3. Run the checks below, then open a pull request.

```bash
pnpm install
pnpm exec playwright install --only-shell chromium webkit # first time only
pnpm check   # lint, tests in four time zones, type check, build
pnpm test:ui # interface checks
```

Both checks must pass before a pull request can be merged. Only the owner ([@s-kyono](https://github.com/s-kyono)) merges into `main` and publishes releases. After a fix is merged into `main`, the owner also merges it into `develop`.

Never include your client secret, tokens, or real events in issues, pull requests, or tests.

## License

[MIT](LICENSE)

Google Calendar™ is a trademark of Google LLC. Koyomi isn't an official product of Google or Obsidian.
