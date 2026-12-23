import test from 'node:test';
import assert from 'node:assert/strict';
import { cpuMs } from './support.mjs';
import { isOff, pickDoc, cleanText, describeCommand, describeTool, docName, fileName, prettyName, readable, roleFromTools, roleFromWords } from '../server/words.mjs';

const is = (list, f) => { for (const [input, want] of list) assert.deepEqual(f(input), want, JSON.stringify(input)); };

test('commands become plain words', () => is([
  ['cd /x/y && grep -rn "build test" src | head', 'Searching the files'],
  ['cat "/x/a b/PLAN.md" | head -5', 'Reading PLAN.md'],
  ['cd C:/x; cmake --build b --target t', 'Building'],
  ['python - <<\'E\'\nimport os\npytest\nE\n', 'Running a script'],
  ['node tools/check_all.js --deep', 'Running a check'],
  ['npm run test:unit -- --watch', 'Running a check'], ['npm run build', 'Building'], ['npm ci', 'Installing packages'],
  ['python -m pytest -q', 'Running a check'], ['node --test', 'Running a check'], ['cargo test', 'Running a check'],
  ['test -f a.txt && cat a.txt', 'Reading a.txt'],
  ['FOO=bar git push origin main', 'Saving work in version control'], ['git log --oneline', 'Looking at the change history'],
  ['curl -H "Authorization: Bearer abc" https://x.example', 'Fetching from the web'],
  ['sed -i s/a/b/ src/app.ts', 'Editing app.ts'], ['cat > notes.txt <<E\nhello\nE', 'Writing notes.txt'], ['cat .env', 'Reading files'],
  ['frobnicate --key 12', 'Running a command'], ['', 'Running a command'], [null, 'Running a command'],
], c => describeCommand(c).now));

test('tool calls become plain words', () => {
  const now = (n, i) => describeTool(n, i).now;
  assert.equal(now('Read', { file_path: 'C:\\a\\Parser.ts' }), 'Reading Parser.ts');
  assert.equal(now('Read', { file_path: '/a/shot.png' }), 'Looking at shot.png');
  assert.equal(now('Read', { file_path: '/a/.env' }), 'Reading a file');
  assert.equal(now('read_file', { Path: '/a/Parser.ts' }), 'Reading Parser.ts');
  assert.deepEqual(describeTool('Write', { file_path: '/a/MAP.md', content: 'x' }), { k: 'edit', now: 'Writing MAP.md', doc: 'MAP.md' });
  assert.equal(now('apply_patch', { command: '*** Begin Patch\n*** Update File: src/deep/app.rs\n+hello' }), 'Editing app.rs');
  assert.equal(now('Bash', { command: 'x', description: 'Compare two results' }), 'Compare two results');
  assert.equal(now('Bash', { command: 'ls', description: 'rm -rf /c/Users/x && echo $KEY' }), 'Looking through files');
  assert.equal(now('Bash', { command: 'ls', description: 'Log in with password swordfish' }), 'Looking through files');
  assert.ok(now('Bash', { description: 'word '.repeat(50) }).length <= 60);
  assert.equal(now('run_command', { CommandLine: 'npm test' }), 'Running a check');
  assert.equal(now('mcp__x__y', null), 'Using a connected tool');
  assert.equal(now('Unheard', undefined), 'Using a tool');
});

