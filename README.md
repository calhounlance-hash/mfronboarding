# Property Transition Tracker (web app)

A PURE HomeRiver branded web app for running property onboarding and offboarding.
It sits on top of the **Property Transition Tracker** Google Sheet: the Sheet stays the
database, so nothing moves and the Sheet keeps working as a backup view. Everyone signs in
with their Google account.

## What it does

- **Dashboard**: every property with Go-Live, progress, overdue and blocked/waiting counts, the
  most urgent open task, and each person's workload.
- **My Tasks**: one person's open tasks across all properties, soonest first, with Overdue and
  Due-in-7-days filters. The app remembers who you are on that computer.
- **Property page**: details (edit them in place; changing Go-Live moves every due date), then the
  checklist by phase. Tick a task, pick who owns it, set a status, add a note: each change saves
  straight to the Sheet. Search and filter by open, overdue, blocked/waiting or person.
- **Entrata go-live** (folded section on each property page): the items Entrata needs before
  go-live. See [docs/entrata-go-live.md](docs/entrata-go-live.md).
- **+ Add property**: makes a new checklist tab by copying the task list from a property of the
  same kind (REO or Standard Entrata) with checkmarks, people, statuses and notes cleared.

## How the Sheet must be laid out

A tab counts as a property when A10:B10 read `Done | Task` (every property tab in the tracker
already does). Details: C2 Address, C3 Owner, C4 Owner contact, C5 HRG lead, C6 Key notes, F2
Go-Live, F3 Transition, F4 Type, F5 Units. Tasks start at row 11: A Done checkbox, B Task, C
Phase, D Who, E Due date (formula = Go-Live + column I), F Status, G Notes, H Usual team, I Days
from Go-Live. A row with only a Task value is a phase banner.

Hidden tabs are ignored. The Sheet's own Dashboard and My Tasks tabs still work, but they only
know about the tabs they were built with; the web app picks up new properties by itself.

## Set it up (about 10 minutes, once)

1. Open the tracker Sheet, then **Extensions > Apps Script**.
2. In the editor, for each file in [`apps-script/`](apps-script) make a file with the same name
   and paste its contents (`+` > Script for `.gs` files, `+` > HTML for `.html` files; leave
   off the extension when naming). Replace the starter `Code.gs` with ours.
3. **Project Settings** (gear) > tick **Show "appsscript.json"**, then paste
   [`apps-script/appsscript.json`](apps-script/appsscript.json) over it.
4. **Deploy > New deployment > Web app**. Execute as: **User accessing the web app**. Who has
   access: **Anyone with Google account**. Deploy, approve the Google prompt, copy the web app URL.
5. Share the Sheet (Editor) with each person who should use the app, and send them the URL.
   The app only shows to people who can edit the Sheet, and the Sheet's version history records
   who changed what.

After a code change: **Deploy > Manage deployments > Edit (pencil) > Version: New version >
Deploy**. The URL stays the same.

Optional: in the editor, open `Code.gs`, fill in `setTeamEmails()` with each person's Google
email and name, and press **Run** once. My Tasks then opens on the right person automatically.

### For developers: clasp

```
npm i -g @google/clasp && clasp login
cd apps-script && clasp clone <scriptId>   # scriptId from Project Settings, then restore our files
clasp push && clasp deploy
```

## Tests

No Google account needed: `tests/` runs the real server code against an in-memory copy of the
Sheet built from the master checklist.

```
python3 tests/build_fixture.py <Master_Transition_Checklist.xlsx> tests/fixture.json   # already committed
node tests/server.test.js     # reads, writes, Go-Live math, add property, guards
node tests/build-preview.js && node tests/ui.test.js   # drives the page in Chromium, screenshots in tests/out/
```

## Brand

Colors, type and logo follow the PURE HomeRiver Property Management Brand Style Guide
(2026-04): core palette only (internal tool), Montserrat as the approved web substitute for
Proxima Nova, full-color horizontal logo on white. Status red and amber are UI states, not the
logo red.
