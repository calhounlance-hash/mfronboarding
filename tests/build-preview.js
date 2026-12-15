// Builds tests/out/preview.html: the real web app page wired to the mock Sheet, for a browser check.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'apps-script');
const read = (n) => fs.readFileSync(path.join(dir, n), 'utf8');
const exists = (n) => fs.existsSync(path.join(dir, n));
let html = read('Index.html')
  .replace(/<\?!= include\('([^']+)'\); \?>/g, (_, n) => read(n + '.html'))
  .replace(/<\?!= includeOptional\('([^']+)'\); \?>/g, (_, n) => exists(n + '.html') ? read(n + '.html') : '');
const server = ['Code.gs', 'EntrataGoLive.gs'].filter(exists).map(read).join('\n;\n');
const shim = `<script>${fs.readFileSync(path.join(__dirname, 'mock-gas.js'), 'utf8')}</script>
<script>${fs.readFileSync(path.join(__dirname, 'load-fixture.js'), 'utf8')}</script>
<script>${server}</script>
<script>
__loadFixture__(${fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8')});
window.__calls__ = [];
function makeRunner(ok, bad) {
  return new Proxy({}, { get: function (_, fn) {
    if (fn === 'withSuccessHandler') return function (h) { return makeRunner(h, bad); };
    if (fn === 'withFailureHandler') return function (h) { return makeRunner(ok, h); };
    return function () {
      var args = JSON.parse(JSON.stringify(Array.prototype.slice.call(arguments)));
      window.__calls__.push(fn);
      setTimeout(function () {
        try { if (typeof window[fn] !== 'function') throw new Error('Script function not found: ' + fn); var r = window[fn].apply(null, args); ok && ok(r === undefined ? undefined : JSON.parse(JSON.stringify(r))); }
        catch (e) { bad && bad(e); }
      }, 30);
    };
  } });
}
window.google = { script: { run: makeRunner(null, null), history: { push: function () {}, setChangeHandler: function () {} } } };
</script>`;
html = html.replace('</head>', shim + '\n</head>');
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', 'preview.html'), html);
console.log('wrote tests/out/preview.html');
