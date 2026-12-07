#!/bin/bash
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
name="Custom Start Page"
bundle_id="local.customstartpage"

if ! packager="$(xcrun --find safari-web-extension-packager 2>/dev/null)"; then
  printf '%s\n' 'Full Xcode is required. Select it in Xcode → Settings → Locations → Command Line Tools.' >&2
  exit 1
fi

mkdir -p "$repo/build"
output="$(mktemp -d "$repo/build/safari-macos.XXXXXX")"
resources="$output/extension-resources"
mkdir "$resources"

# Package only tracked extension files. Local exports and wallpapers may be present in the workspace.
while IFS= read -r -d '' resource; do
  relative="${resource#extension/}"
  if [[ ! -f "$repo/$resource" || -L "$repo/$resource" ]]; then
    printf 'Missing or invalid extension resource: %s\n' "$resource" >&2
    exit 1
  fi
  mkdir -p "$resources/$(dirname "$relative")"
  cp "$repo/$resource" "$resources/$relative"
done < <(git -C "$repo" ls-files -z -- extension)

if [[ ! -f "$resources/manifest.json" ]]; then
  printf '%s\n' 'The extension manifest is missing from the tracked resources.' >&2
  exit 1
fi

"$packager" "$resources" \
  --macos-only --swift --app-name "$name" --bundle-identifier "$bundle_id" \
  --project-location "$output" --copy-resources --no-open --no-prompt

printf '\nGenerated project under %s\n' "$output"
printf '%s\n' 'Archive the macOS app and export a notarized Developer ID build.'
