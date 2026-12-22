#!/bin/zsh
# Label, build the table, train and test, with whatever has been downloaded so far.
cd "$(dirname "$0")/.."; export OMP_NUM_THREADS=3 OMP_WAIT_POLICY=passive; py=/tmp/grimtrain/bin/python
# Once the benchmark exists, the next exam must not retrain on or rescore it.
if [[ -f .harvest/fate-20261222-1600/current.json ]]; then
  set -e
  export PYTHONDONTWRITEBYTECODE=1
  if [[ ! -f .harvest/fate-next/candidate.json ]]; then
    "$py" training/recalibrate.py
  fi
  if [[ ! -f .harvest/fate-next/exam-coins.json ]]; then
    "$py" training/next_exam.py --prepare
  fi
  "$py" training/next_exam.py --grade
  echo "== RUN DONE $(date)"
  exit 0
fi
echo "== $(date) charts $(ls .harvest/jup | wc -l), trades read $(ls .harvest/evidence | wc -l)"
python3 training/causes.py; node --no-warnings training/moments.mjs; nice -n 5 $py training/train.py; nice -n 5 $py training/how.py
echo "== RUN DONE $(date)"
