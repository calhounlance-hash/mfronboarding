/**
 * Property Transition Tracker - web app on top of the Google Sheet.
 *
 * The Sheet stays the database. Every property is one tab laid out like this:
 *   rows 2-6   property details (labels in B and E, values in C and F; Go-Live in F2)
 *   row 10     header: Done | Task | Phase | Who | Due date | Status | Notes | Usual team | Days from Go-Live
 *   row 11+    phase banner rows (Task column only) and task rows (Done checkbox in A)
 * Due dates are sheet formulas (=Go-Live + Days from Go-Live), so changing Go-Live
 * moves every due date.
 */

var CONFIG = {
  // Leave blank when this script is attached to the tracker Sheet (Extensions > Apps Script).
  SPREADSHEET_ID: '',
  APP_TITLE: 'Property Transitions',
  TEAM: ['LC', 'Aamir', 'Cristali', 'Chris', 'Tiz', 'Entrata', 'Owner'],
  STATUSES: ['In Progress', 'Waiting on Owner', 'Blocked', 'N/A'],
  WAITING_STATUSES: ['Blocked', 'Waiting on Owner'],
  HEADER_ROW: 10,
  FIRST_TASK_ROW: 11,
  NUM_COLS: 9,
  // Where each property detail lives on a property tab.
  DETAILS: {
    address: { label: 'Address', cell: 'C2' },
    owner: { label: 'Owner', cell: 'C3' },
    ownerContact: { label: 'Owner contact', cell: 'C4' },
    lead: { label: 'HRG lead', cell: 'C5' },
    notes: { label: 'Key notes', cell: 'C6' },
    goLive: { label: 'Go-Live (Day 0)', cell: 'F2' },
    transition: { label: 'Transition', cell: 'F3' },
    type: { label: 'Type', cell: 'F4' },
    units: { label: 'Units', cell: 'F5' }
  }
};

var COL = { DONE: 1, TASK: 2, PHASE: 3, WHO: 4, DUE: 5, STATUS: 6, NOTES: 7, TEAM: 8, OFFSET: 9 };

/* ---------------------------------------------------------------- web app */

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Like include(), but returns nothing when an optional add-on file is missing. */
function includeOptional(name) {
  try { return include(name); } catch (e) { return ''; }
}

/* ------------------------------------------------------------- reading */

function ss_() {
  return CONFIG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

function tz_() {
  return ss_().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
}

function isoDate_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return '';
}

function today_() {
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
}

function isPropertySheet_(sheet) {
  if (sheet.getLastRow() < CONFIG.HEADER_ROW) return false;
  var h = sheet.getRange(CONFIG.HEADER_ROW, 1, 1, 2).getValues()[0];
  return h[0] === 'Done' && h[1] === 'Task';
}

function propertySheets_() {
  return ss_().getSheets().filter(function (s) { return !s.isSheetHidden() && isPropertySheet_(s); });
}

function sheetById_(sheetId) {
  var id = Number(sheetId);
  var sheet = ss_().getSheets().filter(function (s) { return s.getSheetId() === id; })[0];
  if (!sheet || !isPropertySheet_(sheet)) throw new Error('That property tab was not found. It may have been renamed or deleted; reload the page.');
  return sheet;
}

/** Reads one property tab into plain objects the page can use. */
/**
 * Reads every visible property tab with one getValues call per tab (each
 * call to the Sheet costs time, so tabs are not checked separately first).
 */
function readAllProperties_() {
  var out = [];
  ss_().getSheets().forEach(function (sheet) {
    if (sheet.isSheetHidden()) return;
    var last = sheet.getLastRow();
    if (last < CONFIG.HEADER_ROW) return;
    var values = sheet.getRange(1, 1, last, CONFIG.NUM_COLS).getValues();
    var h = values[CONFIG.HEADER_ROW - 1];
    if (h[0] !== 'Done' || h[1] !== 'Task') return;
    out.push(readProperty_(sheet, values));
  });
  return out;
}

