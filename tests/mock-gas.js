/* Minimal in-memory stand-in for the Apps Script services the tracker uses.
   Works in Node and in a browser, for local tests only. */
(function (root) {
  var TODAY = root.__MOCK_TODAY__ || '2026-12-15';
  function colIdx(letter) { return letter.toUpperCase().charCodeAt(0) - 64; }
  function parseA1(a1) { var m = /^([A-Z])(\d+)$/.exec(a1); return [Number(m[2]), colIdx(m[1])]; }
  var nextId = 1000;

  function Sheet(ss, name, rows) {
    this.ss = ss; this.name = name; this.id = nextId++; this.hidden = false;
    this.cells = (rows || []).map(function (r) { return r.map(function (v) { return cell(v); }); });
  }
  function cell(v) { return (typeof v === 'string' && v.charAt(0) === '=') ? { f: v, v: '' } : { f: '', v: v == null ? '' : v }; }
  Sheet.prototype._get = function (r, c) { var row = this.cells[r - 1]; return row && row[c - 1] ? row[c - 1] : { f: '', v: '' }; };
  Sheet.prototype._set = function (r, c, v) { while (this.cells.length < r) this.cells.push([]); var row = this.cells[r - 1]; while (row.length < c) row.push({ f: '', v: '' }); row[c - 1] = cell(v); };
  Sheet.prototype._eval = function (r, c) {
    var x = this._get(r, c);
    if (!x.f) return x.v;
    var m = /^=IF\(OR\(\$F\$2="",\$I(\d+)=""\),"",\$F\$2\+\$I\d+\)$/.exec(x.f);
    if (m) {
      var g = this._get(2, 6).v, off = this._get(Number(m[1]), 9).v;
      if (!(g instanceof Date) || off === '') return '';
      return new Date(g.getFullYear(), g.getMonth(), g.getDate() + Number(off));
    }
    return '';
  };
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.setName = function (n) { this.name = n; return this; };
  Sheet.prototype.getSheetId = function () { return this.id; };
  Sheet.prototype.isSheetHidden = function () { return this.hidden; };
  Sheet.prototype.hideSheet = function () { this.hidden = true; return this; };
  Sheet.prototype.setFrozenRows = function () { return this; };
  Sheet.prototype.getIndex = function () { return this.ss.sheets.indexOf(this) + 1; };
  Sheet.prototype.getLastRow = function () {
    for (var r = this.cells.length; r > 0; r--) if (this.cells[r - 1].some(function (x) { return x.f || x.v !== ''; })) return r;
    return 0;
  };
  Sheet.prototype.appendRow = function (vals) { var r = this.getLastRow() + 1; var s = this; vals.forEach(function (v, i) { s._set(r, i + 1, v); }); return this; };
  Sheet.prototype.copyTo = function (ss) {
    var copy = new Sheet(ss, 'Copy of ' + this.name, []);
    copy.cells = this.cells.map(function (r) { return r.map(function (x) { return { f: x.f, v: x.v }; }); });
    ss.sheets.push(copy); return copy;
  };
  Sheet.prototype.getRange = function (a, b, c, d) {
    if (typeof a === 'string') { var p = parseA1(a); return new Range(this, p[0], p[1], 1, 1); }
    return new Range(this, a, b, c || 1, d || 1);
  };
  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(this.sh._eval(this.r + i, this.c + j)); out.push(row); } return out; };
  Range.prototype.getFormulas = function () { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(this.sh._get(this.r + i, this.c + j).f); out.push(row); } return out; };
  Range.prototype.getValue = function () { return this.getValues()[0][0]; };
  Range.prototype.setValue = function (v) { this.sh._set(this.r, this.c, v); return this; };
  Range.prototype.setValues = function (vals) {
    if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('setValues size mismatch');
    for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh._set(this.r + i, this.c + j, vals[i][j]);
    return this;
  };
  Range.prototype.setFontWeight = function () { return this; };

  function Spreadsheet() { this.sheets = []; this.active = null; }
  Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
  Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Spreadsheet.prototype.insertSheet = function (n) { var s = new Sheet(this, n, []); this.sheets.push(s); return s; };
  Spreadsheet.prototype.setActiveSheet = function (s) { this.active = s; return s; };
  Spreadsheet.prototype.moveActiveSheet = function (pos) { var i = this.sheets.indexOf(this.active); this.sheets.splice(i, 1); this.sheets.splice(pos - 1, 0, this.active); };
  Spreadsheet.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/MOCK/edit'; };
  Spreadsheet.prototype.getSpreadsheetTimeZone = function () { return 'America/New_York'; };

  var SS = new Spreadsheet();
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  root.__SS__ = SS;
  root.__Sheet__ = Sheet;
  root.SpreadsheetApp = { getActiveSpreadsheet: function () { return SS; }, openById: function () { return SS; }, flush: function () {} };
  root.Utilities = {
    formatDate: function (d, tz, fmt) {
      if (fmt === 'yyyy-MM-dd' && +d === +root.__NOW__) return TODAY;
      var s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      if (fmt === 'yyyy-MM-dd') return s;
      return s + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
  };
  root.Session = { getActiveUser: function () { return { getEmail: function () { return 'tester@example.com'; } }; }, getScriptTimeZone: function () { return 'America/New_York'; } };
  root.LockService = { getDocumentLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } };
  var props = {}, cache = {};
  root.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return k in props ? props[k] : null; }, setProperty: function (k, v) { props[k] = String(v); } }; } };
  root.CacheService = { getScriptCache: function () { return { get: function (k) { return k in cache ? cache[k] : null; }, put: function (k, v) { cache[k] = v; } }; } };
  // Freeze "today" so overdue math is stable: Code.gs calls new Date() for today.
  var RealDate = root.Date;
  root.__NOW__ = null;
  function MockDate() {
    if (!(this instanceof MockDate)) return RealDate();
    var args = Array.prototype.slice.call(arguments);
    if (!args.length) { var p = TODAY.split('-'); var d = new RealDate(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12); root.__NOW__ = d; return d; }
    return new (Function.prototype.bind.apply(RealDate, [null].concat(args)))();
  }
  MockDate.prototype = RealDate.prototype; MockDate.UTC = RealDate.UTC; MockDate.now = RealDate.now; MockDate.parse = RealDate.parse;
  root.Date = MockDate;
})(typeof window !== 'undefined' ? window : globalThis);
