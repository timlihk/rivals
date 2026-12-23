# Hong Kong Central: map data and credits

Map data (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0),
https://www.openstreetmap.org/copyright

## Source

- OpenStreetMap through the Overpass API (<https://overpass-api.de/api/interpreter>), bounding-box query
  only: south 22.2765, west 114.1540, north 22.2850, east 114.1650. Snapshot `osmBase` 2026-12-07T00:46:46Z.
- Fetched by `tools/hk-map-fetch.mjs`; the raw response is a cache, not part of the repository.
- Processed by `tools/hk-map-build.mjs` into `assets/maps/hk_central/central_data.js`: projected into the
  map frame (origin 22.2805 N, 114.1595 E, rotated 16 degrees, shifted 21.5 / 53.5 m), Simple 3D Buildings
  rules applied (see `tools/hk-map-osm.mjs`), coordinates quantised to decimetres.

## What is kept from the data

Building footprints and `building:part` massing, `height` / `min_height` / `building:levels` /
`building:min_level` / `roof:levels`, `roof:shape` / `roof:height` / `roof:direction` / `roof:orientation` /
`roof:colour` / `roof:material`, `building:colour` / `building:material` / `building` type /
`building:architecture` / `start_date` / `amenity` / `shop` / `tourism` (type only), roads and footways with
their class, width, lanes, surface, layer and steps, tram tracks, parks, gardens and water, barriers with
height and material, trees, bus and tram stops, benches, street lamps and subway entrances, and the mapped
highway names for the street signs.

## What is not kept

`name`, `name:*`, `operator`, `brand`, `addr:*` (house numbers and house names), `phone`, `website`,
`opening_hours`, `contact:*` and every other tag that identifies a business, an owner or a resident. No
person, company, bank or brand name, logo or trademark appears on a building, a sign or a vehicle. The
street names on the street signs are the mapped highway names.

## Look of the buildings

Every exterior is generated from the tags above (`src/hk_look.js`, `src/hk_roof.js`, `src/hk_city.js`). No
street-level or satellite imagery, photograph or commercial map data was used. Where OpenStreetMap has no
appearance tag for a building, the map falls back to the usual look of that building type and era and the
building is marked "inferred" in `assets/maps/hk_central/appearance_table.md`.

Everything else on the map (vehicles, weapons, textures, audio) comes from the game's own asset set; see
`assets/CREDITS.md`.