/** Cache for the Dashboard, dropped whenever the app saves a change. */
function cacheKey_(name) {
  var rev = PropertiesService.getScriptProperties().getProperty('DATA_REV') || '0';
  return name + ':' + rev + ':' + today_();
}

function bumpRev_() {
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DATA_REV', String(Number(props.getProperty('DATA_REV') || '0') + 1));
}

function readProperty_(sheet, values) {
  if (!values) {
    var last = Math.max(sheet.getLastRow(), CONFIG.HEADER_ROW);
    values = sheet.getRange(1, 1, last, CONFIG.NUM_COLS).getValues();
  }
  var details = {};
  Object.keys(CONFIG.DETAILS).forEach(function (key) {
    var a1 = CONFIG.DETAILS[key].cell;
    var row = Number(a1.slice(1)) - 1;
    var col = a1.charCodeAt(0) - 65;
    var v = values[row] ? values[row][col] : '';
    details[key] = key === 'goLive' ? isoDate_(v) : (v === null ? '' : String(v));
  });

  var phases = [];
  var tasks = [];
  var current = null;
  for (var r = CONFIG.FIRST_TASK_ROW - 1; r < values.length; r++) {
    var row = values[r];
    if (typeof row[0] === 'boolean') {
      var t = {
        row: r + 1,
        done: row[0],
        task: String(row[COL.TASK - 1]),
        phase: String(row[COL.PHASE - 1] || (current ? current.name : '')),
        who: String(row[COL.WHO - 1] || ''),
        due: isoDate_(row[COL.DUE - 1]),
        status: String(row[COL.STATUS - 1] || ''),
        notes: String(row[COL.NOTES - 1] || ''),
        team: String(row[COL.TEAM - 1] || ''),
        offset: row[COL.OFFSET - 1] === '' ? null : Number(row[COL.OFFSET - 1])
      };
      if (!t.task) continue;
      tasks.push(t);
    } else if (row[COL.TASK - 1] && !row[COL.PHASE - 1]) {
      current = { name: String(row[COL.TASK - 1]), row: r + 1 };
      phases.push(current);
    }
  }
  return {
    sheetId: sheet.getSheetId(),
    name: String(values[0][0] || sheet.getName()),
    tab: sheet.getName(),
    details: details,
    phases: phases.map(function (p) { return p.name; }),
    tasks: tasks
  };
}

/** Counts used on the dashboard; same rules as the Sheet's own formulas. */
function summarize_(p, today) {
  var s = { total: 0, done: 0, open: 0, overdue: 0, waiting: 0, dueSoon: 0, next: null, byWho: {} };
  var soon = addDays_(today, 14);
  p.tasks.forEach(function (t) {
    if (t.status === 'N/A') return;
    s.total++;
    if (t.done) { s.done++; return; }
    s.open++;
    var who = t.who || '';
    s.byWho[who] = s.byWho[who] || { open: 0, overdue: 0 };
    s.byWho[who].open++;
    if (t.due && t.due < today) { s.overdue++; s.byWho[who].overdue++; }
    else if (t.due && t.due <= soon) s.dueSoon++;
    if (CONFIG.WAITING_STATUSES.indexOf(t.status) >= 0) s.waiting++;
    if (t.due && (!s.next || t.due < s.next.due)) s.next = { task: t.task, due: t.due, row: t.row };
  });
  s.pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  return s;
}

function addDays_(iso, n) {
  var p = iso.split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n));
  return d.toISOString().slice(0, 10);
}

function whoAmI_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail() || ''; } catch (e) { /* not available */ }
  var map = {};
  try { map = JSON.parse(PropertiesService.getScriptProperties().getProperty('TEAM_EMAILS') || '{}'); } catch (e) { map = {}; }
  return { email: email, name: map[email.toLowerCase()] || '' };
}

/* ---------------------------------------------------- called by the page */

