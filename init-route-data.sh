#!/bin/bash
set -euo pipefail # Stop at the first failing step instead of processing stale data

map_dir="./data/map"
pbf="macedonia-latest.osm.pbf"
tmp_pbf="$map_dir/$pbf.tmp"
mkdir -p "$map_dir"

trap 'rm -f "$tmp_pbf" "$map_dir/car/$pbf" "$map_dir/foot/$pbf"' EXIT

# Download to a temp file first so an interrupted download never truncates existing data.
wget -O "$tmp_pbf" "https://download.geofabrik.de/europe/$pbf"
mv -f "$tmp_pbf" "$map_dir/$pbf"

build_profile() {
  local profile="$1"
  local lua="$2"
  local profile_dir="$map_dir/$profile"

  mkdir -p "$profile_dir"
  cp "$map_dir/$pbf" "$profile_dir/$pbf"

  docker run --rm -v "$(pwd)/data/map/$profile:/data" osrm/osrm-backend osrm-extract -p "$lua" "/data/$pbf"
  docker run --rm -v "$(pwd)/data/map/$profile:/data" osrm/osrm-backend osrm-partition /data/macedonia-latest.osrm
  docker run --rm -v "$(pwd)/data/map/$profile:/data" osrm/osrm-backend osrm-customize /data/macedonia-latest.osrm

  rm -f "$profile_dir/$pbf"
}

# Build separate graphs for driving and walking so pedestrians aren't routed on car roads.
build_profile "car" "/opt/car.lua"
build_profile "foot" "/opt/foot.lua"
