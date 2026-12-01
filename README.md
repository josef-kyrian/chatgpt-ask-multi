# Ask ChatGPT Multi

> Quote selected passages at your cursor, add comments, and send everything as one ChatGPT message.

A Chrome extension that adds a green **📎 Quote** button next to selected text on ChatGPT. Click it or press **`>`** to insert the passage at your last cursor position in the composer. The quote keeps literal Markdown markers, leaves one blank line for your comment, and scrolls the prompt editor to the insertion cursor.

This is [josef-kyrian/chatgpt-ask-multi](https://github.com/josef-kyrian/chatgpt-ask-multi), a fork of [pranay0064/chatgpt-ask-multi](https://github.com/pranay0064/chatgpt-ask-multi).

No side panel or API key. You send the finished message yourself, using ChatGPT's normal Send button. ChatGPT's native **Ask ChatGPT** popup remains available.

## Changes in this fork

- **Insert at the remembered cursor.** Quote a passage while keeping your insertion point in the draft, including in the middle of existing text.
- **Preserve the draft.** Insertion uses the editor's paste handler, preserving existing formatting, quotes, blank lines, and undo history.
- **Keep literal Markdown.** Quoted lines use literal `>` markers, with one blank line between the quote and your next comment.
- **Quote with `>`.** The shortcut uses the character produced by your keyboard layout and takes priority over ChatGPT's automatic composer focus.
- **Keep the caret visible.** After insertion, the prompt editor scrolls to the caret, including when ChatGPT wraps pasted text in inline elements.

## Why

When a reply has several passages you want to discuss, you can collect the quotes and your comments in a single draft. Select a passage, quote it, write your comment, and repeat before sending.

The upstream demo shows the basic select-and-quote workflow:

![Upstream demo: selecting passages and collecting quotes and comments in the composer](docs/demo.gif)

## Install

Build this fork and load it as an unpacked extension:

```bash
git clone https://github.com/josef-kyrian/chatgpt-ask-multi.git
cd chatgpt-ask-multi
npm ci
npm run build
```

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and choose this repository's **`dist/`** directory.
4. Open or refresh your ChatGPT tab.

The source files need a build before Chrome can load them. `dist/` is generated locally and is not committed to Git.

The original [Chrome Web Store listing](https://chromewebstore.google.com/detail/gfimipjodfpoeocpboomepjgmocigfjb) belongs to the upstream project. Use the build above to install this fork's changes.

### Updating an existing unpacked installation

```bash
git pull --ff-only
npm ci
npm run build
```

Then click the extension's **Reload** button on `chrome://extensions` and **refresh your ChatGPT tab**. Both reloads are needed to use the updated content script.

## Usage

### The basic flow

1. Place the caret where you want the quote in your draft. Add a new line first if you want it below existing text.
2. In a ChatGPT reply, **select a passage** of at least two characters, then click **📎 Quote** or press **`>`**.
3. The composer now contains:

   ```text
   > your selected passage

   ▮
   ```

   The quote is followed by one empty line, with the caret on the next line ready for your comment.
4. Type your comment or question. Repeat from step 1 to add more quotes and comments.
5. Hit ChatGPT's normal **Send** button when the draft is ready.

Quotes are inserted at your last cursor position in the composer. If you haven't placed the cursor yet, they are added at the end. The `>` characters remain literal text in the draft, with one blank line before your next comment. Existing quotes, formatting, and blank lines are preserved.

In a long draft, the composer keeps the insertion cursor visible instead of jumping to the beginning. This also applies when you insert a quote in the middle of the draft.

### Keyboard shortcut

Use whichever key combination types **`>`** on your keyboard layout. The shortcut works with mouse or keyboard selections outside editable fields, even if ChatGPT keeps focus in the composer or moves it there when a modifier key is pressed.

Without a selected passage outside an editable field, `>` remains ordinary typing. Holding the shortcut inserts a single quote without repeated quotes or stray `>` characters.

ChatGPT's native **Ask ChatGPT** popup is separate from this extension's **📎 Quote** action and is left unchanged.

### Example

Starting from a ChatGPT reply like:

```text
• MergeTree stores files as marks, columns, checksums
• Bloom filters work by hashing into bitmaps
• Query planner chooses between full scans and index scans
```

After three quote-and-comment cycles, your composer looks like:

```text
> MergeTree stores files as marks, columns, checksums

how are marks computed?

> Bloom filters work by hashing into bitmaps

which hash function does ClickHouse use?

> Query planner chooses between full scans and index scans

when does it prefer full scans?
```

Send all the quotes and comments together as one message.

---

## Privacy

- **No API key.** The extension uses your existing chatgpt.com browser session, same as clicking around the site manually.
- **No data leaves your browser.** Your selections and messages go only to chatgpt.com — exactly where they'd go if you typed them by hand. The extension has no servers, no telemetry, no analytics.
- **No tracking.** No background requests, no bundled SDKs. The runtime code is in [src/content.ts](src/content.ts) and [src/composer.ts](src/composer.ts).
- **Host permissions** are limited to `chatgpt.com` and `chat.openai.com`. The extension does nothing on any other site.
- **Memory only.** Selections and remembered cursor positions stay in page memory. The extension neither reads nor changes the system clipboard and does not use browser storage.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

---

## Troubleshooting

**The 📎 Quote button never appears.**
Make sure you've selected at least 2 characters and that the extension is enabled on chatgpt.com. Check Chrome DevTools → Console for errors. If the button never shows, the content script isn't running — reload the extension on `chrome://extensions` and refresh chatgpt.com.

**Existing quotes or formatting get changed.**
Quote inserts new Markdown text through the editor's paste handler instead of replacing the entire draft with plain text. After rebuilding, reload the extension and refresh chatgpt.com to pick up the updated content script.

**The `>` shortcut types into the prompt instead of quoting.**
Select at least two characters outside an editable field. Confirm you built this fork, reloaded the unpacked extension, and refreshed the ChatGPT tab. The shortcut matches the resulting `>` character on your keyboard layout.

**A quote is inserted, but the caret stays out of view.**
Reload the extension and refresh ChatGPT after building. Caret measurement handles the inline wrappers ChatGPT adds around pasted text, and scrolling follows the nested prompt containers. If it still fails on the current build, report it in this fork's [issues](https://github.com/josef-kyrian/chatgpt-ask-multi/issues).

**The button says "Quote failed".**
Check the button's tooltip. If no single message box is available, make sure your chat has one visible, editable composer and try again. If the editor did not accept the paste, click in the message box, select the passage again, and retry. If it persists, the editor integration may need updating after a ChatGPT change.

**The composer selector stopped working after a chatgpt.com update.**
The extension is small and there's one place to fix it: the `findComposer` helper at the top of [src/content.ts](src/content.ts). PRs welcome.

**I want to quote from outside chatgpt.com (e.g. a docs page).**
Not supported. The extension only runs on chatgpt.com itself.

---

## How it works (for contributors)

- Content script runs only on `chatgpt.com` / `chat.openai.com`, starting at `document_start` (see `manifest.json`)
- `mouseup` listener watches for text selections and shows a small **📎 Quote** button positioned just below the selection's bounding box; pressing `>` with a selection outside editable fields invokes the same quote action
- Keyboard events are captured on `window` before ChatGPT can redirect typing to the composer. A selection outside editable fields takes precedence over focus; it is also retained during a modifier-key combination in case focus moves before `>` arrives
- Selection changes remember the cursor for the focused composer editor. Quote resolves the destination at insertion time: it accepts exactly one visible, writable editor identified by `#prompt-textarea` or `[data-composer-input]`, never an unrelated form field or a hidden composer copy
- Click handler calls `composer.insertQuote`, which restores that cursor and dispatches a paste containing an ordinary paragraph with literal Markdown quote markers and two trailing hard line breaks
- The editor applies the insertion through its own paste handler, preserving existing document structure and undo history; plain textarea editors receive a Markdown blockquote through `setRangeText`
- After rich-text insertion, caret visibility is checked over two animation frames. Measurement follows adjacent nodes outside pasted inline wrappers when the collapsed range has no rectangle; nested composer containers scroll only far enough to reveal the caret
- Quoted text is escaped through DOM text nodes; the system clipboard is neither read nor modified
- We deliberately do **not** touch ChatGPT's own "Ask ChatGPT" popup — users who want the native single-quote behavior still have it

Selection and button handling live in [src/content.ts](src/content.ts); cursor tracking and insertion live in [src/composer.ts](src/composer.ts).

---

## Development

```bash
npm ci
npx tsc --noEmit # TypeScript checks
npm run dev     # rebuild on every save
npm run build   # one-shot production build into dist/
```

After a rebuild, hit the reload arrow on `chrome://extensions` and refresh your chatgpt.com tab.

---

## Roadmap / ideas

Open to PRs on any of these:

- [x] Keyboard shortcut (`>`) to insert the current selection without clicking the popup
- [ ] Support selections from arbitrary web pages, with their source URL included in the quote
- [ ] Edit/remove individual quote blocks from inside the composer
- [ ] Firefox port (MV3 differences to sort out)

---

## Contributing

Open issues and pull requests in [this fork](https://github.com/josef-kyrian/chatgpt-ask-multi). Keep changes scoped so the extension stays small and auditable. All repository content, including code comments, documentation, and user-facing text, is written in English; see [AGENTS.md](AGENTS.md).

---

## Disclaimer

Not affiliated with, endorsed by, or sponsored by OpenAI. "ChatGPT" is a trademark of OpenAI. This extension automates clicks and text entry on `chatgpt.com` inside your own browser session — no different, technically, from typing faster. You are responsible for making sure your usage complies with OpenAI's Terms of Service.

---

## License

[MIT](LICENSE) — do what you want, no warranty.
