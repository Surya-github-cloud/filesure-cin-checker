# AI chats

This folder is for the real, unedited AI conversations that went into building the CIN checker. The take-home brief requires both forms for every chat:

1. a **share link** to the conversation, and
2. the **Markdown export** of the conversation saved in this folder.

Exports are produced by a chat-export browser extension (or the tool's own export) straight from the conversation. Files here are never summarised, cleaned up or edited by hand.

## Index

| # | Tool / model | What the chat was used for | Share link | Markdown file |
|---|---|---|---|---|
| 1 | OpenCode (exported session) | Project research, planning, building the CIN/LLPIN checker, tests, UI/UX, dark mode, upload, chatbot, mobile fixes, and deploy | (share link to be added) | `01-filesure-project-page-explained.md` |
| 2 | Web chat (exported Markdown) | Project brief analysis, company research, and ideas for making the checker useful and submission-ready | (share link to be added) | `02-chat-export-2026-12-30.md` |

## How the exports are made

- **Web chat tools (ChatGPT, Claude, Gemini, DeepSeek, etc.):** install a chat-export extension, open the conversation, export it as Markdown, and save the extension's raw output here unchanged.
- **OpenCode (terminal / desktop agent):** create the session's share link and save its exported transcript as Markdown.

If a conversation is split across several sessions or tools, each one is listed and exported separately.

## A note on the working style

The conversations show the steering described in the main [README](../README.md): the stack, page structure, design tokens, domain rules and honesty constraints were set up front; the AI drafted data tables, checking logic and styles; and several AI mistakes were caught in review and fixed (NIC-2008 being applied to pre-2009 CINs, a 21-letter company name parsed as a CIN, tidy-up notes leaking onto non-code lines, a valid LLPIN being told its hyphen was ignored, unguarded typo suggestions). Those corrections are visible in the chats.
