# LinkedIn — I Know This Person

![I Know This Person](promo.png)

A Chrome extension that helps you mark people you actually know on LinkedIn, so when you're looking at mutual connections, you can instantly find the ones who can actually make intros.

## What it does

- **Mark people you know** — A small toggle button appears next to every person's name on LinkedIn. Click it to mark them.
- **Visual indicators** — Known people get a green checkmark badge and a subtle green highlight on their card, so they stand out at a glance.
- **Sort to top** — On any page with a list of people (search results, mutual connections, People You May Know), known people are automatically sorted to the top.
- **Cross-page search (opt-in)** — On mutual connections pages, the extension can fetch all pages of results in the background and pull anyone you know to the top of page 1. Enable this in the popup settings. Note: this fetches LinkedIn pages in the background, which may go against LinkedIn's terms of service.
- **Profile page button** — When viewing someone's profile, a prominent "Mark as Known" button appears so you can tag them.
- **Popup** — Click the extension icon to see a searchable list of everyone you've marked, with quick links to their profiles.
- **Syncs across devices** — Data is stored in Chrome's sync storage, so your marks follow you to any Chrome instance where you're signed in.

## Install

1. Clone this repo or [download the ZIP](../../archive/refs/heads/master.zip)
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode** (toggle in the top right)
4. Click **Load unpacked**
5. Select the `linkedin_extension` folder

## How it works

The extension runs a content script on LinkedIn that:

1. Finds all profile links (`/in/username`) on the page
2. Injects a toggle button next to each person's name
3. Stores marked people in `chrome.storage.sync` (slug + display name)
4. Uses a MutationObserver to handle LinkedIn's dynamic content loading
5. Optionally fetches other pages in the background to find known people across all results (off by default)

## Privacy

- **No API keys or credentials** — the extension doesn't authenticate with anything
- **No external servers** — all data stays in Chrome's sync storage (synced via your Google account)
- **No tracking or analytics** — the extension doesn't phone home
- **Minimal permissions** — only requests `storage` access
- The extension can optionally fetch other LinkedIn pages using your existing session to find known people across paginated results. This feature is off by default and can be enabled in the popup settings.

## License

MIT
