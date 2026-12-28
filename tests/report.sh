#!/bin/bash
# 四條賽道的平衡報表，同時執行
cd "$(dirname "$0")/.." || exit 1
for id in coral-bay ember-canyon aurora-peak neon-skyway; do
  REPORT=$id npx vitest run --disable-console-intercept --reporter=verbose tests/report.test.ts 2>&1 | grep -E "falls|勝場|平均名次|Error" &
done
wait
