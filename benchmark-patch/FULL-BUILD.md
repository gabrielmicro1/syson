# Full build of the fork (branch `model-walkthrough`, cut from `benchmark-export-fixes`)

Built on macOS arm64, 2026-12-12. Result: image `syson-benchmark:v2026.9.6-bp3-base` (local only, not pushed).
Unlike `build.sh` (class swap into the published base image), this builds everything from source.

## Prerequisites

- JDK 21 (the default `java` on the machine is newer and must not be used):
  `export JAVA_HOME=/opt/homebrew/opt/openjdk@21; export PATH=$JAVA_HOME/bin:$PATH`
- Maven 3.10.x, Node 22 / npm 10 (the repo asks for Node 24.20 / npm 11.19; npm only warns `EBADENGINE`, the build works), Docker running.
- GitHub Packages access for `npm.pkg.github.com` (npm) and `maven.pkg.github.com` (sirius-web, sirius-emf-json): a token with `read:packages` in `~/.npmrc` and in a `<server>` entry in `~/.m2/settings.xml` (server ids `github-sirius-emfjson`, `github-sirius-web`). A 401/403 means the token is missing. Do not pass `-s settings.xml`: the repo's `settings.xml` reads `${env.USERNAME}`/`${env.PASSWORD}`, which are not set locally.
- Run all commands from the repository root. Logs go to `benchmark-patch/.build-logs/` (git-ignored).

## Commands, in order

```bash
# 1. Frontend (about 15 s)
CI=true npm ci
CI=true npm run build                    # produces frontend/syson/dist/

# 2. Copy the frontend into the backend (static resources are git-ignored)
mkdir -p backend/application/syson-frontend/src/main/resources/static
cp -R frontend/syson/dist/* backend/application/syson-frontend/src/main/resources/static

# 3. Backend build with all tests (about 21 min; syson-application alone 18.6 min)
mvn -B -e clean verify -Dcheckstyle.skip=true

# 4. Application jar without tests (about 15 s; verify does not leave the jar usable by -pl alone)
mvn -B -e package -DskipTests -Dcheckstyle.skip=true -pl backend/application/syson-application -am

# 5. Image (about 6 s)
docker build -t syson-benchmark:v2026.9.6-bp3-base backend/application/syson-application

# 6. Round-trip check (about 20 s; own compose project, port 8083, tmpfs database)
SYSML_OTS=/path/to/sysml-ots IMAGE=syson-benchmark:v2026.9.6-bp3-base benchmark-patch/test.sh
```

Notes:

- `-Dcheckstyle.skip=true` is needed. Without it step 3 stops after 1 s in `syson-sysml-metamodel-services` with 5 Checkstyle errors in `SysMLElementSerializer.java` (file is 3,606 lines, limit 3,500; repeated string literals `";"` and `"."`; two inline conditionals). These come from the benchmark patch commits, not from the build setup.
- The build regenerates the tracked ANTLR files `backend/services/syson-direct-edit-grammar/.../DirectEditLexer.java` and `DirectEditParser.java` (different generator output). They show as modified afterwards; `git checkout backend/services/syson-direct-edit-grammar` restores them.
- Frontend tests were not run (`npm test` is not part of the CI build job).

## Run one test class

Run from the repository root. Upstream modules are built in the same reactor (`-am`, up to `syson-application`), and the other modules skip the test filter (`-Dsurefire.failIfNoSpecifiedTests=false`). Use the `test` phase: it needs no jar and no frontend build. Checked 2026-12-12 with `WalkthroughParserTests` (15 tests, 15 s, no Docker needed because the test uses no Spring context):

```bash
mvn -B -e test -Dcheckstyle.skip=true -pl backend/application/syson-application -am \
  -Dtest=WalkthroughParserTests -Dsurefire.failIfNoSpecifiedTests=false
```

Integration tests in `syson-application` (for example `ExpressionsControllersIntegrationTests`) use the same command with their class name; they need Docker (Testcontainers/PostgreSQL) and take longer. A single method: `-Dtest=ExpressionsControllersIntegrationTests#topLevelExpressionTextualRepresentation`. For a test in a services module, replace the `-pl` value (for example `backend/services/syson-sysml-metamodel-services`).

