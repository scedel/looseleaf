# Looseleaf

A quiet place to write on your phone. It opens from the Home Screen, works with no signal, and saves as you type.

**Your writing is not in this repository.** Only the app's code is. What you write stays on your phone until you export it or back it up.

## Put it on your iPhone

1. Open the app's web address in Safari.
2. Tap Share, then **Add to Home Screen**. Leave **Open as Web App** on, then tap **Add**.
3. Open Looseleaf from the Home Screen and write there. Safari and the Home Screen app keep separate storage.

## Keep your writing safe

- Back up: tap **…** on the list, then **Back up everything**. You get one zip file of Markdown files. Save it to iCloud Drive.
- Restore: tap **…**, then **Restore or import**, and choose the zip. Restoring never erases newer writing.
- Deleting the app from your Home Screen deletes the writing in it. Back up first.

## Change the app

There is nothing to build or install. Edit the files, then change `VERSION` in `sw.js` so phones pick up the update. A phone gets the update the next time it opens the app with signal, and shows it the time after that.

| File | What it does |
| --- | --- |
| `index.html`, `app.css` | Screens and look |
| `app.js` | Editing, saving, search, backup |
| `format.js` | Markdown, Word, web page, plain text and zip |
| `sw.js` | Keeps the app on the phone for offline use |
