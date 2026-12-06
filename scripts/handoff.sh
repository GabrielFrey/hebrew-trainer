#!/usr/bin/env bash
# Печатает пакет передачи работы: docs/HANDOFF.md + живое состояние репозитория.
cd "$(dirname "$0")/.." || exit 1
cat docs/HANDOFF.md
echo; echo "## Живое состояние"
echo "Ветка: $(git rev-parse --abbrev-ref HEAD)"
echo "buildNumber: $(grep -m1 buildNumber apps/mobile/app.json | tr -d ' ,')"
echo; echo "Последние коммиты:"; git log --oneline -8
echo; echo "Незакоммиченное:"; git status --short | grep -v 'biti-build\|\.claude' || true
