#!/usr/bin/env bash
# Draws every iPhone widget into out/ (docs/phone-widgets.md, "Pictures of the widgets"). Needs a Mac with Xcode; on
# GitHub, the "Phone widgets' pictures" workflow runs it on each pull request that changes a widget.
set -euo pipefail
cd "$(dirname "$0")"

# The widgets' own Swift, as a library: its @main entry point stays in the extension.
rm -rf Sources out
mkdir -p Sources/WidgetViews
for file in ../targets/widgets/*.swift; do
  sed 's/^@main$//' "$file" >"Sources/WidgetViews/$(basename "$file")"
done

# Any iPhone simulator will do: the pictures set their own sizes.
device=$(xcrun simctl list devices available -j |
  jq -r '[.devices | to_entries[] | select(.key | test("iOS")) | .value[] | select(.name | startswith("iPhone"))][0].udid')
if [ -z "$device" ] || [ "$device" = null ]; then
  echo "No iPhone simulator: install one in Xcode → Settings → Components." >&2
  exit 1
fi

# Xcode makes the package's schemes itself; the one that runs the tests is named after the package.
schemes=$(xcodebuild -list -json | jq -r '(.workspace // .project).schemes[]')
echo "Schemes: $(echo $schemes)"
scheme=$(echo "$schemes" | grep -x 'WidgetPictures-Package' || echo "$schemes" | grep -x 'WidgetPictures' ||
  echo "$schemes" | head -n 1)
xcodebuild test -scheme "$scheme" -destination "id=$device" -quiet
echo "Drew $(ls out | wc -l | tr -d ' ') pictures into $(pwd)/out"
