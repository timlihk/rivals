# Nam Wai village: map data and credits

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0),
https://www.openstreetmap.org/copyright

Elevation data: NASA / USGS Shuttle Radar Topography Mission (SRTM) 1 arc-second (~30 m) global DEM,
public domain.

## Sources

- **OpenStreetMap** through the OpenStreetMap API v0.6 (`https://api.openstreetmap.org/api/0.6/map`),
  one bounding box: south `22.348`, west `114.251`, north `22.358`, east `114.263`
  (`tools/namwai-map-fetch.mjs`). Processed by `tools/namwai-map-build.mjs` into
  `assets/maps/hk_namwai/namwai_data.js`: local metric frame centred at `22.3535298° N, 114.2594897° E`,
  rotated `-5.5°` so +x runs east along the village road and +z runs south. Play area `192 × 80 m`
  (`x ∈ [-96, 96]`, `z ∈ [-14, 66]`). Backdrop elevation extent `±330 m`. Coordinates stored in decimetres.
- **Elevation (DEM)**: NASA / USGS SRTM 1 arc-second tile `N22E114`, public domain, sampled bilinearly.
  `NW_META.groundBase` is `1.74` m. Inside the play area the sampled relief (about 20 m of raw rise) is
  compressed toward the play minimum so about 3 m of rise remains. The backdrop keeps the uncompressed
  hillside and blends to it over 12 m outside the boundary.

## What is kept from OpenStreetMap

Building footprints, `building:part` outlines, height / level / roof tags, building colour and material
tags where present, road and footway centrelines and mapped widths, land-use areas, barriers, and trees.
House exteriors are generic variations on those footprints (tile and paint colours, balconies, rooftop
tanks, air conditioners, metal gates, boundary walls). They are not copies of particular homes.

## What is excluded

Real house numbers, `addr:*`, resident and family names, business names, `name` / `name:*` on in-game
signs, phone, website, operator, brand, plates, and anything that identifies who lives where. The place
name stored in the data file is not drawn on a sign. The ancestral hall / temple, where mapped, is a
closed exterior: not enterable, not destructible, and not a spawn.

## Real vs simplified / invented

- **Real (OSM + SRTM)**: footprints and their positions, mapped road and footway centrelines and widths,
  land use used to pick ground material, tree positions where mapped, and the elevation model.
- **Simplified**: play-area relief compressed to about 3 m (the 30 m SRTM is noisy on this nearly flat
  village). Collision is flat boxes, not the visual mesh: gentle ground uses one box per 4 m block, the
  drainage channel and steeper blocks keep one box per 2 m cell, tops are floored to 0.10 m, and no
  adjacent box step is above 0.25 m. A foot can sit up to half a block's corner range plus 0.10 m under
  the mesh. Kerbs are visual only. The backdrop hillside meets the compressed edge over a 12 m blend
  outside the wall, with no collider on that blend.
- **Invented**: the open drainage channel along the south of the play area (the mapped stream is north of
  the play area and culverted), its railings, parked vehicles (no plates), street lamps, blank village
  boards, a public toilet, garden walls, bins, bollards, drying racks, most vegetation (banana,
  hedges, pots, grass tufts) beyond the mapped trees, and six distant tower blocks on the far side of
  the bay (silhouettes only, no names).

All PBR texture sets, skies, soldier rigs, weapons, vehicles, and audio come from the game's existing
asset library; see `assets/CREDITS.md`.

`src/namwai_geo.js` reimplements the projection and polygon helpers instead of importing `src/hk_data.js`,
so the Hong Kong Central data is not pulled into this map's module graph. Those helpers are the piece to
merge with the Central map.
