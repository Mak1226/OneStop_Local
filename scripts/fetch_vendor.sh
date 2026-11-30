#!/usr/bin/env bash
# Downloads the open-source libraries the apps bundle (React, Babel, Phosphor icons, Inter font) into vendor-src/.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor-src && cd vendor-src
fetch() {  # npm package, version, folder name
  if [ -d "$3/package" ]; then echo "have $3"; return; fi
  tgz=$(npm pack "$1@$2" --silent)
  mkdir -p "$3" && tar -xzf "$tgz" -C "$3" && rm "$tgz"
  echo "got $3"
}
fetch react 18.3.1 react-18.3.1
fetch react-dom 18.3.1 react-dom-18.3.1
fetch @babel/standalone 7.29.0 babel-standalone-7.29.0
fetch @phosphor-icons/web 2.1.1 phosphor-icons-web-2.1.1
fetch @fontsource/inter 5.1.0 fontsource-inter-5.1.0
