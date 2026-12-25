#!/bin/sh
# Rebuilds assets/props/sc_village.glb: the Nam Wai village things (src/namwai_village.js) as one model with one
# material, so the map draws them in one mesh per square. Sources are the props already in assets/props (credits
# in CREDITS.md). Needs npx (@gltf-transform/cli), python3 with numpy and Pillow.
#   sh tools/city/village_pack.sh <work dir>
set -e
W=${1:?work dir}; mkdir -p "$W"; P=assets/props
g() { npx -y @gltf-transform/cli@4.5.1 "$@" >/dev/null 2>&1; }
# every pass of a frame draws these in every car port of the village: each is cut to a few hundred triangles
for s in sc_crate_b:0.14 sc_jerry:0.25 sc_lpg:0.3 sc_toolchest:0.12 town_bucket:0.15 sc_woodcrate:0.15 town_broom:0.12 cardboard_box:0.3 cement_bag:0.4 tyre:0.6; do
  f=${s%%:*}; r=${s##*:}
  g weld $P/$f.glb "$W/w.glb"; g simplify "$W/w.glb" "$W/$f.glb" --ratio $r --error 0.012
done
python3 -I tools/city/village_pack.py "$W/raw.glb" bike="${BIKE:-$W/sc_bike.glb}@2" \
  aircon="${AIRCON:-$W/sc_aircon.glb}#exterior_aircon_unit" aircon_old="${AIRCON:-$W/sc_aircon.glb}#exterior_aircon_unit_rusted" \
  cement="$W/cement_bag.glb" bucket="$W/town_bucket.glb" broom="$W/town_broom.glb" tyre="$W/tyre.glb" box="$W/cardboard_box.glb" \
  vcrate="$W/sc_woodcrate.glb" crate="$W/sc_crate_b.glb" jerry="$W/sc_jerry.glb" lpg="$W/sc_lpg.glb" toolchest="$W/sc_toolchest.glb"
g webp "$W/raw.glb" $P/sc_village.glb --quality 82
ls -l $P/sc_village.glb | awk '{print $5, "bytes", $9}'
