# Headland Park (Ocean Park headland): map data and credits

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0),
https://www.openstreetmap.org/copyright

Elevation data: NASA / USGS Shuttle Radar Topography Mission (SRTM) 1 arc-second (~30 m) global DEM,
public domain.

## Sources

- **OpenStreetMap** through the OpenStreetMap API v0.6 (`https://api.openstreetmap.org/api/0.6/map`),
  two bounding-box queries only:
  - Main headland & summit park: south `22.2280`, west `114.1630`, north `22.2420`, east `114.1790`.
  - Lower cable-car terminal (far backdrop): south `22.2445`, west `114.1735`, north `22.2480`, east `114.1785`.
  - Fetched by `tools/oceanpark-map-fetch.mjs` (raw responses cached outside the repository).
  - Processed by `tools/oceanpark-map-build.mjs` into `assets/maps/hk_oceanpark/oceanpark_data.js`:
    projected into a local metric frame centred at `22.233723° N, 114.171637° E`, rotated `15.3°`,
    play area `220 × 120 m` (`x ∈ [-110, 110]`, `z ∈ [-95, 25]`), coordinates quantised to decimetres.
- **Elevation (DEM)**: NASA / USGS SRTM 1 arc-second tile `N22E114.hgt.gz`, served without login from
  AWS Open Data (`https://s3.amazonaws.com/elevation-tiles-prod/skadi/N22/N22E114.hgt.gz`), public domain.
  Sampled bilinearly onto a 30 m grid covering `[-900, 900] × [-900, 900] m` (`61 × 61` samples) in
  `assets/maps/hk_oceanpark/oceanpark_data.js`.

## What is kept from OpenStreetMap

Building footprints and `building:part` outlines, `height`, `min_height`, `building:levels`,
`building:min_level`, `roof:levels`, `roof:shape`, `roof:height`, `roof:direction`, `roof:orientation`,
`roof:colour`, `roof:material`, `building:colour`, `building:material`, `building` type,
`building:architecture`, `start_date`, ground-floor `amenity` / `shop` / `tourism` type only,
footpaths, steps, escalators, plazas, roads, aerialway cable loops / stations / pylons,
attraction footprints, lagoon water body, mapped wood/scrub/grass/garden areas, individual trees,
cliffs, and coastline.

## What is excluded

`name`, `name:*`, `operator`, `brand`, `addr:*`, `phone`, `website`, `opening_hours`, `contact:*`,
and all real park, company, sponsor, or ride names, logos, and mascots. No animals appear anywhere;
mapped aquarium/animal structures are plain closed exteriors only.

## Real vs procedural / invented

- **Real (from OSM + SRTM)**: headland topography and 12-level summit elevation profile (108.9–161.0 m ASL),
  building footprints and locations (51 buildings kept; per-building tag vs inferred breakdown in
  `assets/maps/hk_oceanpark/appearance_table.md`), cable-car terminal footprint and twin cable loops/pylons,
  central lagoon outline, swing-ride and Ferris-wheel locations, footpaths/steps, woods and cliff lines.
- **Procedural / generic**: park finishes and colour palette, shuttered kiosk counters/canopies/generic
  bilingual menu boards (`Snacks`, `Drinks`, `Souvenirs`, `Visitor Info`), generic bilingual direction signs
  (`Cable Car`, `Exit`, `Toilets`, `Aquarium`), generic procedural ride designs (carousel with stylized
  miniature carriages/boats — no animals, swing tower, overhead roller coaster, backdrop Ferris wheel),
  moving gondola cabins, terraced paving variety, seaside cliff railings, instanced subtropical palms/trees/shrubs,
  coastal granite crags, and distant southern Hong Kong island silhouettes.
- **Invented in the polish round (OCEANPOLISH2)**: plaza cover objects (parked service carts, ticket booths,
  raised planters, stacked delivery boxes), the footbridge over the lagoon, the service kiosk with its roof
  deck, the pier with its open pavilion below the south-west slope (OSM maps no pier there), and the roles
  of backdrop buildings that OSM gives neither a height nor an appearance tag ("hotel block" with balconies
  or one-storey "service building"; style inferred, not real). The backdrop ground seaward of the OSM
  coastline is pushed under the sea: SRTM reads 3-25 m over the water there (radar noise), not real land.

All PBR texture sets, skies, soldier rigs, weapons, and audio come from the game's existing CC0 / MIT
asset library; see `assets/CREDITS.md`.
