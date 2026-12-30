#!/bin/bash
# Item J of PROTOCOL.md. Two rounds in opposite orders. Usage: cuda32b.sh <python of the environment of TOF3D>
set -e; cd "$(dirname "$0")"; PY=$1; O=runs_j; export PYTHONDONTWRITEBYTECODE=1 PYTHONNOUSERSITE=1
state() { sleep 5; echo "$(date '+%F %T') $1 load $(cut -d' ' -f1 /proc/loadavg) card $(nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader)" | tee -a $O/state.txt; }
cuda() { state "r$1 cuda before"; for g in 64x32x32 96x48x48 128x64x64 160x80x80; do $PY cuda32b.py $PWD/tof3d runs $g $O/r$1_cuda_$g.json 2>&1 | tail -1; done; state "r$1 cuda after"; }
web() { state "r$1 webgpu before"; mkdir -p $O/r$1; cp runs/E_*.f32 $O/r$1/; node cuda32.mjs src $O/r$1; mv $O/r$1/webgpu.json $O/r$1_webgpu.json; rm -r $O/r$1; state "r$1 webgpu after"; }
mkdir -p $O; case "$2" in 1) cuda 1; web 1;; 2) web 2; cuda 2;; esac
