# SuperProvenanceWidgets (SW) Showcase
A showcase of applications developed using SuperProvenanceWidgets, the second generation of ProvenanceWidgets.

## Setup
- Open the command line/terminal on your machine and navigate to this project's top-level directory (i.e. where this file is).
- Download and install node, npm from https://nodejs.org/en/download/. Optionally, use the <a href="https://github.com/nvm-sh/nvm" target="_blank">nvm (Node Version Manager)</a> to quickly install and use different versions of node via the command line. Note the node version used by the CI workflow (`.github/workflows/build.yaml`), which builds with Node 22.x. Vite 6 requires Node 18 or newer.

The scalable playground uses the local package in `../ProvenanceWidgets`. Its
`prepare` script builds the library during installation. For a fresh checkout,
run these commands from the showcase directory to combine selection binning
and Input Text smoothing at the revisions used by CI.

```sh
git clone --no-checkout https://github.com/pastyy/ProvenanceWidgets.git ../ProvenanceWidgets
git -C ../ProvenanceWidgets switch -c integration/showcase-text-smoothing 508766cdcce703fd7cc424698fe72a8637c89c8b
git -C ../ProvenanceWidgets merge --no-edit 18b830719ee23ebbb03f8804f503b87285cd8d85
npm ci --prefix ../ProvenanceWidgets
npm ci
```

If the sibling checkout already includes both changes, skip the Git commands.
Rebuild it with `npm run build:library --prefix ../ProvenanceWidgets` after source changes.

## Run
- `npm run start`
- Open the browser at [http://localhost:5173/showcase](http://localhost:5173/showcase).

## Test
- `npm run test`.

## Build
- `npm run build`.


