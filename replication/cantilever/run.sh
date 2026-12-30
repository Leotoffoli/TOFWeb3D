#!/bin/bash
# Usage: run.sh <package dir> <name> <nelx> <width> <height> <steps> [options]   ('sum' also sets 'tight')
cd "$(dirname "$0")/../../.."; K=$1; N=$2; shift 2; [[ " $* " == *" sum "* && " $* " != *" tight "* ]] && set -- "$@" tight; [ -e replication/checks/classic/$N.txt ] && exit 0
OMP_NUM_THREADS=2 python3 replication/checks/classic/reference.py $K replication/checks/classic/$N.npz "$@" > replication/checks/classic/$N.txt 2>&1; echo "options: $*" >> replication/checks/classic/$N.txt; tail -n2 replication/checks/classic/$N.txt
