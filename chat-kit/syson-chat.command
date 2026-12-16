#!/bin/bash
# SysON with the chat panel (macOS). Double-click for a menu, or: ./syson-chat.command start|stop|update|reimport [options]
cd "$(dirname "$0")"
command -v node > /dev/null || { echo 'Node.js is missing: brew install node'; read -r -p 'Press Enter to close'; exit 1; }
cmd=$1
if [ -z "$cmd" ]; then
  echo 'SysON chat'
  echo '  1  Start      SysON, the chat bridge, then the browser'
  echo '  2  Stop       the bridge and SysON (projects are kept)'
  echo '  3  Update     the kit and the SysON image, then restart'
  echo '  4  Reimport   rebuild the SysON projects from the .sysml files'
  read -r -p 'Choose 1-4: ' n
  case $n in 1) cmd=start;; 2) cmd=stop;; 3) cmd=update;; 4) cmd=reimport;; *) exit 1;; esac
  set -- "$cmd"
fi
node setup/kit.mjs "$@" || read -r -p 'Press Enter to close'