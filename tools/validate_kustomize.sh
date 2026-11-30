#!/usr/bin/env bash
# Run `kustomize build` for every directory that has a kustomization file.
# Catches broken kustomize overlays (e.g. a bad image newTag edit) before
# ArgoCD does. If the repo has no kustomization files, this is a no-op
# success so the workflow stays green until overlays are introduced.
set -euo pipefail

cd "$(dirname "$0")/.."

if command -v kustomize >/dev/null 2>&1; then
  BUILD=(kustomize build)
elif command -v kubectl >/dev/null 2>&1; then
  BUILD=(kubectl kustomize)
else
  echo "ERROR: neither kustomize nor kubectl is available" >&2
  exit 1
fi

found=0
while IFS= read -r -d '' kfile; do
  dir="$(dirname "$kfile")"
  found=1
  echo "== ${BUILD[*]} $dir"
  "${BUILD[@]}" "$dir" >/dev/null
done < <(find . -path ./.git -prune -o \
  \( -name kustomization.yaml -o -name kustomization.yml \) -print0)

if [ "$found" -eq 0 ]; then
  echo "No kustomization.yaml/yml found; nothing to build (OK)."
fi
echo "kustomize build check done."