/** Everything the Dashboard needs, plus settings for the page. */
function getDashboard() {
  var cache = CacheService.getScriptCache();
  var key = cacheKey_('dash');
  var hit = cache.get(key);
  if (hit) {
    var cached = JSON.parse(hit);
    cached.me = whoAmI_();
    return cached;
  }
  var today = today_();
  var team = {};
  var properties = readAllProperties_().map(function (p) {
    var s = summarize_(p, today);
    Object.keys(s.byWho).forEach(function (who) {
      team[who] = team[who] || { open: 0, overdue: 0 };
      team[who].open += s.byWho[who].open;
      team[who].overdue += s.byWho[who].overdue;
    });
    delete s.byWho;
    return { sheetId: p.sheetId, name: p.name, tab: p.tab, details: p.details, summary: s };
  });
  var result = {
    today: today,
    me: null,
    team: CONFIG.TEAM,
    statuses: CONFIG.STATUSES,
    spreadsheetUrl: ss_().getUrl(),
    properties: properties,
    workload: CONFIG.TEAM.concat(['']).map(function (who) {
      var w = team[who] || { open: 0, overdue: 0 };
      return { who: who, open: w.open, overdue: w.overdue };
    })
  };
  try { cache.put(key, JSON.stringify(result), 120); } catch (e) { /* too large to cache: fine */ }
  result.me = whoAmI_();
  return result;
}

function getProperty(sheetId) {
  var p = readProperty_(sheetById_(sheetId));
  p.summary = summarize_(p, today_());
  delete p.summary.byWho;
  return p;
}

/**
 * Optional add-on sections for a property page (for example the Entrata
 * go-live section). Each add-on defines a server function; missing ones are skipped.
 */
function getPropertyExtras(sheetId) {
  var extras = {};
  if (typeof getEntrataGoLive === 'function') {
    try { extras.entrataGoLive = getEntrataGoLive(sheetId); }
    catch (e) { extras.entrataGoLive = { error: String(e && e.message || e) }; }
  }
  return extras;
}

/** Open tasks for one person ('' = not assigned) across every property. */
function getMyTasks(who) {
  var out = [];
  readAllProperties_().forEach(function (p) {
    p.tasks.forEach(function (t) {
      if (t.done || t.status === 'N/A' || t.who !== (who || '')) return;
      t.sheetId = p.sheetId;
      t.property = p.name;
      out.push(t);
    });
  });
  out.sort(function (a, b) {
    if (a.due === b.due) return a.property < b.property ? -1 : 1;
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due < b.due ? -1 : 1;
  });
  return { today: today_(), who: who || '', tasks: out };
}

/**
 * Saves a change to one task. expectedTask guards against the row having moved
 * (someone inserted rows in the Sheet) since the page loaded.
 */
function updateTask(sheetId, row, expectedTask, changes) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var sheet = sheetById_(sheetId);
    row = Number(row);
    if (row < CONFIG.FIRST_TASK_ROW) throw new Error('Bad row.');
    var current = sheet.getRange(row, 1, 1, CONFIG.NUM_COLS).getValues()[0];
    if (String(current[COL.TASK - 1]) !== expectedTask || typeof current[0] !== 'boolean') {
      throw new Error('This checklist changed in the Sheet since you opened it. Reload the page and try again.');
    }
    if ('done' in changes) sheet.getRange(row, COL.DONE).setValue(changes.done === true);
    if ('who' in changes) {
      if (changes.who && CONFIG.TEAM.indexOf(changes.who) < 0) throw new Error('Unknown person: ' + changes.who);
      sheet.getRange(row, COL.WHO).setValue(changes.who || '');
    }
    if ('status' in changes) {
      if (changes.status && CONFIG.STATUSES.indexOf(changes.status) < 0) throw new Error('Unknown status: ' + changes.status);
      sheet.getRange(row, COL.STATUS).setValue(changes.status || '');
    }
    if ('notes' in changes) sheet.getRange(row, COL.NOTES).setValue(String(changes.notes || '').slice(0, 5000));
    SpreadsheetApp.flush();
    bumpRev_();
    var p = readProperty_(sheet);
    return p.tasks.filter(function (t) { return t.row === row; })[0];
  } finally {
    lock.releaseLock();
  }
}

