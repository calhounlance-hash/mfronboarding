/**
 * Entrata go-live section for the transition tracker.
 *
 * Shows, per property, the items Entrata needs before a property can go live
 * (from Entrata's "HomeRiver Implementation Items for go-live" guide and the
 * Simplementation portal), who owns each one, what it blocks, and which ones
 * the read-only Entrata API already confirms.
 *
 * Storage (hidden tabs, created on first use):
 *   _EntrataGoLive   Tab | Item key | Done | Notes | Updated by | Updated at
 *   _EntrataSnapshot Tab | Entrata property ID | Snapshot JSON | Generated at
 *     Rows are written by tools/entrata/golive_snapshot.py output (read-only API).
 *
 * Hook used by the tracker: getEntrataGoLive(sheetId) and setEntrataGoLiveItem(...).
 */

var EGL_STATE_TAB = '_EntrataGoLive';
var EGL_SNAPSHOT_TAB = '_EntrataSnapshot';

// auto: snapshot check that confirms the item. blocks: items that cannot finish until this one is done.
// onlyIf: show the item only when the snapshot flag is true.
var EGL_ITEMS = [
  {key: 'portal', group: 'Simplementation portal', label: 'All steps in the Simplementation portal complete', who: 'Onboarding lead',
   help: 'Use the answer pack for this property; Kelli asks for this before the pre-migration call.'},
  {key: 'reference', group: 'Simplementation portal', label: 'Reference property for copied settings confirmed with Entrata', who: 'LC',
   help: 'Past sites used Summit Springs Townhomes.'},
  {key: 'profile', group: 'Simplementation portal', label: 'Property profile set: office hours, email, year built, descriptions', who: 'Onboarding lead',
   auto: ['officeHours', 'propertyEmail', 'yearBuilt', 'descriptions'], help: 'Setup > Properties > Property Info'},
  {key: 'leaseTerms', group: 'Simplementation portal', label: 'Company lease term structure associated', who: 'Onboarding lead',
   auto: ['leaseTermStructure'], help: 'A new property starts with Entrata stock 3-18 month terms.'},
  {key: 'agents', group: 'Simplementation portal', label: 'Leasing agent users created (before migration)', who: 'Onboarding lead',
   help: 'Without them, leasing is down at least a day after migration.'},
  {key: 'website', group: 'Simplementation portal', label: 'ProspectPortal website set up', who: 'Marketing',
   auto: ['website'], help: 'Setup > Websites'},
  {key: 'units', group: 'Migration', label: 'Units and floor plans loaded', who: 'Entrata',
   auto: ['unitsLoaded', 'floorPlans']},
  {key: 'leases', group: 'Migration', label: 'Leases in Entrata', who: 'Entrata', auto: ['leasesInEntrata'], blocks: ['rentReporting'],
   help: 'Homebody rent reporting cannot go live until leases are in.'},
  {key: 'merchant', group: 'Banking & ACH', label: 'Bank accounts created and merchant change request submitted', who: 'Tiz',
   help: 'Setup > Company > Financial > Merchant Accounts'},
  {key: 'achBP', group: 'Banking & ACH', label: 'ACH added: BillPay ("BP - property")', who: 'Tiz', help: 'Apps > Billing accounts > Edit'},
  {key: 'achBPU', group: 'Banking & ACH', label: 'ACH added: Utilities BillPay ("BP - Utilities - property")', who: 'Tiz', help: 'Apps > Billing accounts > Edit'},
  {key: 'achDI', group: 'Banking & ACH', label: 'ACH added: Deposit Alternative ("DI - property")', who: 'Tiz', blocks: ['screeningPackages'],
   help: 'BLOCKER: screening packages include Deposit Alternative.'},
  {key: 'achMP', group: 'Banking & ACH', label: 'ACH added: Master Policy ("MP - property")', who: 'Tiz', help: 'Apps > Billing accounts > Edit'},
  {key: 'achTold', group: 'Banking & ACH', label: 'Told Entrata the ACH is in', who: 'Tiz', help: 'Their insurance agent finishes setup only after this.'},
  {key: 'mpDates', group: 'Insurance', label: 'Master Policy lease inclusion date and go-live date confirmed', who: 'LC',
   help: 'Past sites used the 1st of the migration month.'},
  {key: 'masterInsure', group: 'Insurance', label: 'MasterInsure addendum in the lease packet', who: 'Onboarding lead',
   help: 'Setup > Company > Communication > Documents > Packets'},
  {key: 'screeningCheck', group: 'Screening', label: 'Checked location against screening-law list', who: 'Onboarding lead',
   autoFlag: 'screeningConsultNeeded'},
  {key: 'screeningConsult', group: 'Screening', label: 'Screening consultation scheduled with Entrata', who: 'LC',
   onlyIf: 'screeningConsultNeeded', blocks: ['screeningPackages'], help: 'Required: this location has its own screening laws.'},
  {key: 'screeningPackages', group: 'Screening', label: 'Screening packages assigned', who: 'Entrata'},
  {key: 'centralization', group: 'Add-ons', label: 'Centralization dashboard filled out (Leasing Center)', who: 'Aamir / Chris',
   help: 'Dashboard > Centralization Setup'},
  {key: 'utilities', group: 'Add-ons', label: 'Utility (RU/UEM) content sent', who: 'J. Arnold',
   help: 'Due the 7th of the month before implementation: addenda, bills, tax bill, account sheet, LOA, logins, W-9s.'},
  {key: 'rentReporting', group: 'Add-ons', label: 'Homebody rent reporting live', who: 'Entrata'}
];

