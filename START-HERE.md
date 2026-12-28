# Start here

Read this page first when you come back to Looseleaf, or give it to an agent and say "continue". `README.md` explains how to use the app.

Last updated: December 27, 2026, at version `looseleaf-4`.

## Where things are

- **The app:** this public repo. GitHub Pages serves the `main` branch, so every push to it goes live.
- **The writing:** a separate private repo, `looseleaf-writing`. Never put writing, or a key, in this one.
- **The key:** each device keeps its own copy in browser storage. It opens only the private repo and lasts at most 365 days.

## What works, and how we know

- **Proven on real devices:** an iPhone and a Mac both save to the private repo.
- **Tested in a Safari engine and a Chrome engine:** everything in `tests/`.
- **Untested:** the keyboard and formatting bar on a real iPhone, the app on an iPad, and what the app does on the day a key expires.

## Known problem

The app can show "Synced" after a save to GitHub fails, because a later check that only reads still succeeds. The writing is safe on the device. The line to change is in `run` in `sync.js`: `if(state!=='ok')set('ok')`.

## Decisions

- **A web app, not a native one.** It started on a phone with no Mac at hand. A native app is still the goal and is on hold. A free Apple account's apps stop working after 7 days, and iCloud sync needs the paid membership.
- **GitHub for sync,** because it needed no new account and no server.
- **The look comes from a Claude Doc,** measured from its PDF. Its fonts belong to Anthropic, so the app uses Newsreader and Figtree, the closest free fonts we found.
- **Left out on purpose:** comments, sharing, suggestions, folders, tags, text colors and direct PDF export.

## What the first build taught us

- **Safari and the Home Screen app keep separate storage.** That is why an iPhone's Safari tab shows only the install steps.
- **GitHub's "Create a tree" call wants a tree's ID** in `base_tree`, not a commit's. Our first stand-in for GitHub accepted either, so the tests missed it.
- **GitHub can save something without its reply arriving.** `sync.js` writes down what it is about to send, then checks whether it landed.
- **A device can lose its record of the last sync.** Without that record, the app kept only the newer side of a conflict. It now rebuilds the record from memory.
- **A fix we can't explain isn't a fix.** We corrected one bug and the lost words seemed to stop. The cause was the lost record above, and only a trace showed it.
- **Ask for the real reference.** We got the heading weight wrong from screenshots. The PDF gave exact numbers.

## Before you publish a change

1. Run `tests/run.sh`. It takes about 12 minutes.
2. Change `VERSION` in `sw.js`, or phones keep the old copy.
3. Update this page.
