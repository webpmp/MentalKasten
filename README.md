<p align="center">
  <img src="docs/screenshots/rolodex.png" alt="MentalKasten Rolodex View" width="100%" />
</p>

# MentalKasten

A tactile, local-first Zettelkasten personal knowledge management (PKM) app built for iPad, tablet, and mobile browsers. Designed around calm, full-screen workflows, physical index-card metaphors, and Apple Pencil friendliness.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![React](https://img.shields.io/badge/React-18+-61DAFB?logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?logo=tailwind-css&logoColor=white)
![Tabler Icons](https://img.shields.io/badge/Icons-Tabler-206BC4)



<p align="center">
  <img src="docs/screenshots/slip-box.png" alt="MentalKasten Slip Box View" width="32%" />
  &nbsp;
  <img src="docs/screenshots/workbench.png" alt="MentalKasten Workbench View" width="32%" />
  &nbsp;
  <img src="docs/screenshots/print-preview.png" alt="MentalKasten Print Preview" width="32%" />
</p>

## Philosophy

Most note-taking apps optimize for frictionless dumping and nested menus. **MentalKasten** takes the opposite approach:

- **Tactile & Calm:** Clean, full-width layouts with restrained typography, generous breathing room, and subtle elevation instead of cramped overlays.
- **Mobile, iPad & Desktop Ready:** Responsive layouts tuned for phones, iPad, and desktop across **Rolodex**, **Slip Box**, **Workbench**, and the **Print Preview** / **Archive & Data** modals—with accessible tap targets, safe-area clearance, Apple Pencil Scribble support, a Sketch canvas, and keyboard-safe `16px` inputs that prevent mobile auto-zoom.
- **Local-First & Portable:** Everything lives in your browser's local storage with zero backend required. Back up anytime as JSON or export your library as plain Markdown (`.zip`).
- **Shape-Based Semantics:** Accessible, icon-driven indicators for both note types and link relationships—no stoplight color coding or tiny status dots.

## Features

### 1. Atomic Note System
- **Three Note Types:** Organize thoughts with **Fleeting**, **Literature**, and **Permanent** cards, each paired with distinct Tabler icons.
- **Preview-First Reading:** Cards open in clean, rendered Markdown by default with clickable `[[wiki-link]]` chips; tap any card body to jump straight into Edit mode.
- **Typed Bidirectional Links:** Connect notes with explicit relationship semantics (**Related**, **Supports**, **Disagrees**, **Structure**).
- **Touch-Friendly Linking:** Insert links with a searchable **`+ Link Note`** picker sheet (no need to handwrite `[[` brackets with Apple Pencil Scribble) or type `[[` inline with a keyboard.

### 2. Three Calm Workspaces
- **Rolodex View:** Flip vertically through your deck with a tactile right-hand scrubber dial and auto-dismissing icon/position tooltip.
- **Slip Box View:** Browse, search, and filter your full collection by note type or tags.
- **Workbench Synthesis View:** A full-width draft editor paired with a toggleable slide-over **Pull Notes** drawer (`Cluster` graph with hover/tap previews + `All Notes` search).

### 3. Built-In Sketch Canvas
Available in **Quick Capture**, **Note Cards**, and the **Workbench**:
- Freehand **Pen** plus geometric shape tools: **Line**, **Arrow**, **Rectangle**, and **Circle**.
- Compact **single-swatch Color Picker popover** with curated ink/editorial palettes and a custom hex picker.
- Unified **Undo/Clear** history covering both strokes and shapes, with tap-to-zoom attachments.

### 4. Customizable IDs, Tags & Settings
- **Card ID Formats:** Choose between **Timestamp** (`YYYYMMDDHHMM`), **Sequential** (`0001`), **Prefixed Sequential** (`A0001`), or **Folgezettel** (`1`, `1a`, `1a1`).
- **Opt-In ID Migration:** Switching formats lets you keep existing IDs untouched or atomically renumber existing cards and rewrite all `[[wiki-links]]` and connections.
- **Global Tag Manager:** View all tags with note counts, search, rename (with automatic deduplication/merging), or delete across the entire vault.

### 5. Print & Backup
- **Hard-Copy Index Cards:** Print crisp black-and-white **3×5"**, **4×6"**, or **US Letter / A4 (2×2 cut-out)** sheets with **Landscape** orientation by default, optional crop marks, sketches, links, and tags.
- **Backup & Restore:** Export dated `.json` backups (easily saved to **iCloud Drive**, **Google Drive**, or local Files on iPadOS/iOS), restore with safe **Replace** vs. **Merge** previews, or export plain `.md` files in a `.zip`.
- **Themes:** Switch between **Warm Archival**, **Monochrome**, and **Coastal Muted** palettes.

## Tech Stack

- **Framework:** React
- **Styling:** Tailwind CSS (CSS custom properties for theme tokens)
- **Icons:** [`@tabler/icons-react`](https://tabler.io/icons) (stroke: `1.75`)
- **Storage:** Client-side `localStorage`

## Getting Started

```bash
# Clone the repository
git clone [https://github.com/webpmp/MentalKasten.git](https://github.com/webpmp/MentalKasten.git)
cd MentalKasten

# Install dependencies
npm install

# Start the development server
npm run dev
```
## Contributing

Contributions, bug reports, and UI/UX refinements are welcome. Feel free to open an issue or submit a pull request.

## License

This project is licensed under the [MIT License](LICENSE).

