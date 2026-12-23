# SuperProvenanceWidgets (SW) Showcase
A showcase of applications developed using SuperProvenanceWidgets, the second generation of ProvenanceWidgets.

## Setup
- Open the command line/terminal on your machine and navigate to this project's top-level directory (i.e. where this file is).
- Download and install node, npm from https://nodejs.org/en/download/. Optionally, use the <a href="https://github.com/nvm-sh/nvm" target="_blank">nvm (Node Version Manager)</a> to quickly install and use different versions of node via the command line. Note the node version used by the CI workflow (`.github/workflows/build.yaml`), which builds with Node 22.x. Vite 6 requires Node 18 or newer.

Use `main` for showcase changes and `pr/widget-scalability` for changes to
the linked `../ProvenanceWidgets` package. For a fresh checkout, run these
commands from the showcase directory.

```sh
git clone --branch pr/widget-scalability https://github.com/pastyy/ProvenanceWidgets.git ../ProvenanceWidgets
npm ci --prefix ../ProvenanceWidgets
npm ci
```

If the sibling checkout is already on that branch, skip the clone.
CI pins a tested PW commit in `.github/workflows/build.yaml`. Update that revision when the showcase needs new widget changes.
Rebuild it with `npm run build:library --prefix ../ProvenanceWidgets` after source changes.

## Run
- `npm run start`
- Open the browser at [http://localhost:5173/showcase](http://localhost:5173/showcase).

## Test
- `npm run test`.

## Build
- `npm run build`.


