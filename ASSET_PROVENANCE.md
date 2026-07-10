# Asset provenance

This document records the origin and permitted use of visual, audio, data, and interface assets distributed with **ERZHAN — Eastern Front: Fog of Orders**.

## Project-authored material

The following material was created specifically for this repository:

- Province polygons, adjacency, routes, rail links, rivers, city markers, and scenario coordinates defined in TypeScript.
- Operational arrows, defensive markings, selection rings, front lines, fog/intelligence treatments, unit counters, and map symbols rendered as original inline SVG.
- Paper, contour, weather, terrain, control, and interface treatments produced with original CSS gradients, patterns, filters, and layout rules.
- The ERZHAN interface composition, typography system, color tokens, responsive behavior, animation, and accessibility states.
- Fictionalized scenario text, briefings, objectives, reports, and simplified unit/commander data assembled for this prototype.

These materials were not traced, extracted, exported, or recreated from another game's files or screenshots.

## Third-party open-source material

`lucide-react` supplies general-purpose interface glyphs at runtime. Lucide is distributed under the ISC License; its icons remain subject to that license. The package is installed from npm and is not copied into this repository as a proprietary asset pack.

React, React DOM, Vite, TypeScript, Vitest, Testing Library, and jsdom are development or runtime software dependencies. Their respective package licenses govern their code.

The default presentation uses system font stacks. No commercial font files are bundled.

## Historical and geographic references

Place names and broad geographic relationships are factual or historical reference material. The playable province shapes are intentionally simplified and project-authored; they are not derived from a commercial game's map. The Smolensk scenario is fictionalized and is not presented as a unit-by-unit reconstruction.

Historical military formation and commander names are used for contextual identification. Their presence does not imply endorsement of any regime, ideology, or wartime conduct. The project intentionally avoids decorative extremist insignia and propaganda imagery.

## Explicit exclusions

This repository contains no assets copied from, extracted from, or bundled with:

- *Hearts of Iron* or any Paradox Interactive title;
- *World Conqueror* or any EasyTech title;
- another commercial or proprietary strategy game;
- an unlicensed map, texture pack, sound library, font, photograph, or illustration.

Visual inspiration at the genre level—staff maps, military counters, pencil annotations, and cartographic overlays—does not include copying a specific game's interface, layout, icons, source code, exact mechanics, or visual identity.

## Audio

The current sound cues are synthesized at runtime with the browser Web Audio API from project-authored oscillator and envelope parameters in `src/game/audio.ts`. No recorded or sampled third-party audio is bundled.

Any future audio-file contribution must include its creator, source URL, license, and modification notes in this document before the file is merged.

## Contribution checklist

Before adding an asset, a contributor must confirm all of the following:

1. The asset is original, public domain, or covered by a license compatible with redistribution in this repository.
2. Its source, creator, license, and any modifications are recorded here.
3. Attribution required by the license is included in the repository and, when necessary, in the game.
4. The asset does not imitate or reproduce the distinctive protected expression of another game.
5. Historical symbols are necessary for context, presented seriously, and not used decoratively to glorify extremist ideology.

If provenance cannot be established, do not commit the asset.

## Provenance statement

As of July 10, 2026, all repository-authored CSS and SVG artwork was created for ERZHAN, and no copyrighted assets were copied from existing strategy games. The only visual icon dependency identified above is the openly licensed `lucide-react` package.
