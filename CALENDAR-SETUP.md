# Google Calendar sync

A small Google Apps Script runs inside **bournfamily6@gmail.com**. Every 15 minutes it reads every calendar in that account (its own, plus any shared with it) and copies the next 30 days of events into the hub. New calendars show up on their own. Hide any you don't want under **Parent → 📅 Calendars**.

## 1. Update Firebase rules (1 minute)
Firebase console → **family-hub-bsc** → **Firestore → Rules**. Paste in the whole of `firestore.rules` from this repo and click **Publish**.

## 2. Let bournfamily6 write to Firebase (1 minute)
Skip this if bournfamily6 already owns the Firebase project.
1. Firebase console → ⚙ **Project settings → Users and permissions → Add member**.
2. Enter `bournfamily6@gmail.com`, role **Editor**, and click **Add member**.

## 3. Share calendars with bournfamily6
Do this from each account whose calendar should show (yours, Coffee's, anyone else):
1. calendar.google.com → ⚙ **Settings** → click the calendar on the left.
2. **Share with specific people → Add people** → `bournfamily6@gmail.com` → **See all event details** → **Send**.
3. Signed in as bournfamily6, open the email and click the link to add the calendar.

Calendars bournfamily6 owns itself (like a family calendar made there) need nothing.

## 4. Create the script (signed in as bournfamily6)
1. Go to https://script.google.com → **New project**. Name it **Family Hub Calendar Sync**.
2. ⚙ **Project Settings** → tick **Show "appsscript.json" manifest file in editor**.
3. Back in the editor, replace the contents of `appsscript.json` and `Code.gs` with the files in `calendar-sync/`.
4. In `Code.gs`, set `HOUSEHOLD_ID` to the ID shown under **Parent → Family & sharing → Household ID**. Click 💾 **Save**.

## 5. Turn it on
1. Pick **setup** in the function dropdown and click ▶ **Run**.
2. **Review permissions** → choose bournfamily6 → **Advanced → Go to Family Hub Calendar Sync (unsafe) → Allow**. That warning appears because it's your own unpublished script.
3. The log should say `Synced N events from N calendars`. Refresh the hub.

To turn it off, run **stop** (it stops the hub's changes from reaching Google too). To see what the account can read, run **listCalendars**.

## Two-way: adding and editing events from the hub
Parents (after the PIN) can add, change and delete events on **one** calendar: by default the account's own calendar (bournfamily6's main one). The hub drops each change in an outbox, and the script applies it within about a minute. Until then the event shows with ⏳.

Already running the one-way sync? Do this once:
1. **Rules:** paste the new `firestore.rules` into Firebase → Firestore → Rules → **Publish** (it adds the outbox).
2. **Script:** signed in as bournfamily6, open the **Family Hub Calendar Sync** project and replace `Code.gs` and `appsscript.json` with the new ones from `calendar-sync/`. Put your `HOUSEHOLD_ID` back in. Click 💾 **Save**.
3. Run **setup** again. Google asks for permission again, now to **see and edit** calendars. Allow it. (It also turns on Google's Calendar API for the script; that's the `Calendar` entry under **Services** on the left.)
4. Refresh the hub. **+ Event** shows on the Calendar tab for parents, and tapping an event on the family calendar opens it.

To write to a different calendar, set `FAMILY_CAL_ID` at the top of `Code.gs` to its ID (run **listCalendars** to see IDs). bournfamily6 must own it, or have it shared as **Make changes to events**.

What you can set, same as Google Calendar: title, all-day or times, start and end, repeat (presets or custom, with an end date or count), location, description, notifications, color, guests (with or without emailing them), busy/free and visibility. Repeating events ask **This event / This and following / All events** when you save or delete. Repeats that Google's custom options can't build (set up some other way) show as "Keep current repeat" and are left alone.

Only events on the family calendar can be edited. Other calendars stay read-only in the hub.

## Troubleshooting
| Problem | Fix |
|---|---|
| `Firebase refused this Google account` | Redo step 2, then run **setup** again. |
| `Household not found` | `HOUSEHOLD_ID` is wrong. Copy it again from the Parent tab. |
| A calendar is missing | bournfamily6 hasn't accepted the share. Open the share email while signed in as bournfamily6, then wait 15 minutes or run **sync**. |
| Hub says "Last synced … over 45 minutes ago" | Open script.google.com → the project → **Executions** to see the error. |
| Hub still says "isn't connected yet" | Step 1 wasn't published, or the script hasn't run successfully yet. |
| No **+ Event** button | The script hasn't been updated and re-run (Two-way, steps 2–3), or `FAMILY_CAL_ID` isn't a calendar this account can see. The script's log says which. |
| A red "Couldn't add…" banner on the Calendar tab | Google refused the change; the banner gives the reason. Usually the calendar isn't writable by bournfamily6. Fix it, then tap **Retry**. |
| ⏳ events never clear | The 1-minute timer isn't running. Run **setup** again, then check **Executions**. |
