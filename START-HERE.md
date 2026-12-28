# Start here

Read this page first when you come back to Looseleaf, or give it to an agent and say "continue". `README.md` explains how to use the app.

Last updated: December 28, 2026, at version `looseleaf-6`.

## Where things are

- **The app:** this public repo. GitHub Pages serves the `main` branch, so every push to it goes live.
- **The writing:** a separate private repo, `looseleaf-writing`. Never put writing, or a key, in this one.
- **The key:** each device keeps its own copy in browser storage. It opens only the private repo and lasts at most 365 days.

## What works, and how we know

- **Proven on real devices:** an iPhone and a Mac both save to the private repo.
- **Tested in a Safari engine and a Chrome engine:** everything in `tests/`.
- **Real iPhone feedback:** the original landscape keyboard layout was unusable; the one-row layout was tested in a separate copy and Scott confirmed it worked much better. The follow-up change removes the top fade and button backdrop blur; that follow-up still needs a physical-device check.
- **Untested:** the app on an iPad, the exact physical keyboard and formatting interactions not covered by the landscape check, and an actual calendar-based GitHub key expiration.

## What the status words mean

- **Synced:** GitHub has everything on this device.
- **Saved. Syncing soon:** the device has it, and it goes to GitHub within about 25 seconds.
- **Saved, not synced:** the last try failed, or there is no signal. The app keeps trying by itself.
- **Saved. Sync is paused:** the key has a problem. Open **Sync across devices** to see what it is.

`tests/status.py` checks that "Synced" never shows before GitHub has the text. Versions before `looseleaf-5` showed it too early.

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
- **Make the bug happen before you fix it.** From reading the code, we thought "Synced" hid failed saves. It didn't. It showed too early, which only a test revealed.
- **Ask for the real reference.** We got the heading weight wrong from screenshots. The PDF gave exact numbers.

## Before you publish a change

1. Run `tests/run.sh`. It takes about 13 minutes.
2. Change `VERSION` in `sw.js`, or phones keep the old copy.
3. Update this page.
