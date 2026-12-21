# Review the starter and website locally

Start in the repository root with Node 22+ and npm. Use fresh output paths. No command below publishes anything.

## Export the Next.js template

```sh
npm ci
npm run check
node tools/template.mjs
cd dist/template
npm ci
npm run build
npm run dev
```

The standalone GitHub template root is **dist/template** immediately after export, before installing dependencies. It contains the Next.js application, tests, hook, example and lockfile. The sibling `dist/vacation-rental.tgz` contains the same files. The export uses an explicit allowlist. The source directory `starter/` alone omits the shared modules and tests.

Check the JSON reply at http://127.0.0.1:3000/api/stay?seed=7 and add &pending=1 to pause for approval. See [the starter guide](../starter/README.md). The released alpha.3 supplies the root exchange. The export copies the candidate simulation module until it is available from npm. Do not substitute an unpublished version number.

Creating a separate repository, selecting its name and license, and enabling GitHub’s template setting require the release owner’s decision. Keep the package repository independent. Use the clean export or unpack the archive into an empty directory for review.

## Preview the simulation landing page

Open `/simulate.html` for the interactive simulation or `/simulate.md` for its text version. The docs and `llms.txt` link to it. The static overlay must omit `index.html` and `index.md`. The homepage keeps its original three rings, navigation, commands and share card. Run `node site/check.mjs PATH_TO_MERGED_PREVIEW` to verify both homepage files against their pinned hashes after combining the assets.

From the repository root, after the template export, run

```sh
npm ci --prefix site
site/node_modules/.bin/playwright install chromium webkit
node site/build.mjs
node site/check.mjs
```

The builder reads seven public text assets and checks their exact SHA-256 values in `site/baseline.json`. Alternatively pass a local copy of the matching static assets as the first argument and a fresh output directory as the second. On drift review the differences before updating the pins. Set CHROME and WEBKIT to existing browser executables if needed.

`dist/site` contains only the changed static files. Overlay these on a fresh local copy of the same static release for full navigation. The adapter guide identifies Kismet as the example data source for a Fate.js adapter. Preserve unrelated assets including the original `examples/vacation-rental.mjs` and contact routes. Preview using a loopback static server. No server configuration is included. The browser checks intercept requests locally and never submit forms.

`site/guides.mjs` supplies the shared command, task pages and agent indexes. The new download at `/rental.mjs` bundles the candidate harness while importing the published root package. The browser uses the same source. Verify outputs from an empty consumer against the pinned npm install. No npm or template publication is required for this site candidate.

To undo locally, discard the generated output and use the previous static export. The previous npm package continues to support its three examples. Public distribution, package version selection, repository settings and deployment are separate decisions.
