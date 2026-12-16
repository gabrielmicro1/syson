#!/bin/bash
# First-time setup of SysON with the chat panel. "setup --check" only reports what is missing. (macOS: double-click it, or run it in Terminal)
cd "$(dirname "$0")"
command -v node > /dev/null || { echo 'Node.js is missing: brew install node'; read -r -p 'Press Enter to close'; exit 1; }
node setup/kit.mjs setup "$@" || read -r -p 'Press Enter to close'