test('free text loses paths, code and secrets', () => {
  is([
    ['See `C:\\my work\\plan\\A.md` and C:\\Users\\sam\\b.txt, /c/Users/sam/c.md. **Done**', 'See A.md and b.txt, c.md. Done'],
    ['D:\\Some folder here\\shots\\x.png ok', 'x.png ok'],
    ['Changed src/server/deep/Parser.ts and ./lib/a.js', 'Changed Parser.ts and a.js'],
    ['Under /workspace/project/src/x.ts:12 it breaks', 'Under x.ts:12 it breaks'],
    ['I work in /home/sam and C:\\Users\\sam', 'I work in the home folder and the home folder'],
    ['**What matters**\n- 21 rows\n- two', 'What matters. 21 rows. two'],
    ['either/or ratio 3/4 and S5.20', 'either/or ratio 3/4 and S5.20'],
    ['Ran `npm test --token abc` in `Parser`', 'Ran [code] in Parser'],
    ['Done.\n$ rm -rf build\nAll good', 'Done. All good'],
    ['before ```js\nconst a = 1\n``` after', 'before after'],
    ['see https://sam:pw1234@site.example/a/b?token=1 now', 'see site.example now'],
    ['db at postgres://sam:pw@db.internal/main', 'db at [address]'],
    ['```only code```', null], ['', null], [5, null],
  ], s => cleanText(s, 280));
  const hot = ['api_key=abc123def', 'password: swordfish', 'password is swordfish', 'ghp_abcdefghijklmnop1234', 'sk-abcdefghijklmnop1234', 'sam@mail.example', 'AKIAABCDEFGHIJKLMNOP', 'Bearer abcdef.ghijkl',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def', 'MY_SERVICE_KEY=zzz999', '-----BEGIN PRIVATE KEY-----\nMIIEvQ', '0123456789abcdef0123456789abcdef01234567'];
  for (const h of hot) { const c = cleanText(`Found ${h}`, 280); assert.match(c, /^Found \[hidden\]/, h); for (const w of ['abc123def', 'swordfish', 'ghijkl', 'zzz999', 'MIIEvQ']) assert.ok(!c.includes(w), `${h} -> ${c}`); }
  assert.ok(cleanText('word '.repeat(200), 280).length <= 280);
  const start = cpuMs(); cleanText('a/'.repeat(3000), 280); cleanText('1a'.repeat(3000), 280); cleanText('\\a'.repeat(3000), 280); readable('1a'.repeat(140)); assert.ok(cpuMs() - start < 1000, 'odd text is cheap');
});

test('holes found in the security review before the repository went public stay closed', () => {
  let x = 7; const r = (n, set) => Array.from({ length: n }, () => set[(x = x * 1103515245 % 2147483648 + 12345) % 9973 % set.length]).join(''), all = 'aZ3kQ9xLm2RtY7bNc5WpD1', word = r(24, all), letters = r(40, 'aZkQxLmRtYbNcWpDhGvJ');       // invented, put together here so that no scanner takes them for real
  for (const k of [`${r(24, all)}.${r(6, all)}.${r(27, all)}`, `SG.${r(22, all)}.${r(43, all)}`, word, letters]) { const c = cleanText(`Used ${k} for it`, 280); assert.equal(c, 'Used [hidden] for it', k); }
  for (const [s, want] of [['curl -u admin:Sommer now', 'curl -u [hidden] now'], ['see ~jsmith/plans/a.md now', 'see a.md now'], ['join discord.gg/abCd12 now', 'join discord.gg now'], ['at app.example.com/share/9f8e now', 'at app.example.com now']]) assert.equal(cleanText(s, 280), want);
  for (const s of ['Changed convertUtf8ToBase64String and AbstractAnnotationConfigDispatcher', 'Read org.example.internal.configuration.loaders', 'Uses three.js and node.js 24', 'About ~20/30 passed']) assert.equal(cleanText(s, 280), s);
});

test('names', () => {
  assert.equal(fileName('C:\\x\\' + 'n'.repeat(90) + '.cpp').length <= 42, true);
  is([['/a/id_rsa', null], ['/a/my-secret.txt', null], ['/a/\u00fcbung.md', '\u00fcbung.md']], fileName);
  is([['a/R.md', 'R.md'], ['a/x.exe', null], [null, null]], docName);
  is([['my-plugin:code-reviewer', 'Code reviewer'], ['docs_review', 'Docs review'], ['general-purpose', 'General purpose'], ['', null], [undefined, null]], prettyName);
});

test('roles come from words first, then from real tool use', () => {
  is([['Explore', 'scout'], ['Plan', 'planner'], ['code-reviewer', 'reviewer'], ['test-runner', 'tester'], ['Fix failing tests', 'builder'], ['Find API endpoints', 'scout'], ['general-purpose', null], ['worker', null], ['claude-code-guide', null], ['', null]], roleFromWords);
  is([[{ read: 3 }, null], [{ read: 9, search: 4 }, 'scout'], [{ read: 9, edit: 1 }, 'builder'], [{ read: 2, test: 6, run: 5 }, 'tester'], [{ read: 9, search: 3, doc: 1 }, 'scout'], [{}, null]], k => roleFromTools(k, false));
  is([[{ read: 1 }, 'scout'], [{ test: 2 }, 'tester'], [{ other: 2 }, 'worker'], [{}, null]], k => roleFromTools(k, true));
});

test('holes found in the review before the first release stay closed', () => {
  const gone = (list, words) => { for (const s of list) { const c = cleanText(s, 280) ?? ''; for (const w of words) assert.ok(!c.toLowerCase().includes(w), `${JSON.stringify(s)} -> ${c}`); } };
  gone(['See **/home/alice/work/clientx/a.ts** for details', '</home/alice/clientx/a.ts>', '{/home/alice/clientx/y}', 'Report: **/home/alice/clients/clientx/merger.md**', '|/home/alice/clientx/m.md|ok|', '<b>/home/alice/clientx/m.md</b>', 'Saved \u201c/home/alice/clientx/m.md\u201d', '\u201e/home/alice/clientx/m.md\u201c',
    '\u5df2\u4fdd\u5b58/home/alice/clientx/m.md', 'from\u2192/home/alice/clientx/m.md', 'Updated /Users/alice/Documents/Clientx Corp Merger/Board Notes/plan.md today', 'C:\\Users\\John Alice', 'in C:\\Users\\John Alice\\clientx\\a.ts now', '/c/Users/John Alice/clientx/a.ts', 'at /Users/John Alice', '~/Documents/Clientx Merger/plan.md', '/Volumes/Clientx Disk/a b/plan.md'], ['alice', 'clientx', 'john', 'merger/', 'board notes']);
  gone(['- **User:** admin\n- **Password:** Sommer2024!', '**Password**: Sommer2024', '**API key:** `Sommer2024a1b2c3`', '*Password:* Sommer2024', '_Password:_ Sommer2024', '| Password | Sommer2024 |', 'Passwort: Sommer2024', '\u5bc6\u7801\uff1aSommer2024', '__Token__ = Sommer2024', 'Rotated the API key `Sommer2024a1`', 'DB_PASS: Sommer2024!', 'pw: Sommer2024!', 'Mot de passe : Sommer2024', 'Contrase\u00f1a: Sommer2024', '\u041f\u0430\u0440\u043e\u043b\u044c: Sommer2024', 'password\uff1aSommer2024', 'credentials: admin / Sommer2024!', 'passphrase: correct horse Sommer2024 staple', 'Passwort Sommer2024 in die Config schreiben'], ['sommer2024', 'horse']);
  gone(['at https://quiet-river-lamp.trycloudflare.com/admin?key=1', 'www.acme.example/invite/abc?code=xyz1', 'localhost:3000/reset?code=99812', 'https://sam:pa/ss@db.example/x', 'jos\u00e9@example.com', 'j\u00fcrgen@m\u00fcller.de', 'https://pc.tail12.ts.net:8443/x'], ['quiet-river', 'xyz1', '99812', 'sam', 'jos', 'rgen', 'ller', 'tail12']);
  for (const s of ['pass: 42, fail: 0', 'All 12 tests pass, npw: 3', 'The token parser is ready', 'Compared version 1.2 with 1.3', 'A 3:4 ratio and *.ts files']) assert.doesNotMatch(cleanText(s, 280), /\[hidden\]/, s);
  gone(['Use ``git push --force origin main``', '````md\n```js\nconst pin = 4821;\n```\ngit push\n````', 'D:\\code\\proj> git push -- --prod', 'sam@pc:~/proj$ git push', 'sam@mac proj % git push'], ['git push', 'pin']);
  assert.equal(cleanText('Fixed **Parser.ts** and `lib/b.ts`, see /home/sam/x/a.ts and b.ts', 280), 'Fixed Parser.ts and b.ts, see a.ts and b.ts');
  for (const c of ['bash -c "sshpass -p Hunter2x scp dump.sql"', 'bash -c "mysql -u root -pHunter2 shop.db"', 'node -e "const p = Hunter2.x"', 'powershell -Command "Login Hunter2.ps"', 'bash <<< "scp Hunter2.sql"', 'pwsh -enc Hunter2.ab', 'jq .Hunter2.ab', 'sh -lc "Hunter2.sh"'])
    assert.doesNotMatch(describeCommand(c).now, /hunter2/i, c);
  assert.equal(describeCommand('python tools/make_report.py --all').now, 'Running make_report.py'); assert.equal(fileName('/a/__init__.py'), '__init__.py'); assert.equal(fileName('/a/_notes.md'), '_notes.md');
  for (const v of ['off', 'off ', ' OFF', '"off"', 'none', '0', 'false', 'disabled']) { process.env.AGENT_HIVE_TEST = v; assert.ok(isOff('AGENT_HIVE_TEST'), v); } for (const v of ['', 'on', '1']) { process.env.AGENT_HIVE_TEST = v; assert.ok(!isOff('AGENT_HIVE_TEST'), v); }
  const start = cpuMs(); for (const s of ['/Users/' + 'a '.repeat(3000), '/home/a/'.repeat(800), '~/' + 'a b/'.repeat(1500), '*'.repeat(6000), '`'.repeat(6000), '_a'.repeat(3000), 'a@b:'.repeat(1500), 'http://:'.repeat(750), 'http://' + ':'.repeat(5900), 'http://a:/'.repeat(600), 'a-'.repeat(3000), 'a.'.repeat(3000), 'aB3'.repeat(2000), '~a'.repeat(3000), '-u a:'.repeat(1200), 'A-'.repeat(3000), '-_'.repeat(3000), '\u5bc6\u7801'.repeat(3000)]) cleanText(s, 280); pickDoc('a'.repeat(200000)); assert.ok(cpuMs() - start < 1500, `odd text is cheap: ${cpuMs() - start} ms`);
});
