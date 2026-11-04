# Privacy Policy — Ask ChatGPT Multi

**Last updated:** 2026-11-04

## Summary

This extension collects nothing, transmits nothing, and stores nothing outside your browser.

## What the extension does

- Runs only on `chatgpt.com` and `chat.openai.com`
- When you click the extension's **📎 Quote** button or press **`>`** with text selected outside editable fields, it reads that selection and inserts it into the ChatGPT composer as a Markdown quote
- It remembers the last cursor position for each composer while the page is open; it does not change the native **"Ask ChatGPT"** popup or read or modify the system clipboard
- That's the entire operation

## What the extension does not do

- Does not send any data to any server operated by the extension author
- Does not include any analytics, telemetry, or tracking SDKs
- Does not read or modify any page other than ChatGPT
- Does not access your clipboard, cookies, history, passwords, downloads, or any browser storage
- Does not use `chrome.storage`, `chrome.cookies`, or background network requests

## What data goes to chatgpt.com

The same data that would go there if you typed manually: whatever you put in the composer and click Send. The extension is a text-entry helper; it has no influence on what chatgpt.com does with your messages. Refer to [OpenAI's privacy policy](https://openai.com/policies/privacy-policy) for how they handle ChatGPT conversations.

## Source

The extension is open source ([GitHub](https://github.com/josef-kyrian/chatgpt-ask-multi)), based on the [upstream project](https://github.com/pranay0064/chatgpt-ask-multi). Its runtime code is in `src/content.ts` and `src/composer.ts`, so you can audit everything it does.

## Contact

Questions or concerns: open an issue at <https://github.com/josef-kyrian/chatgpt-ask-multi/issues>.
