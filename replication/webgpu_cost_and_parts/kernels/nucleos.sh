#!/bin/bash
# Item Y of PROTOCOL.md on the RTX 3060. Two rounds in opposite orders. Usage: nucleos.sh <python of the environment of TOF3D> <1|2>
set -e; cd "$(dirname "$0")"; PY=$1; O=runs_y; J=../painel32; export PYTHONDONTWRITEBYTECODE=1 PYTHONNOUSERSITE=1; mkdir -p $O
state() { sleep 5; echo "$(date '+%F %T') $1 load $(cut -d' ' -f1 /proc/loadavg) card $(nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader)" | tee -a $O/state.txt; }
cuda() { state "r$1 cuda before"; for g in 64x32x32 96x48x48 128x64x64 160x80x80; do $PY $J/cuda32b.py $PWD/$J/tof3d $J/runs $g $O/r$1_cuda_$g.json 2>&1 | tail -1; done; state "r$1 cuda after"; }
web() { state "r$1 webgpu before"; node mede_nucleos.mjs src $J/runs $O/r$1_webgpu.json $2 2>&1 | grep -v Warning; state "r$1 webgpu after"; }
case "$2" in 1) web 1 K0,K1,K2; cuda 1;; 2) cuda 2; web 2 K2,K1,K0;; esac
