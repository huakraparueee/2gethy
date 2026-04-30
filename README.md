# Tauri + React + TypeScript

This project was scaffolded with `create-tauri-app` and uses `React + TypeScript` with **Tailwind CSS v4** (`@tailwindcss/vite`) as a starting point for a desktop app with a React frontend, Tauri shell, and Rust backend.

Styles use Tailwind utilities in `src/App.tsx` and `@import "tailwindcss"` in `src/styles.css`.

## Prerequisites

1. **Node.js** (LTS recommended)
2. **Rust toolchain** (required to run the Tauri desktop app)
   - Install from [rustup.rs](https://www.rust-lang.org/tools/install)
3. **OS-specific tools Tauri needs**
   - See [Tauri Prerequisites](https://tauri.app/start/prerequisites/)

> Note: if Rust is not on `$PATH`, `npm run tauri dev` will not work until Rust is installed.

## Quick start

### 1) Install dependencies

```bash
npm install
```

### 2) Run in development (desktop)

```bash
npm run tauri dev
```

This launches the Tauri app with frontend hot reload.

### 3) Production build

```bash
npm run tauri build
```

After a successful build, the app binaries are under `src-tauri/target/release`.

## Project layout

- `src/` — frontend (React + TypeScript)
- `src-tauri/` — Rust code and Tauri configuration
- `src-tauri/tauri.conf.json` — app name, icons, bundle, and behavior

## Common commands

- `npm run dev` — Vite dev server only (web)
- `npm run build` — build frontend assets
- `npm run tauri dev` — desktop app during development
- `npm run tauri build` — desktop app for distribution
