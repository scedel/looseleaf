# Looseleaf

A quiet place to write on your phone and computer. It opens from the Home Screen, works with no signal, and saves as you type.

**Your writing is not in this repository.** Only the app's code is. What you write stays on your device until you export it, back it up or turn on sync.

## Put it on your iPhone

1. Open the app's web address in Safari.
2. Tap Share, then **Add to Home Screen**. Leave **Open as Web App** on, then tap **Add**.
3. Open Looseleaf from the Home Screen and write there. Safari and the Home Screen app keep separate storage.

## Use it on a computer

Open the same web address in any browser. The list sits on the left and your writing on the right. Nothing to install, though Safari's **Add to Dock** or Chrome's install button gives it its own window.

## Sync your devices

Sync is off until you turn it on. It keeps your writing in a second, **private** GitHub repository called `looseleaf-writing`, and refuses to run if that repository is public.

On each device: tap **…**, then **Sync across devices**, and follow the three steps. You make one GitHub key that can open only that repository, and paste it in.

- Writing always saves on the device first, then syncs a few seconds after you pause. With no signal it waits.
- Edits made in two places are combined. If the same words changed in both, you keep both lines.
- Anyone who has the key can read your writing. It is stored in the browser on each device, so only turn on sync on devices you trust. To cut off a lost device, delete the key on GitHub.
- The key lasts a year. The app tells you when it needs a new one.

## See and undo changes

Open a piece, tap **…**, then **Version history**. Each version shows when it was made, on which device, and what was added or removed. **Restore** brings one back as a new version, so nothing is lost.

A version covers one sitting: a new one starts after a 10-minute break or 30 minutes of writing.

## Keep your writing safe

- Back up: tap **…** on the list, then **Back up everything**. You get one zip file of Markdown files. Save it to iCloud Drive.
- Restore: tap **…**, then **Restore or import**, and choose the zip. Restoring never erases newer writing.
- Deleting the app from your Home Screen deletes the writing in it. Sync or back up first.

## Change the app

Read `START-HERE.md` first. There is nothing to build or install. Edit the files, run `tests/run.sh`, then change `VERSION` in `sw.js` so phones pick up the update. A phone gets the update the next time it opens the app with signal, and shows it the time after that.

| File | What it does |
| --- | --- |
| `index.html`, `app.css` | Screens and look |
| `app.js` | Editing, saving, search, backup |
| `format.js` | Markdown, Word, web page, plain text and zip. Also compares and combines versions |
| `sync.js` | Keeps devices in step through GitHub |
| `tests/` | Checks that no words get lost, in a Safari engine and a Chrome engine |
| `fonts/` | Newsreader and Figtree, both free under the Open Font License |
| `sw.js` | Keeps the app on the phone for offline use |
