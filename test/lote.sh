#!/bin/bash
# Runs the WebGPU SIMP (60 iterations, Node.js + Dawn) on every part of a folder.
# Usage: test/lote.sh <folder> <out_folder>
cd "$(dirname "$0")/.."; mkdir -p "$2"
for f in "$1"/*.TopVoxel; do
  b=$(basename "$f" .TopVoxel)
  [ -f "$2/$b.TopVoxel" ] && continue
  node test/run_simp.mjs "$f" 60 "$2/$b" > "$2/$b.log" 2>&1
  echo "$b rc=$? $(grep total "$2/$b.log")"
done
