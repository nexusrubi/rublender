# RuBlender: RMST

**A Blender-style 3D modeling, rigging and animation studio built for phones, tablets, desktop and the browser.**

[Launch in browser](https://rublender.github.io/rublender/studio/) · [Website & downloads](https://rublender.github.io/rublender/#downloads) · [Releases](https://github.com/rublender/rublender/releases)

## Features

**Interface**
- Blender-like dark UI: top bar with menus and workspaces (Layout, Modeling, Shading, Animation, Rigging, Rendering), outliner, properties editor with tabs, dope sheet, status bar
- Navigation gizmo (tap an axis to snap, drag to orbit), numpad-style views, orthographic toggle, frame selected
- Wireframe / Solid / Material / Rendered viewport shading, selection outlines
- Touch first: one finger orbits, two fingers pan/zoom, long-press for context menus, bottom-sheet panels and a mobile action bar on small screens
- Themes: Blender Dark, Roblox, Blocky Craft (pixel font, stone blocks), Gloomy Sunset, Midnight and Ocean (View ▸ Theme or the palette button)
- Phone landscape layout: icon rail on the right, no top bar, side-sliding panels and a slim timeline so the viewport gets the space
- Easy to learn: 6 interactive lessons that highlight the next button and move on when you have done the step, context hints, rich tooltips and a visual Add gallery
- Blender keyboard shortcuts on desktop (G/R/S, Tab, Ctrl+Z, I, Shift+A, numpad, …)

**Modeling**
- 13 primitives (cube, rounded cube, UV/ico sphere, cylinder, cone, torus, plane, circle, capsule, pyramid, wedge, grid), lights (point, sun, spot), cameras, empties
- Edit Mode: vertex and face select, extrude, inset, merge, fill, flip, duplicate, subdivide, select linked/all/invert
- Non-destructive modifier stack: Subdivision Surface, Mirror, Array, Solidify, Smooth, Displace, Twist, Taper, Inflate, Decimate
- PBR materials (color, roughness, metalness, emission, opacity, wireframe, flat shading)
- Textures: 22 procedural tileable textures (bricks, planks, grass, marble, diamond plate, lava, camo…) or your own image/decal, with tiling, bump and box/model UV mapping
- Roblox material types (Plastic, SmoothPlastic, Neon, Wood, Brick, Metal, Glass, ForceField…) that export to Roblox
- Prefabs: tree, pine tree, rock, house, crate, chest, coin, sword, street lamp, campfire, torch, fence, table, chair, spawn pad, obby, car
- VFX: particle effects with 15 presets (fire, smoke, sparkles, magic, explosion, rain, snow, confetti, portal, lightning…) and full control over rate, burst, lifetime, speed, gravity, swirl, size, colors and shape
- SFX: 24 built-in generated sound effects (no downloads) plus audio import; sounds sit on the timeline as draggable clips, play back with the animation, are mixed into video renders and can be saved as WAV
- Parenting, duplicate, join, apply transform, unlimited-ish undo (64 steps)

**Roblox R6 rigs & animation**
- Add an R6 rig in one tap, or import one from `.rbxm` / `.rbxmx` (part sizes and colors are kept; KeyframeSequences are loaded as animation)
- Pose Mode with joint-correct Motor6D math, pose presets (Idle, Walk, Run, Jump, Wave, Dance, Sit, Punch, T-Pose), mirror pose
- Dope sheet with key selection, dragging, easing (linear, smooth, in, out, step, bounce, elastic, back), auto-keying, playback
- Export to Roblox as a binary `.rbxm` model with the animation inside (rig + Humanoid + Animator + AnimSaves KeyframeSequence), a `KeyframeSequence` (`.rbxmx`) or a Lua script that builds the animation
- Export the whole scene as a Roblox model (`.rbxm` or `.rbxmx`): parts with shapes, colors and materials, ParticleEmitters for VFX, PointLights/SpotLights and Sounds

**Files**
- Import: glTF/GLB, OBJ (+MTL), FBX, STL, PLY, Collada (DAE), RuBlender projects
- Export: GLB (with baked animation), glTF, OBJ, STL, PLY, USDZ, project file (`.rublender`)
- Projects auto-save locally (IndexedDB); recent files on the splash screen
- Render still images and animations (MP4/WebM video, with sound effects mixed in)
- On Android/iOS, files are saved to Documents/RuBlender and offered through the share sheet

**AI over MCP**
- Pair any MCP client (Claude, ChatGPT, Claude Code, …) with the editor through the RuBlender relay
- The AI can inspect the scene, create objects, edit materials, textures and modifiers, build custom meshes, spawn and pose R6 rigs, keyframe animation, add prefabs, create and tune VFX, place or design SFX (custom synth layers), export to Roblox, change the world/timeline/view and take screenshots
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

Every time the APK, IPA or PC downloads on the `latest` release are updated, `.github/workflows/discord.yml` posts to the **#releases** channel on Discord: which downloads were updated, what was added since the last announcement (from the commit messages) and the download links. It waits until every build for that commit is done, so each build is announced once.

Setup:

1. In Discord: **Server Settings → Integrations → Webhooks → New Webhook**, set its channel to **#releases**, and copy the webhook URL.
2. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, name it `DISCORD_WEBHOOK_URL` and paste the URL.
3. Optional: to ping a role, add a repository **variable** `DISCORD_ROLE_ID` with the role's ID.

To re-send an announcement, run **Discord release announcement** from the Actions tab.

## Project status

RuBlender is under active development and is not a replacement for desktop Blender.

## Creator

Created by **@el6s** on Discord.

RuBlender is an independent project and is not affiliated with the Blender Foundation or Roblox Corporation.

## Third-party fonts

The Roblox and Blocky Craft themes bundle [Montserrat](https://fonts.google.com/specimen/Montserrat) and [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans), both under the SIL Open Font License 1.1.
