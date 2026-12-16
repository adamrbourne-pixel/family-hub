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

To turn it off, run **stop**. To see what the account can read, run **listCalendars**.

## Troubleshooting
| Problem | Fix |
|---|---|
| `Firebase refused this Google account` | Redo step 2, then run **setup** again. |
| `Household not found` | `HOUSEHOLD_ID` is wrong. Copy it again from the Parent tab. |
| A calendar is missing | bournfamily6 hasn't accepted the share. Open the share email while signed in as bournfamily6, then wait 15 minutes or run **sync**. |
| Hub says "Last synced … over 45 minutes ago" | Open script.google.com → the project → **Executions** to see the error. |
| Hub still says "isn't connected yet" | Step 1 wasn't published, or the script hasn't run successfully yet. |
