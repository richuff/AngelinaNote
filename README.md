English | [简体中文](README.zh-CN.md)

# Angelina Note

An Electron desktop notebook that uses each year as a bookshelf and each day as a page.

## Features

- Year bookshelves with customizable annual title and subtitle
- Monthly calendar view and daily rich-text notes
- Bold, italic, underline, lists, quotes, and decorative fonts
- Custom tags and tag-based filtering
- Sticker library built from original Angelina assets
- Drag, rotate, scale, randomly place, and persist stickers
- Autosave backed by a local SQLite database

## Run

```powershell
npm install
npm start
```

## Build

```powershell
npm run build          # unpacked application directory
npm run dist           # Windows installer
npm run dist:win       # NSIS installer only
npm run dist:portable  # Windows portable build
```

The development database is stored at `.data/angelina-note.sqlite`. Packaged builds use Electron's
`userData` directory by default; set `ANGELINA_DATA_DIR` to choose another data directory.

## Project structure

- `src/main.js`: Electron main process, SQLite schema, and IPC
- `src/preload.js`: restricted renderer data API
- `src/index.html`: application UI
- `src/styles.css`: responsive visual styles
- `src/app.js`: calendar, editor, filtering, and sticker interactions
- `Angelina/`: original PNG, GIF, and UI assets
- `Angelina/Fonts/`: custom font resources bundled with the app
