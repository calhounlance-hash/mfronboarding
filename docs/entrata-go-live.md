# Entrata go-live section

Adds an "Entrata go-live" section to each property page of the tracker web app.

## What it shows
- The items Entrata needs before go-live, from Entrata's *HomeRiver Implementation Items for go-live* guide
  and the Simplementation portal: portal steps, ACH on the BP / BP-Utilities / DI / MP billing accounts,
  Master Policy dates, the MasterInsure addendum, leases in Entrata, centralization dashboard,
  screening-law check, utility content, rent reporting.
- Who usually owns each item and what it is waiting on (for example, screening packages wait on the
  Deposit Alternative ACH).
- Items the read-only Entrata API already confirms are ticked automatically ("Entrata confirms").
- A red flag when the property's city is on Entrata's screening-law list (Bethune Lofts, Detroit).

## Files
- `apps-script/EntrataGoLive.gs`: `getEntrataGoLive(sheetId)` and `setEntrataGoLiveItem(sheetId, key, done, notes)`.
- `apps-script/EntrataGoLiveView.html`: `window.renderEntrataGoLive(el, data, ctx)`; the tracker includes it
  and calls it on the Property page. `ctx` = `{property: {sheetId}, api(fn, ...args) -> Promise, toast(msg)}`.
- `tools/entrata/golive_snapshot.py` + `api.py`: read-only snapshot of the Entrata checks.

## Storage (hidden tabs in the tracker Sheet)
- `_EntrataGoLive`: Tab | Item key | Done | Notes | Updated by | Updated at (created on first save).
- `_EntrataSnapshot`: Tab | Entrata property ID | Snapshot JSON | Generated at.

## Refreshing the Entrata checks
Apps Script cannot call the Entrata API (the key lives in our proxy), so the checks come from a snapshot:

    python3 tools/entrata/golive_snapshot.py snap.json

That writes `snap_rows.json`; paste its rows into `_EntrataSnapshot!A2:D`. Map new properties to their
tracker tab in `GOLIVE_PROPERTIES`. The script only calls `get*` methods and stores counts and yes/no checks,
never resident data.
