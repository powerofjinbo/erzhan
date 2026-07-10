# ERZHAN

**Eastern Front: Fog of Orders** is a desktop-first operational strategy game set in a fictionalized Smolensk campaign in July 1941. Both sides issue hidden orders during the same planning phase, commit without seeing the opponent's intentions, and then watch movement, reconnaissance, combat, retreats, and reserves resolve together.

[![CI and GitHub Pages](https://github.com/powerofjinbo/erzhan/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/powerofjinbo/erzhan/actions/workflows/deploy-pages.yml)

The prototype is designed around incomplete information, readable military decisions, and deterministic simulation rather than arbitrary dice swings. Its historical presentation focuses on operations, logistics, and the human cost of failed planning; it does not celebrate extremist ideology or use extremist symbols decoratively.

## Play

Once GitHub Pages is enabled, the hosted build is published at [powerofjinbo.github.io/erzhan](https://powerofjinbo.github.io/erzhan/).

The included scenario, **The Smolensk Corridor**, contains 42 connected regions, 24 operational formations, asymmetric objectives, three weather zones, and a seven-turn limit. Play either faction against the AI or use local hidden-order mode to pass the same device between two players.

## Gameplay loop

1. **Read the briefing.** Review objectives, weather, supply warnings, friendly formations, and uncertain enemy contacts.
2. **Plan in secret.** Select formations, draw routes, set orders and posture, assign reserves, and inspect estimated risks.
3. **Commit the operation.** The command audit flags disconnected routes, off-rail redeployments, and conflicting assignments, then warns about low fuel, critical supply, and river crossings.
4. **Resolve simultaneously.** Both plans execute across the same simulation ticks. Opposing movements can create meeting engagements, mutual penetrations, interrupted withdrawals, or exposed supply lines.
5. **Study the report.** Review territory, losses, battles, detections, supply failures, and commander notes without receiving information your faction could not know.
6. **Adapt.** Intelligence ages, weather changes, formations tire, and the operational problem carries into the next turn.

## Controls

All essential actions have visible on-screen controls. The map uses one roving province focus: use the arrow keys (or `Home` / `End`) to move between provinces, then press `Enter` or `Space` to select or place an order. Formations and existing orders remain available through the keyboard-operable roster and operation panels.

| Action | Mouse / keyboard |
| --- | --- |
| Inspect | Click a province, unit counter, intelligence contact, or operation arrow |
| Multi-select | `Shift`-, `Ctrl`-, or `Cmd`-click units or provinces |
| Draw a route | Choose an order, then drag across connected provinces |
| Move / Attack / Defend | `M` / `A` / `D` |
| Recon / Reserve / Withdraw | `R` / `V` / `W` |
| Cancel the active order | `Esc` |
| Remove the selected order | `Delete` |
| Undo | `Ctrl+Z` or `Cmd+Z` |
| Zoom | Mouse wheel or the map `+` / `-` controls |
| Pan | `Alt`-drag or middle-button drag |
| Reset the camera | Use the map reset control |
| Resolution playback | Play/pause, previous/next tick, timeline scrubber, and `0.5x`–`4x` speed controls |

During playback, **Follow action** keeps the camera on the current event. The replay can always be paused or stepped one tick at a time.

## Core mechanics

- **Hidden simultaneous orders:** neither side sees the opponent's current plan before commitment.
- **Seeded resolution:** identical state, orders, scenario data, and seed produce the same outcome.
- **Operational orders:** the primary toolbar provides move, attack, defend, reconnaissance, reserve, and withdraw; expandable tools add support, fortify, rail redeployment, and feint.
- **Uncertain intelligence:** contacts carry confidence, age, source, estimated strength, and the possibility of being false.
- **Meeting engagements:** units entering the same province or crossing routes are resolved by timing, initiative, reconnaissance, posture, terrain, cohesion, and support.
- **Logistics:** railways, hubs, roads, fuel, region capacity, and contested control determine whether formations can sustain an advance.
- **Terrain and weather:** forests, marshes, hills, cities, rivers, rain, mud, snow, and extreme conditions affect movement, detection, and combat.
- **Command and reserves:** commander offense, defense, initiative, and command capacity influence combat, execution delays, and reserve arrival.
- **Encirclement and retreat:** units can be cut off, lose supply, attempt a breakout, retreat in disorder, or surrender.
- **Information-limited reports:** event playback and aftermath reports are filtered for the viewing faction.
- **Fair AI:** the computer planner receives the same intelligence model as the player and is not given hidden player orders.

## Accessibility

ERZHAN includes a roving-focus SVG province map, keyboard-operable rosters and panels, ARIA labels, a live status region, visible focus states, large map hit areas, and symbols or patterns that do not rely on color alone. Settings include high contrast, a colorblind-friendly palette, reduced motion, text scaling, and pausable/step-by-step resolution playback.

## Run locally

Requirements: [Node.js](https://nodejs.org/) 20 or newer and npm.

```bash
git clone https://github.com/powerofjinbo/erzhan.git
cd erzhan
npm install
npm run dev
```

Vite prints the local URL, normally `http://localhost:5173`.

### Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server on all local interfaces |
| `npm run test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run build` | Type-check and create a production build in `dist/` |
| `npm run build:pages` | Build with the `/erzhan/` GitHub Pages base path |
| `npm run preview` | Preview the production build locally |
| `npm run preview:pages` | Preview a `/erzhan/` GitHub Pages build locally |
| `npm run check` | Run tests, type-check, and build |

## GitHub Pages deployment

The workflow in `.github/workflows/deploy-pages.yml` runs the full test/build check on pushes and pull requests. A successful push to `main` also builds with the `/erzhan/` base path and deploys `dist/` through GitHub's official Pages actions.

For the first deployment, open the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. No deployment secret is required; the workflow uses GitHub's short-lived Pages identity token.

To validate the hosted-path build locally:

```bash
npm run build:pages
npm run preview:pages
```

## Architecture

The simulation is kept separate from React so rules can be tested without rendering the interface.

```text
src/
  app/             application shell and phase flow
  components/      map, panels, dialogs, reports, and playback controls
  data/            typed scenario, region, formation, and commander data
  game/
    engine/        pure movement, combat, supply, intelligence, and resolution modules
    ai/            fog-safe operational planner
    persistence/   checksummed JSON save validation
    audio.ts       locally synthesized interface cues
    types.ts       shared serializable domain contracts
  tests/           simulation and interface tests
```

Scenario rules and content are data-driven. Rendering code should not contain combat, movement, detection, or supply rules, and engine code should not depend on React or browser layout.

## Privacy and offline behavior

The game requires no account, remote database, paid API, or authentication service. Simulation and AI planning run locally in the browser. Save data and preferences remain in browser storage unless the player explicitly exports a JSON save; imported saves are read locally. The project includes no analytics, advertising trackers, or telemetry endpoint.

Treat exported save files like any other local document: they contain authoritative scenario state so deterministic play can resume, and can reveal both players' choices in local hidden-order mode.

## Assets and provenance

The map geometry, operational markings, counters, visual textures, and interface styling were created for this project with TypeScript, inline SVG, and CSS. No art, interface assets, code, or map files were copied from *Hearts of Iron*, *World Conqueror*, or another commercial game. UI glyphs come from the open-source `lucide-react` package.

See [ASSET_PROVENANCE.md](./ASSET_PROVENANCE.md) for the full provenance statement and contributor checklist.

## Project status

ERZHAN is a playable prototype, not a claim of exhaustive historical simulation. Formation names and geography are representative, the scenario is explicitly fictionalized, and balance favors a readable 30–60 minute operational game. Historical corrections and simulation improvements are welcome when they preserve that scope.
