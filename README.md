# RuBlender

**A mobile-first 3D modeling and animation studio.**

[Open website](https://rublender.github.io/rublender/) · [Download APK / IPA](https://rublender.github.io/rublender/#downloads) · [Releases](https://github.com/rublender/rublender/releases)

## Overview

RuBlender is an independent 3D creation project for browsers, Android and iOS, built with Three.js, Vite and Capacitor.

## Features

- Interactive 3D viewport with orbit controls and object transforms
- Primitive meshes, scene collection and material colors
- Transform keyframes, playback and timeline controls
- OBJ import and export
- Local scene saving
- Compatible HTTPS MCP server initialization and tool discovery

The native app includes the enhanced keyframe timeline and playback controls. Browser editor features may differ. MCP servers must support browser CORS and Streamable HTTP.

## Getting started

```sh
npm install
npm run dev
```

To create a production web build:

```sh
npm run build
```

## Mobile downloads

Visit the [Download Center](https://rublender.github.io/rublender/#downloads) for published release assets. Android uses APK packages; iOS IPA packages are unsigned and require signing before installation. New source commits do not necessarily have corresponding published binaries.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src.js` | Native app editor logic |
| `style.css` | Editor interface |
| `docs/` | GitHub Pages website and browser editor |
| `.github/workflows/` | Build and release automation |

## Project status

RuBlender is under active development. It is not a complete replacement for desktop Blender. The requested custom domain is pending registration.

## Creator

Created by **@el6s** on Discord.

RuBlender is an independent project and is not affiliated with the Blender Foundation.
