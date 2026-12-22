#!/bin/zsh
# Label, build the table, train and test, with whatever has been downloaded so far.
cd "$(dirname "$0")/.."; export OMP_NUM_THREADS=3 OMP_WAIT_POLICY=passive; py=/tmp/grimtrain/bin/python
echo "== $(date) charts $(ls .harvest/jup | wc -l), trades read $(ls .harvest/evidence | wc -l)"
python3 training/causes.py; node --no-warnings training/moments.mjs; nice -n 5 $py training/train.py; nice -n 5 $py training/how.py
echo "== RUN DONE $(date)"
