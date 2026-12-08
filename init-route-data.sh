#!/bin/bash
set -euo pipefail # Stop at the first failing step instead of processing stale data

map_dir="./data/map"
pbf="macedonia-latest.osm.pbf"
tmp_pbf="$map_dir/$pbf.tmp"
mkdir -p "$map_dir"

trap 'rm -f "$tmp_pbf"' EXIT

# Download to a temp file first so an interrupted download never truncates existing data.
wget -O "$tmp_pbf" "https://download.geofabrik.de/europe/$pbf"
mv -f "$tmp_pbf" "$map_dir/$pbf"

# Preprocess the data
docker run -t -v "$(pwd)/data/map:/data" osrm/osrm-backend osrm-extract -p /opt/car.lua "/data/$pbf"
docker run -t -v "$(pwd)/data/map:/data" osrm/osrm-backend osrm-partition /data/macedonia-latest.osrm
docker run -t -v "$(pwd)/data/map:/data" osrm/osrm-backend osrm-customize /data/macedonia-latest.osrm
