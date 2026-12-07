#!/bin/bash
set -euo pipefail

usage() {
  printf 'Usage: %s /path/to/Custom\ Start\ Page.app [--registered]\n' "$(basename "$0")" >&2
  exit 2
}

if (( $# < 1 || $# > 2 )) || [[ -n "${2:-}" && "$2" != "--registered" ]]; then
  usage
fi
if [[ "$1" != *.app || ! -d "$1/Contents" ]]; then
  usage
fi
app="$(cd "$1" && pwd -P)"
extension_point="com.apple.Safari.web-extension"
extension=""
shopt -s nullglob
for candidate in "$app"/Contents/PlugIns/*.appex; do
  point="$(/usr/libexec/PlistBuddy -c 'Print :NSExtension:NSExtensionPointIdentifier' \
    "$candidate/Contents/Info.plist" 2>/dev/null || true)"
  if [[ "$point" != "$extension_point" ]]; then
    continue
  fi
  if [[ -n "$extension" ]]; then
    printf '%s\n' 'The app embeds more than one Safari Web Extension.' >&2
    exit 1
  fi
  extension="$candidate"
done
if [[ -z "$extension" ]]; then
  printf '%s\n' 'The app does not embed a Safari Web Extension.' >&2
  exit 1
fi

manifest="$extension/Contents/Resources/manifest.json"
manifest_name="$(plutil -extract name raw -o - "$manifest")"
manifest_version="$(plutil -extract version raw -o - "$manifest")"
start_page="$(plutil -extract chrome_url_overrides.newtab raw -o - "$manifest")"
if [[ "$manifest_name" != "Custom Start Page" || "$start_page" != "start.html" ||
      ! -f "$extension/Contents/Resources/$start_page" ]]; then
  printf '%s\n' 'The embedded extension is missing the Custom Start Page manifest or new-tab page.' >&2
  exit 1
fi

codesign --verify --deep --strict --verbose=2 "$app"
codesign --verify --strict --verbose=2 "$extension"

developer_team() {
  local details team
  details="$(codesign -dv --verbose=4 "$1" 2>&1)"
  team="$(sed -n 's/^TeamIdentifier=//p' <<< "$details")"
  if [[ ! "$team" =~ ^[A-Z0-9]{10}$ ]] || ! grep -q '^Authority=Developer ID Application:' <<< "$details"; then
    printf 'Missing Developer ID Application signature: %s\n' "$1" >&2
    return 1
  fi
  printf '%s\n' "$team"
}

app_team="$(developer_team "$app")"
extension_team="$(developer_team "$extension")"
if [[ "$app_team" != "$extension_team" ]]; then
  printf '%s\n' 'The app and extension are signed by different Developer ID teams.' >&2
  exit 1
fi

xcrun stapler validate "$app"
spctl --assess --type execute --verbose=2 "$app"

if [[ "${2:-}" == "--registered" ]]; then
  identifier="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$extension/Contents/Info.plist")"
  registrations="$(pluginkit -mAvv -p "$extension_point" -i "$identifier")"
  if ! grep -Fq -- "$extension" <<< "$registrations"; then
    printf 'PlugInKit does not list the extension at %s. Launch the containing app first.\n' "$extension" >&2
    exit 1
  fi
  printf '%s\n' "$registrations"
fi

printf 'Verified Custom Start Page %s and matching Developer ID team %s.\n' "$manifest_version" "$app_team"
