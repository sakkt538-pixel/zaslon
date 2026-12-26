#!/bin/bash
# сборка и загрузка сайта: deploy.sh "что изменилось"
set -e; cd /home/claude/game/pub && python3 build.py /home/claude/zaslon; cd /home/claude/zaslon; git add -A; git commit -q -m "$1" || true; timeout 300 git push -q origin main 2>&1 | grep -v "negotiation" || true; h=$(git rev-parse --short=7 HEAD); echo "загружено $h"
for i in $(seq 1 24); do r=$(gh api "repos/sakkt538-pixel/zaslon/actions/runs?per_page=5" --jq '.workflow_runs[]|[.head_sha[0:7],.status,(.conclusion//"")]|@csv' 2>/dev/null | grep "$h" | head -1); case "$r" in *completed*) echo "сайт обновлён: $r"; exit 0;; esac; sleep 6; done; echo "ещё собирается: $r"