/** Saves property details. goLive is yyyy-mm-dd; due dates follow automatically. */
function updateDetails(sheetId, changes) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var sheet = sheetById_(sheetId);
    writeDetails_(sheet, changes);
    if (changes.name) {
      sheet.getRange('A1').setValue(String(changes.name));
    }
    SpreadsheetApp.flush();
    bumpRev_();
    return getProperty(sheetId);
  } finally {
    lock.releaseLock();
  }
}

function writeDetails_(sheet, changes) {
  Object.keys(CONFIG.DETAILS).forEach(function (key) {
    if (!(key in changes)) return;
    var cell = sheet.getRange(CONFIG.DETAILS[key].cell);
    var v = changes[key];
    if (key === 'goLive') {
      if (!v) { cell.setValue(''); return; }
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
      if (!m) throw new Error('Go-Live must be a date.');
      cell.setValue(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    } else if (key === 'units') {
      cell.setValue(v === '' || v === null ? '' : Number(v) || String(v));
    } else {
      cell.setValue(String(v || '').slice(0, 2000));
    }
  });
}

/**
 * Adds a property by copying the task list from an existing property tab
 * (pick one of the same type: REO or Standard), then clearing the copy's
 * checkboxes, people, statuses and notes.
 */
function addProperty(form) {
  var name = String(form.name || '').trim();
  if (!name) throw new Error('Give the property a name.');
  if (/[\[\]\*\?:\/\\]/.test(name) || name.length > 90) throw new Error('Names cannot use [ ] * ? : / \\ and must be under 90 characters.');
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var ss = ss_();
    if (ss.getSheetByName(name)) throw new Error('A tab called "' + name + '" already exists.');
    var source = sheetById_(form.sourceSheetId);
    var sheet = source.copyTo(ss).setName(name);
    var props = propertySheets_();
    var lastProp = props[props.length - 1];
    ss.setActiveSheet(sheet);
    ss.moveActiveSheet(lastProp.getIndex() + (lastProp.getSheetId() === sheet.getSheetId() ? 0 : 1));

    var last = sheet.getLastRow();
    var n = last - CONFIG.FIRST_TASK_ROW + 1;
    if (n > 0) {
      var range = sheet.getRange(CONFIG.FIRST_TASK_ROW, 1, n, CONFIG.NUM_COLS);
      var vals = range.getValues();
      var formulas = range.getFormulas();
      var colA = [], colD = [], colFG = [];
      for (var i = 0; i < n; i++) {
        var isTask = typeof vals[i][0] === 'boolean';
        colA.push([isTask ? false : (formulas[i][0] || vals[i][0])]);
        colD.push([isTask ? '' : (formulas[i][3] || vals[i][3])]);
        colFG.push(isTask ? ['', ''] : [formulas[i][5] || vals[i][5], formulas[i][6] || vals[i][6]]);
      }
      sheet.getRange(CONFIG.FIRST_TASK_ROW, 1, n, 1).setValues(colA);
      sheet.getRange(CONFIG.FIRST_TASK_ROW, 4, n, 1).setValues(colD);
      sheet.getRange(CONFIG.FIRST_TASK_ROW, 6, n, 2).setValues(colFG);
    }
    sheet.getRange('A1').setValue(name);
    var details = {};
    Object.keys(CONFIG.DETAILS).forEach(function (k) { details[k] = form[k] || ''; });
    writeDetails_(sheet, details);
    SpreadsheetApp.flush();
    bumpRev_();
    return sheet.getSheetId();
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------ admin */

/**
 * Run once from the Apps Script editor to link Google logins to names, so
 * My Tasks opens on the right person. Edit the list, then press Run.
 */
function setTeamEmails() {
  var map = {
    // 'someone@company.com': 'Aamir',
  };
  PropertiesService.getScriptProperties().setProperty('TEAM_EMAILS', JSON.stringify(map));
}