Checkstyle of your own files (the reactor-wide build skips it because of one old file): the plugin is bound to `validate`, so this checks both modules in about 3 s and fails on errors in any file of the two modules:

```bash
mvn -B validate -pl backend/application/syson-application-configuration,backend/application/syson-application
```

## Baseline test results (unchanged branch)

Maven reactor: 29 of 36 modules built; `syson-application` finished with `Tests run: 1132, Failures: 1, Errors: 0, Skipped: 0`, so the reactor ended in `BUILD FAILURE` and the remaining modules after it were not built by that run. All earlier modules passed.

Known baseline failure (not fixed):

- `ExpressionsControllersIntegrationTests.topLevelExpressionTextualRepresentation`: expected `s.samplingRate >= 50.0 & s.currentValue != 0.0 | s.errorCount == 0` but was `s.samplingRate >= 50.0 & (s.currentValue != 0.0 | s.errorCount == 0)`. The test encodes the upstream behavior that drops parentheses; the benchmark patch ("parenthesize operands by precedence") deliberately changes it.

## Round-trip check against bp2

`benchmark-patch/README.md` records that every fixture round-trips and validates on the Pilot. With the new image:

- `constructs`: OK (0 errors, 0 warnings). `station`: OK (0 errors, 0 warnings).
- `behavior`: FAIL (4 errors: `Couldn't resolve reference to Element 'isEmpty'` / `'size'`) and the `.expect` check `attribute noFlags : Boolean = SequenceFunctions::isEmpty\(flags\) or SequenceFunctions::size\(flags\) < 2;` is missing. The export drops the `SequenceFunctions::` qualifier.

Cause (identified by diff, not yet verified by rebuild): the fix for "standard library call keeps its qualified name" (`getInvokedTypeName` in `SysMLElementSerializer.java`) exists only as an uncommitted edit in the main checkout and was deliberately left out of this branch. bp2 was built with it. So the branch as committed does not reproduce bp2 on that fixture; committing that edit would be expected to close the gap.

That edit was later committed (`eb7ad6c2`); with the bp3 image below all three fixtures pass.

## The bp3 image (model walkthrough)

