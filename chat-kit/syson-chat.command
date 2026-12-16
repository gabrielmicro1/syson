#!/bin/bash
# SysON with the chat panel (macOS). Double-click for a menu, or: ./syson-chat.command start|stop|new|fork|update|reimport [options]
cd "$(dirname "$0")"
command -v node > /dev/null || { echo 'Node.js is missing: brew install node'; read -r -p 'Press Enter to close'; exit 1; }
cmd=$1
if [ -z "$cmd" ]; then
  echo 'SysON chat'
  echo '  1  Start          SysON, the chat bridge, then the browser'
  echo '  2  Stop           the bridge and SysON (projects are kept)'
  echo '  3  New model      a new model from scratch, with its SysON project'
  echo '  4  Fork a model   a copy of a model (with its history) to make new tasks from it'
  echo '  5  Update         the kit and the SysON image, then restart'
  echo '  6  Reimport       rebuild the SysON projects from the .sysml files'
  read -r -p 'Choose 1-6: ' n
  case $n in 1) cmd=start;; 2) cmd=stop;; 3) cmd=new;; 4) cmd=fork;; 5) cmd=update;; 6) cmd=reimport;; *) exit 1;; esac
  set -- "$cmd"
fi
node setup/kit.mjs "$@" || read -r -p 'Press Enter to close'
