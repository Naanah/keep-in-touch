# Keep in Touch — Call Rotation Reminder

**Live App:** https://naanah.github.io/keep-in-touch/

A calm, lightweight web app that helps you stay in touch with elders, family, and friends without feeling overwhelmed by a giant list of people to call.

Instead of nagging you with everyone at once, **Keep in Touch** picks a small, weighted-random batch (1–5 people) from whoever is currently due, and automatically puts each person on a 1–4 week cooldown after you mark them as called.

## Features

- **Focused Weekly Batch:** View just 1–5 overdue contacts at a time, with **Shuffle List** and per-card **Swap** actions.
- **Priority-Based Cooldowns:**
  - **High** — every 1 week (7 days)
  - **Medium** — every 2 weeks (14 days)
  - **Normal** — every 3 weeks (21 days)
  - **Casual** — every 4 weeks (28 days)
- **Weighted Random Rotation:** Higher-priority and longer-overdue contacts are weighted more heavily while still feeling natural and varied.
- **One-Tap Undo & Call History Log:** Accidentally tapped *Mark Called*? Tap **Undo** right in the toast. Open any person's **History** to log calls with notes and review past check-ins.
- **Direct Call & WhatsApp Links:** Add a phone number (with country code) to get one-tap **Call** (`tel:`) and **WhatsApp** (`wa.me`) buttons right on the card.
- **Installable PWA & Offline Support:** Install **Keep in Touch** directly to your phone's home screen and use it offline via the built-in service worker.
- **Everyone Directory:** Filter by *All*, *Overdue / Ready*, or *On Cooldown*, search by name/relationship/note, sort by due date/priority/name, and track cooldown progress bars.
- **Private & Local-First:** Everything is stored in `localStorage` with one-click JSON backup export/import—no account, no backend, no tracking.

## Project Structure

```text
keep-in-touch/
├── index.html             # App markup, PWA meta tags & accessible modals
├── styles.css             # Warm cream/sage design system & responsive layout
├── rotation.js            # Pure date math, weighted picker, history & sanitization
├── app.js                 # UI controller, localStorage persistence & PWA hooks
├── manifest.webmanifest   # Installable web app manifest
├── sw.js                  # Offline-capable service worker
├── favicon.svg            # SVG app icon
├── icons/
│   ├── icon-192.png       # Home screen / PWA icon (192x192)
│   └── icon-512.png       # Splash / PWA icon (512x512)
├── tests/
│   └── rotation.test.js   # Zero-dependency Node unit tests
└── .nojekyll              # Serves static assets directly on GitHub Pages
```

## Run Locally

Open `index.html` directly in any browser, or serve the folder locally:

```bash
npx serve .
```

## Run Tests

Requires Node.js 18+:

```bash
node --test
```

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, pick `main` and `/ (root)`, then click **Save**.

## License

[MIT](LICENSE)