`syson-benchmark:v2026.9.6-bp3` is built from source with the commands above; only the tag differs. It is built for the local platform only (macOS arm64 gives a `linux/arm64` image), stays local and is not pushed. `build.sh` (class swap into the published image, `PUSH_IMAGE` for a multi-platform push) is not used for bp3: the walkthrough adds classes, a GraphQL schema, a Liquibase change log and frontend code, which a class swap cannot carry.

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21; export PATH=$JAVA_HOME/bin:$PATH
CI=true npm ci && CI=true npm run build
rm -rf backend/application/syson-frontend/src/main/resources/static
mkdir -p backend/application/syson-frontend/src/main/resources/static
cp -R frontend/syson/dist/* backend/application/syson-frontend/src/main/resources/static
mvn -B -e clean package -DskipTests -Dcheckstyle.skip=true -pl backend/application/syson-application -am
docker build -t syson-benchmark:v2026.9.6-bp3 backend/application/syson-application
git checkout -- backend/services/syson-direct-edit-grammar   # if the ANTLR files show as modified
SYSML_OTS=/path/to/sysml-ots IMAGE=syson-benchmark:v2026.9.6-bp3 benchmark-patch/test.sh
```

Build the image before running `mvn clean verify` (or after it, with the `package` step again): `verify` starts with `clean`, and the image copies `target/syson-application-*.jar`. Clear the old `static` folder first so that bundles of earlier builds do not end up in the jar.

Current image: `syson-benchmark:v2026.9.6-bp3`, id `sha256:63a9c970fe055f9b51cf402cac9127fb97e98146cc39f70a4a9eb465d01fd43b` (2026-12-12, branch head `ac127936`, frontend built with the clean environment below).

### Build-time environment values in the frontend bundle

The upstream `frontend/syson/vite.config.js` defines `'process.env': { ...process.env, ... }`, so `vite build` writes the environment of the build process into `index-*.js`. Through `npm run build` (npm and turbo) that includes `USER`, `HOME`, `PATH`, `PWD`, `INIT_CWD` and the `npm_config_*` paths. An image built that way on a personal machine therefore carries that machine's user name, home path and PATH, and each build gives a different bundle. Turbo filters the environment, so tokens and other variables were not found, but a `vite build` run outside turbo would embed everything that is set.

For an image meant for distribution, build the frontend in a clean environment: in CI, or locally by calling `vite` directly with a minimal environment (`npm ci` as usual first, since it needs the registry token from the normal environment):

```bash
NODE=$(node -p process.execPath)
(cd frontend/syson-components && env -i PATH=/usr/bin:/bin HOME=/var/empty CI=true "$NODE" ../../node_modules/vite/bin/vite.js build)
(cd frontend/syson && env -i PATH=/usr/bin:/bin HOME=/var/empty CI=true npm_package_version=2026.9.6 "$NODE" ../../node_modules/vite/bin/vite.js build)
```

`npm_package_version` feeds the version shown in the footer (`VITE_APP_VERSION`); `git` must be in `/usr/bin` for the commit hash. This skips the `tsc` type check of `npm run build`; run `npm run build` once before for that. Checked on 2026-12-12: after this build, neither the user name nor the home path appears anywhere in `frontend/syson/dist` (both were present after `npm run build`), and the bundle's `process.env` holds only `CI`, `HOME`, `NODE_ENV`, `PATH`, `npm_package_version` and a macOS `__CF_USER_TEXT_ENCODING`. The repository path itself must not reveal anything either: nothing in the bundle referred to it after this build. Do not change `vite.config.js` for this; it is upstream code.

Database: the image's `application.properties` sets `spring.liquibase.change-log=classpath:db/syson/db.changelog-master.xml`. That master includes Sirius Web's `db/db.changelog-master.xml` and then adds the `syson_walkthrough` table. A deployment that overrides `spring.liquibase.change-log` (environment variable `SPRING_LIQUIBASE_CHANGELOG` or a properties file) must point it at `classpath:db/syson/db.changelog-master.xml`; pointing it at Sirius Web's master leaves the `syson_walkthrough` table out, so walkthroughs cannot be stored or read (not tried; follows from the change logs). An existing bp2 database upgrades in place: on first start Liquibase runs only the walkthrough change set (`Run: 1, Previously run: 22`) and the Sirius Web change sets keep their file names, so none is run again.

Checks done on the bp3 image (2026-12-12):

- `mvn -B -e clean verify -Dcheckstyle.skip=true`: same result as the baseline: `syson-application` `Tests run: 1197, Failures: 1` (the 65 extra tests are the walkthrough tests), the one failure being `ExpressionsControllersIntegrationTests.topLevelExpressionTextualRepresentation`; all earlier modules pass. It took 49.5 min on a loaded machine. Frontend: `npx vitest run` in `frontend/syson-components`, 41 tests in 8 files pass.

- Rebuilt at `ac127936` (frontend change only): `npx vitest run` 45 tests in 8 files pass, `GeneralPurposeTests` pass, `test.sh` and the end-to-end test (twice) pass on the new image; the backend suite was not re-run.
- `benchmark-patch/test.sh`: `behavior`, `constructs` and `station` all OK (0 errors, 0 warnings), content checks OK.
- Upgrade: a bp2 database with a project, opened by bp3, keeps the project, model and diagram; `databasechangelog` goes from 22 to 23 rows, the new row being `db/syson/walkthrough.changelog.xml::2026-12-12-create-syson-walkthrough::micro1`.
- `docker compose restart` keeps an uploaded walkthrough (same steps, same resolved ids).
- Playwright end-to-end test `integration-tests-playwright/playwright/e2e/walkthrough.spec.ts` passes (see below for how to run the suite against a local image).

## Running the Playwright suite against a local image

`playwright.config.ts` uses `http://localhost:8080` when `CI` is set and `http://localhost:5173` otherwise, and `PlaywrightProject` always sends its GraphQL calls to `http://localhost:8080/api/graphql`. When port 8080 is free, publish the image there and run `CI=true npx playwright test --project=chromium` from `integration-tests-playwright` (the `firefox` project needs `npx playwright install firefox`; `@playwright/test` 1.62.0 expects Chromium build 1234). When 8080 is taken, a local config that extends `playwright.config.ts` with another `baseURL` plus a forwarding proxy for the fixed API address works, but must not be committed (the general purpose tests scan every `.ts` file of the folder).
