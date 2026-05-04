# test-site — multi-page Next.js app for uiprobe

Four pages, two modals, top navigation. Several intentional bugs across
surfaces — see [`PROBLEMS.md`](./PROBLEMS.md) for the full list.

## Routes

- `/` — Home (hero + post cards)
- `/posts` — Post list
- `/posts/[id]` — Post detail (with delete-confirmation modal)
- `/settings` — Settings form

## Tagged elements

The source is sprinkled with `data-uiprobe="..."` attributes — the scanner
picks them up automatically when uiprobe runs. Quick count:

```sh
grep -roE 'data-uiprobe="[^"]+"' app | sort -u | wc -l
```

## Run

```sh
npm install
npm run dev          # http://localhost:3002
```

## Probe it

From the repo root (the uiprobe project, one level up):

```sh
# one-time: scaffold deck/recipe
cd ..               # to ui-probe repo root
uiprobe init --target http://localhost:3002 --source test-site/app --id test-site --yes

# point uiprobe at this deck
uiprobe use test-site

# run the formal suite (currently has zero checks until you add them — that's fine)
uiprobe review

# ask one-shot questions about the captured run
uiprobe judge "is the hero heading positioned correctly?"
uiprobe ask "verify clicking the Delete button in the confirmation modal removes the post"
uiprobe ask "on mobile (390px wide) does the New post button overlap the user menu?"

# interactive — pop the in-page overlay for each unack'd surface
uiprobe review --interactive
```

## Open the dashboard

```sh
uiprobe ui          # http://localhost:4321
```
