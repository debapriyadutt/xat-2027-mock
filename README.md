# XAT 2027 Full Mock Exam Portal (11 Mocks · 936 Questions)

Offline-ready local web application featuring **4 Original XAT 2027 Full Mocks** (95 Qs each, exact `170m + 10m` timing) and **7 Verified XAT Previous Year Papers (2020–2026)** with calibrated per-question timers, instant step-by-step solutions, skip-penalty tracking (`12` for 2027 mocks / `8` for PYQs), floating scientific calculator, scratchpad, Dark Mode, and XLRI percentile benchmarks.

## Quick Start on Your PC (Zero Dependencies)

### Option 1 — Easiest (No Server Needed)
Double-click **`xat-2027-all-11-mocks.html`** to open the full 11-mock portal directly in Chrome, Edge, Firefox, or Safari. Works 100% offline.

### Option 2 — Run the Modular Website Locally
Because browsers block dynamic `<script>` caching quirks inconsistently on some setups, running a lightweight local server is recommended for editing or developing:

- **Windows:** Double-click **`start-windows.bat`** (uses Python if installed) — or run in Command Prompt / PowerShell inside this folder:
  ```powershell
  python -m http.server 8080
  ```
  Then open `http://localhost:8080` in your browser.

- **macOS / Linux:** Run in Terminal inside this folder:
  ```bash
  chmod +x start-mac-linux.sh
  ./start-mac-linux.sh
  ```
  Or manually:
  ```bash
  python3 -m http.server 8080
  ```
  Then open `http://localhost:8080` in your browser.

- **VS Code Users:** Open this folder in VS Code, install the **Live Server** extension, right-click `index.html`, and click **Open with Live Server**.

## Folder Structure
```text
xat-2027-mock/
├── index.html                    # Main multi-mock portal app
├── styles.css                    # Warm editorial light/dark CSS design system
├── app.js                        # Exam engine, timers, calculator, analytics
├── xat-2027-all-11-mocks.html    # Single-file offline bundle (all 11 mocks)
├── start-windows.bat             # One-click local launcher (Windows)
├── start-mac-linux.sh            # One-click local launcher (macOS/Linux)
├── README.md                     # This guide
└── data/
    ├── registry.js               # Catalog of all 11 mocks & exact counts
    └── mocks/
        ├── mock-2027-1.js        # Original XAT 2027 Mock 1 (95 Qs)
        ├── mock-2027-2.js        # Original XAT 2027 Mock 2 (95 Qs)
        ├── mock-2027-3.js        # Original XAT 2027 Mock 3 (95 Qs)
        ├── mock-2027-4.js        # Original XAT 2027 Mock 4 (95 Qs)
        ├── pyq-2026.js           # Verified XAT 2026 PYQ (74 Qs)
        ├── pyq-2025.js           # Verified XAT 2025 PYQ (72 Qs)
        ├── pyq-2024.js           # Verified XAT 2024 PYQ (85 Qs)
        ├── pyq-2023.js           # Verified XAT 2023 PYQ (81 Qs)
        ├── pyq-2022.js           # Verified XAT 2022 PYQ (79 Qs)
        ├── pyq-2021.js           # Verified XAT 2021 PYQ (79 Qs)
        └── pyq-2020.js           # Verified XAT 2020 PYQ (86 Qs)
```

## Keyboard Shortcuts
- `A`–`E` : Select option
- `Enter` : Check answer & show solution / Next question
- `←` / `→` : Previous / Next question
- `F` : Flag / Unflag for review
- `Shift+C` : Toggle floating scientific calculator

## Saved Progress
All saved attempts, best scores, theme preference, and rough-sheet notes are stored locally in your browser's `localStorage` (no account or internet required).