function EGL_sheet_(name, header) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  return sh;
}

function EGL_tabName_(sheetId) {
  var sheets = SpreadsheetApp.getActiveSpreadsheet().getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (String(sheets[i].getSheetId()) === String(sheetId)) return sheets[i].getName();
  }
  throw new Error('Property tab not found');
}

function EGL_norm_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function EGL_snapshot_(tab) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(EGL_SNAPSHOT_TAB);
  if (!sh || sh.getLastRow() < 2) return null;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  var want = EGL_norm_(tab);
  for (var i = 0; i < rows.length; i++) {
    var t = EGL_norm_(rows[i][0]);
    if (t && (t === want || want.indexOf(t) >= 0 || t.indexOf(want) >= 0)) {
      try {
        var snap = JSON.parse(rows[i][2]);
        snap.generatedAt = rows[i][3] ? String(rows[i][3]) : snap.generatedAt;
        return snap;
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function EGL_state_(tab) {
  var sh = EGL_sheet_(EGL_STATE_TAB, ['Tab', 'Item key', 'Done', 'Notes', 'Updated by', 'Updated at']);
  var out = {};
  if (sh.getLastRow() < 2) return out;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  rows.forEach(function (r) {
    if (r[0] === tab) out[r[1]] = {done: r[2] === true, notes: r[3], by: r[4], at: r[5] ? String(r[5]) : ''};
  });
  return out;
}

/** Called by the tracker's Property page. */
function getEntrataGoLive(sheetId) {
  var tab = EGL_tabName_(sheetId);
  var snap = EGL_snapshot_(tab);
  var checks = (snap && snap.checks) || {};
  var state = EGL_state_(tab);
  var items = [];
  EGL_ITEMS.forEach(function (it) {
    if (it.onlyIf && !(snap && snap[it.onlyIf] === true)) return;
    var auto = null;
    if (snap && it.auto) auto = it.auto.every(function (k) { return checks[k] === true; });
    if (snap && it.autoFlag) auto = snap[it.autoFlag] !== null && snap[it.autoFlag] !== undefined;
    var s = state[it.key] || {};
    items.push({key: it.key, group: it.group, label: it.label, who: it.who, help: it.help || '',
      blocks: it.blocks || [], auto: auto, done: s.done === true || auto === true, manual: s.done === true,
      notes: s.notes || '', updatedBy: s.by || '', updatedAt: s.at || ''});
  });
  var doneKeys = {};
  items.forEach(function (i) { if (i.done) doneKeys[i.key] = true; });
  items.forEach(function (i) {
    i.blockedBy = items.filter(function (o) { return !o.done && o.blocks.indexOf(i.key) >= 0; })
      .map(function (o) { return o.label; });
  });
  var flags = [];
  if (snap && snap.screeningConsultNeeded) flags.push('This location has its own screening laws: schedule a screening consultation with Entrata.');
  if (snap && snap.inEntrata === false) flags.push('Not in Entrata yet.');
  return {
    tab: tab,
    snapshot: snap ? {generatedAt: snap.generatedAt, propertyId: snap.propertyId, name: snap.name, unitCount: snap.unitCount,
      floorPlanCount: snap.floorPlanCount, currentLeaseCount: snap.currentLeaseCount} : null,
    flags: flags,
    done: items.filter(function (i) { return i.done; }).length,
    total: items.length,
    items: items
  };
}

/** Ticks or unticks an item and saves a note. Returns the refreshed section. */
function setEntrataGoLiveItem(sheetId, key, done, notes) {
  var known = EGL_ITEMS.some(function (it) { return it.key === key; });
  if (!known) throw new Error('Unknown go-live item');
  var tab = EGL_tabName_(sheetId);
  var sh = EGL_sheet_(EGL_STATE_TAB, ['Tab', 'Item key', 'Done', 'Notes', 'Updated by', 'Updated at']);
  var lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  try {
    var last = sh.getLastRow();
    var rows = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
    var row = -1;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === tab && rows[i][1] === key) { row = i + 2; break; }
    }
    var who = Session.getActiveUser().getEmail() || 'unknown';
    var vals = [[tab, key, done === true, notes == null ? '' : String(notes), who, new Date()]];
    if (row < 0) sh.appendRow(vals[0]); else sh.getRange(row, 1, 1, 6).setValues(vals);
  } finally {
    lock.releaseLock();
  }
  return getEntrataGoLive(sheetId);
}
