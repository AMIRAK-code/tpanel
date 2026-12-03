# TPanel — Live Chat Auto-Translator

TPanel is a Manifest V3 browser extension for Chrome, Edge, and Brave that reads incoming messages on your chat screen, detects the other person's language automatically, and translates what you type after you pause — right inside the chatbox — plus gives you a floating **Top Translating Panel** with Auto-Detect.

## How It Works

1. **Reads the chat screen automatically**: Detects the other user's language in WhatsApp Web, Telegram Web, Discord, Slack, Messenger, Instagram DMs, live-chat widgets, and generic chat UIs.
2. **Pause → Select → Rolling Loader → Translate**: Type in any chatbox in your own language (e.g., English while talking to someone in Italian). Stop typing for **1 second** (configurable `0.5s – 5.0s`):
   - Your text is selected with a compact rolling spinner pill above it (`Translating to Italian…`).
   - It is translated in place into the chat partner's language (`Ciao, come stai?`).
   - Press **Enter** to send when ready, or click **Undo** (or press **Esc** / keep typing to cancel).
3. **Top Translating Panel with Auto-Detect**:
   - Shows the live `✨ Auto: <Language>` or `✨ Page: <Language>` badge (with `↻` rescan and manual language override).
   - Click **🌐 Page** to translate an entire webpage into your language (with live `%` progress and one-click **✓ Restore**), or highlight any text on any page to use the floating **🌐 Translate** bubble.
   - Expand **Translate ▾** for a quick two-way translator with **Auto-Detect**, **Swap (`⇄`)**, **Grab selected page text**, **Copy**, and **Insert in chat**.
4. **Chat mode for any app** (`Ctrl+Shift+1`): on a site TPanel doesn't recognise as a chat (an intranet, a CRM, a support desk…), press the shortcut or click **💬 Chat mode for this tab** in the popup. TPanel treats the box you're typing in as the chat input, reads the messages around it to find the language, and auto-translates when you pause, even if TPanel is switched off for that site. Press the shortcut again to stop.
5. **Quick translate in the popup**: type or paste anything into the toolbar popup and it's translated on any tab, including browser pages where extensions can't run. Copy it, or insert it into the page's message box.
6. **Works out of the box**: Uses free instant Google Translate by default with zero setup. Optionally add a **Gemini**, **OpenAI**, or **DeepL** API key in the extension popup for context-aware translations.

## Install in Chrome / Edge / Brave (Unpacked)

1. Download `tpanel-v1.0.0.zip` from the [latest release](https://github.com/AMIRAK-code/tpanel/releases/latest) and unzip it (or clone this repo).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the unzipped folder.

On first install, TPanel opens the interactive **Live Chat Playground** (`demo/chat-playground.html`) so you can test Italian, Spanish, Japanese, and French chats immediately. You can also open it anytime from the extension popup via **Open Live Chat Playground**.

## Keyboard Shortcuts

Change any of them at `chrome://extensions/shortcuts` (or the **Change shortcuts** link in the popup). The browser leaves a shortcut unset if it clashes with one of its own.

- `Ctrl+Shift+1` — Chat mode: treat the current tab as a chat and translate what you type
- `Alt+Shift+T` — Show / hide the Top Translating Panel
- `Alt+Shift+Y` — Translate the active chatbox immediately

## Development & Tests

Run the automated test suite (no external dependencies required):

```powershell
node --test tests/lang-detect.test.js tests/chat-scanner.test.js tests/input-controller.test.js tests/translator.test.js tests/extension-integrity.test.js
```

Regenerate PNG icons from `scripts/generate-icons.py`:

```powershell
python scripts/generate-icons.py
```

## Landing page & film

The marketing site lives in [`site/`](site/) (plain HTML/CSS/JS, no build step) along with a 28-second silent promo film (`site/assets/tpanel-film.mp4` / `.webm`). The film is rendered from [`site/video/scene.html`](site/video/scene.html) by [`site/video/render.cjs`](site/video/render.cjs). `wrangler.jsonc` is set up to serve `site/` as a static-assets Cloudflare Worker (`npx wrangler deploy`).
