#!/usr/bin/env bash
# Builds this SysON repository (with the chat panel) into the local Docker image syson-chat:local.
# Needs JDK 21, Maven, Node 20+, Docker, and gh logged in with the read:packages scope (SysON's Maven and npm packages
# come from GitHub Packages). The token comes from `gh auth token` and is never written to a file.
# JDK and Maven are taken from the PATH, or from JAVA_HOME / MAVEN_HOME; build/build.env (not in git) may set them.
# Usage: build.sh [all|frontend|backend|image]   (Git Bash on Windows)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=${SYSON_REPO:-$(cd "$HERE/../.." && pwd)}
[[ -f $HERE/build.env ]] && source "$HERE/build.env"
unixpath() { if command -v cygpath > /dev/null; then cygpath -u "$1"; else echo "$1"; fi; }
if [[ -n ${JAVA_HOME:-} ]]; then
  export PATH="$(unixpath "$JAVA_HOME")/bin:$PATH"
  command -v cygpath > /dev/null && JAVA_HOME=$(cygpath -w "$JAVA_HOME")   # Maven on Windows wants C:\...
  export JAVA_HOME
fi
[[ -n ${MAVEN_HOME:-} ]] && export PATH="$(unixpath "$MAVEN_HOME")/bin:$PATH"
for tool in java mvn npm docker gh git; do command -v $tool > /dev/null || { echo "missing: $tool"; exit 1; }; done
LOGS=$HERE/logs; mkdir -p "$LOGS"
export GITHUB_TOKEN=${GITHUB_TOKEN:-$(gh auth token)}
export PASSWORD=$GITHUB_TOKEN          # read by the repository's settings.xml
NPMRC=$HERE/npmrc; command -v cygpath > /dev/null && NPMRC=$(cygpath -w "$NPMRC")
export NPM_CONFIG_USERCONFIG=$NPMRC
export CI=true
cd "$REPO"
step=${1:-all}
if [[ $step == all || $step == frontend ]]; then
  [[ ${SKIP_CI:-} ]] || { echo "== npm ci"; npm ci > "$LOGS/npm-ci.log" 2>&1; }
  echo "== npm run build"; npm run build > "$LOGS/npm-build.log" 2>&1
  rm -rf backend/application/syson-frontend/src/main/resources/static
  mkdir -p backend/application/syson-frontend/src/main/resources/static
  cp -R frontend/syson/dist/* backend/application/syson-frontend/src/main/resources/static
fi
if [[ $step == all || $step == backend ]]; then
  echo "== mvn package";   mvn -B -e -s settings.xml package -DskipTests -Dcheckstyle.skip=true -pl backend/application/syson-application -am > "$LOGS/mvn.log" 2>&1
  git checkout -- backend/services/syson-direct-edit-grammar 2>/dev/null || true
fi
if [[ $step == all || $step == image ]]; then
  # The label lets update.bat tell whether the SysON source changed since this image was built.
  echo "== docker build";  docker build -q --label "syson-chat.commit=$(git rev-parse HEAD)" -t syson-chat:local backend/application/syson-application
fi
echo "== done"
