# RuBlender: RMST

**A Blender-style 3D modeling, rigging and animation studio built for phones, tablets, desktop and the browser.**

[Launch in browser](https://rublender.github.io/rublender/studio/) · [Website & downloads](https://rublender.github.io/rublender/#downloads) · [Releases](https://github.com/rublender/rublender/releases)

## Features

**Interface**
- Blender-like dark UI: top bar with menus and workspaces (Layout, Modeling, Shading, Animation, Rigging, Rendering), outliner, properties editor with tabs, dope sheet, status bar
- Navigation gizmo (tap an axis to snap, drag to orbit), numpad-style views, orthographic toggle, frame selected
- Wireframe / Solid / Material / Rendered viewport shading, selection outlines
- Touch first: one finger orbits, two fingers pan/zoom, long-press for context menus, bottom-sheet panels and a mobile action bar on small screens
- Blender keyboard shortcuts on desktop (G/R/S, Tab, Ctrl+Z, I, Shift+A, numpad, …)

**Modeling**
- 13 primitives (cube, rounded cube, UV/ico sphere, cylinder, cone, torus, plane, circle, capsule, pyramid, wedge, grid), lights (point, sun, spot), cameras, empties
- Edit Mode: vertex and face select, extrude, inset, merge, fill, flip, duplicate, subdivide, select linked/all/invert
- Non-destructive modifier stack: Subdivision Surface, Mirror, Array, Solidify, Smooth, Displace, Twist, Taper, Inflate, Decimate
- PBR materials (color, roughness, metalness, emission, opacity, wireframe, flat shading)
- Parenting, duplicate, join, apply transform, unlimited-ish undo (64 steps)

**Roblox R6 rigs & animation**
- Add an R6 rig in one tap, or import one from `.rbxm` / `.rbxmx` (part sizes and colors are kept; KeyframeSequences are loaded as animation)
- Pose Mode with joint-correct Motor6D math, pose presets (Idle, Walk, Run, Jump, Wave, Dance, Sit, Punch, T-Pose), mirror pose
- Dope sheet with key selection, dragging, easing (linear, smooth, in, out, step, bounce, elastic, back), auto-keying, playback
- Export to Roblox as a `KeyframeSequence` (`.rbxmx`), a rig model with Motor6Ds, or a Lua script that builds the animation

**Files**
- Import: glTF/GLB, OBJ (+MTL), FBX, STL, PLY, Collada (DAE), RuBlender projects
- Export: GLB (with baked animation), glTF, OBJ, STL, PLY, USDZ, project file (`.rublender`)
- Projects auto-save locally (IndexedDB); recent files on the splash screen
- Render still images and animations (WebM video)
- On Android/iOS, files are saved to Documents/RuBlender and offered through the share sheet

**AI over MCP**
- Pair any MCP client (Claude, ChatGPT, Claude Code, …) with the editor through the RuBlender relay
- The AI can inspect the scene, create objects, edit materials and modifiers, build custom meshes, spawn and pose R6 rigs, keyframe animation, change the world/timeline/view and take screenshots
- Batches of up to 500 operations run as a single undoable step and roll back on failure
- "Ask" mode lets you approve every AI action; an activity log shows what was done

## Connecting an AI

1. Tap **Connect AI** in the top bar and press **Create private AI link**.
2. Copy the link it shows (`https://rublender-mcp.roblenderstudio.workers.dev/mcp/<token>`).
3. Add it to your client as a remote MCP server:
   - **Claude**: Settings → Connectors → Add custom connector → paste the URL.
   - **Claude Code**: `claude mcp add --transport http rublender <url>`
   - **ChatGPT**: Settings → Connectors (developer mode) → add the URL.
4. Keep the editor open — the AI's commands run in your scene.

The relay lives in [`mcp/worker.js`](mcp/worker.js) (Cloudflare Worker + Durable Object). After changing it, redeploy with `cd mcp && npx wrangler deploy` so clients see the new tool schema.

## Getting started

```sh
npm install
npm run dev       # dev server
npm run build     # production build in dist/
```

Native apps use Capacitor (`npx cap add android` / `npx cap add ios` after a build) and the desktop app uses Electron (`desktop/`). GitHub Actions build the APK, unsigned IPA, Windows/macOS/Linux installers and the website.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/core/` | Scene editor model, primitives, mesh operations and modifiers, undo |
| `src/viewport/` | three.js viewport, grid, gizmos, picking, rendering |
| `src/edit/` | Edit Mode (vertex/face editing) |
| `src/rig/` | R6 rig builder, pose presets, Roblox import/export |
| `src/io/` | Importers, exporters, project files, device storage |
| `src/mcp/` | MCP command executor and relay bridge |
| `src/ui/` | Interface: app shell, outliner, properties, timeline, AI panel, splash |
| `src/styles/` | Theme and layout |
| `mcp/` | Cloudflare Worker MCP relay |
| `desktop/` | Electron wrapper |
| `docs/` | GitHub Pages website (the built studio is published at `/studio/`) |
| `.github/workflows/` | Mobile, desktop and website builds, Discord release announcements |

## Discord release announcements

Every time the APK, IPA or PC downloads on the `latest` release are updated, `.github/workflows/discord.yml` posts to the **#releases** channel on Discord, pinging @everyone: which downloads were updated, what was added since the last announcement (from the commit messages) and the download links. It waits until every build for that commit is done, so each build is announced once.

Setup:

1. In Discord: **Server Settings → Integrations → Webhooks → New Webhook**, set its channel to **#releases**, and copy the webhook URL.
2. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, name it `DISCORD_WEBHOOK_URL` and paste the URL.
Commits that only change the website, README or workflows are left out of "What's new", and if nothing else changed, no announcement is sent.

To send an announcement by hand, or to write your own "What's new" text, run **Discord release announcement** from the Actions tab.

## Project status

RuBlender is under active development and is not a replacement for desktop Blender.

## Creator

Created by **@el6s** on Discord.

RuBlender is an independent project and is not affiliated with the Blender Foundation or Roblox Corporation.
