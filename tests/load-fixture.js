/* Fills the mock spreadsheet from fixture.json (Node or browser). */
(function (root) {
  root.__loadFixture__ = function (fx) {
    var SS = root.__SS__;
    SS.sheets.length = 0;
    fx.tabs.forEach(function (t) {
      var rows = t.rows.map(function (r) {
        return r.map(function (v) {
          if (v && typeof v === 'object' && v.date) { var p = v.date.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
          return v;
        });
      });
      SS.sheets.push(new root.__Sheet__(SS, t.name, rows));
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
