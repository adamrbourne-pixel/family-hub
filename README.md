# Family Hub

This is a family calendar, chore chart, rewards, dinner planner and grocery app. It runs on GitHub Pages, with Firebase handling sign-in and storing the data.
Live site: https://adamrbourne-pixel.github.io/family-hub/

## Files in this repo
| File | What it is |
|---|---|
| `index.html`, `app.css`, `app.js` | The app |
| `event-editor.js` | The add/edit event form (changes go to Google Calendar through the sync script) |
| `color-chart.js` | The behavior color chart: colors, dragon art and the Dragon Day celebration |
| `firebase-config.js` | Firebase project settings. These are public by design; the security rules are what protect the data. |
| `manifest.webmanifest`, `sw.js`, `icons/` | Let the app install on phones and tablets and open offline |
| `firestore.rules` | Security rules, pasted into the Firebase console |
| `calendar-sync/`, `CALENDAR-SETUP.md` | Google Calendar sync script (runs in Google Apps Script, not here) and how to set it up |

**Don't** upload `bourne-household-starter.json`. It contains your kids' names, and this repo is public.

---

## One-time setup

### 1. Firebase: turn on Google sign-in
1. Open https://console.firebase.google.com and choose the **family-hub-bsc** project.
2. Go to **Build → Authentication → Get started**.
3. On the **Sign-in method** tab, choose **Google**, switch it to **Enable**, pick your support email and click **Save**.

### 2. Firebase: create the database
1. Go to **Build → Firestore Database → Create database**.
2. Pick a location near you, such as `us-east1` or `nam5`. You can't change it later.
3. Choose **Start in production mode** and click **Create**.

### 3. Firebase: publish the security rules
1. In Firestore, open the **Rules** tab.
2. Delete everything there, paste in the whole of `firestore.rules`, and click **Publish**.

### 4. Firebase: authorize your web address
1. Go to **Authentication → Settings → Authorized domains → Add domain**.
2. Add `adamrbourne-pixel.github.io`.

Without this step, sign-in fails with an "unauthorized domain" error.

### 5. GitHub: create the repo and upload
1. Go to https://github.com/new. Name the repo **family-hub**, set it to **Public** (the free Pages plan requires that) and click **Create repository**.
2. On the new repo page, click **uploading an existing file**.
3. Unzip `family-hub.zip` on your computer and drag in **everything inside the folder**, including the `icons` folder. Don't drag the folder itself. `index.html` has to sit at the top level of the repo.
4. Click **Commit changes**.
5. Go to **Settings → Pages**. Under *Build and deployment*, set Source to **Deploy from a branch**, Branch to **main**, folder to **/ (root)**, then click **Save**.
6. Wait 1–2 minutes and open https://adamrbourne-pixel.github.io/family-hub/

### 6. Set up your household
1. Open the site, click **Sign in with Google**, then go to **Start a new household**. Enter your household name, your first name and a 4-digit parent PIN.
2. Open the **Parent** tab and enter your PIN.
3. Scroll to **Settings & history → Import a starter setup (JSON)**. Paste the entire contents of `bourne-household-starter.json` and click **Import**. That loads your 5 kids, their balances, chore charts, flex chores, rewards, Adam and Coffee as cooks, the grocery list, the dinner plan and recent history.
4. To add Coffee, go to **Family & sharing → Invite a parent**. Send her the 8-letter code. She signs in with her own Google account and chooses **Join with a code**.
5. To add a teen, click **📱 Invite to own phone** next to Dominic or Elia, and they join the same way. A teen sees only their own chores and rewards. They can mark chores done, request rewards, read the dinner plan and add groceries. They can't approve anything, change balances, or see the honey-do list or the Parent tab.

Each invite code works once and expires in 7 days.

---

## Installing on devices
- **iPhone (Safari):** open the site, tap **Share → Add to Home Screen**.
- **Android (Chrome):** open the site, tap **⋮ → Install app**, or use the **Install app** link at the bottom of the page.
- **Fire tablet (Silk browser):** open the site, tap **⋮ → Add to Home Screen**. Sign in with a parent account. Then go to **Parent → Settings** and tick **Keep this screen on** so it works as a wall display. The screensaver and night clock handle the rest.

The parent PIN is required on every device and stays unlocked for 10 minutes. Screensaver and keep-awake are set separately on each device. The screensaver is on by default for parents and off for teens.

## Updating the app later
Upload the changed file(s) to the repo through **Add file → Upload files** and commit. Devices pick up the new version the next time they open the app while online. If you change `firestore.rules`, paste the new version into Firebase as in step 3.

## Notes
- **Data lives in Firestore**, so every device stays in sync live. The Spark (free) plan easily covers one family.
- **Gold coins:** a kid gets 1 gold automatically when a parent approves all of that kid's chores for the day. 1 gold = $1. Flex chores don't count toward gold.
- **Color chart:** a kid's color for the day is saved on their own record, and every day starts on green. Moving a kid needs the parent PIN and goes one color at a time. Dragon Day pays once per kid per day. Pick who's on it and set the payouts in the Parent tab.
- **Approvals use the chore's current value**, so a teen can't inflate how many coins a chore is worth.
- **Old approved chore records** are cleaned up automatically after 3 days.

## Roadmap
- Done: one-way Google Calendar sync from bournfamily6@gmail.com. See `CALENDAR-SETUP.md`.
- Later: a daily fitness challenge that earns coins.
