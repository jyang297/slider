# examples/

Internal demo fixtures used during development. Not part of the published
package — `npm pack` excludes this directory entirely.

## Contents

- `test-site/` — multi-page Next.js app with intentional bugs. Used to
  exercise every uiprobe command end-to-end. See `test-site/PROBLEMS.md`
  for the planted defect list.
- `decks/test-site/` — the deck and slides authored against the test-site
  during development. Includes saved scenarios under
  `decks/test-site/scenarios/*.md`.
- `recipes/test-site/` — the recipe paired with the test-site deck.

## Running the demo

From the repo root:

```sh
cd examples/test-site && npm install && npm run dev
# in a second terminal, from the repo root:
uiprobe review
uiprobe judge "look at the home page screenshots — anything wrong?"
uiprobe ask "verify the user menu opens when clicked"
uiprobe ui                 # http://localhost:4321
```

The repo's root `uiprobe.config.json` is wired to point at this directory's
`decks/` and `recipes/`, so the demo works as soon as `examples/test-site`
is running on `http://localhost:3002`.

## What a real consumer gets

Nothing in here. They install the package globally (`npm install -g`),
then run `uiprobe init` in their own project. Init creates fresh
`uiprobe.config.json`, `recipes/<id>/`, and `decks/<id>/` at *their* repo
root — none of these dev-time fixtures travel with the package.
