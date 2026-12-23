// Turns raw tool calls and free text into short, plain, harmless words.
// Everything that ends up in the journal passes through here first.
import os from 'node:os';
import path from 'node:path';

/** Is a setting switched off? Spaces and quotes around the word do not matter. */
export const isOff = name => /^\s*["']?(?:0|off|no|none|false|disabled?)["']?\s*$/i.test(process.env[name] || '');

// ---------- hiding secrets and paths ----------

const SECRET = [
  /-----BEGIN[\s\S]*/g,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{12,}/g,
  /\bgh[opusr]_[A-Za-z0-9]{16,}|\bgithub_pat_\w{16,}|\bglpat-[\w-]{12,}|\bnpm_[A-Za-z0-9]{20,}|\bhf_[A-Za-z0-9]{16,}/g,
  /\bxox[a-z]-[\w-]{8,}/g,
  /\bA(?:KIA|SIA)[0-9A-Z]{12,}|\bAIza[\w-]{20,}/g,
  /\beyJ[\w-]{8,}(?:\.[\w-]+)*/g,
  /\b(?:Bearer|Basic)\s+[\w.~+/=-]{6,}/gi,
  /(?<=(?:^|\s)(?:-u|--user)[ =])[^\s:]{1,80}:\S+/g,
  // a label with a clear sign after it hides the rest of the line; after "is" or "was" only the next word goes
  /(?<![\p{L}\p{N}])(?:(?<![\w-])[\w-]*(?:password|passwd|passphrase|passcode|_pass|secret|token|(?:api|access|private|signing|encryption)[-_ ]?key|licen[cs]e[-_ ]?key|serial(?:[-_ ]?(?:number|no))?|credentials?|authorization)|pwd?|passwor[td]|kennwort|mot de passe|contrase\u00f1a|senha|lozinka|\u043f\u0430\u0440\u043e\u043b\u044c|\u30d1\u30b9\u30ef\u30fc\u30c9)["']?\s*(?:[:=\uff1a|]+|=>|->|\u2192)[^\n]{1,80}/giu,
  /(?:\u5bc6[\u7801\u78bc]|\ube44\ubc00\ubc88\ud638)\s*[:=\uff1a|]+[^\n]{1,80}/gu,
  /(?<![\w-])[\w-]*(?:password|passwort|kennwort|passwd|passphrase|passcode|pwd|secret|token|(?:api|access|private|signing|encryption)[-_ ]?key|credentials?)["']?\s+(?:is|was|ist|war)\s+["']?[^\s"',;]+/gi,
  /\b(?:password|passwort|kennwort|passphrase|passcode|secret|token|(?:api|access|private|signing|encryption)[-_ ]?key)\s+(?=[^\s]*\d)[^\s"',;]{6,}/gi,
  /\b[A-Z][A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|PWD|AUTH)\s*=\s*\S+/g,
  /\b(?:password|passphrase|passcode)\s+(?=\S*[\d!@#$%^&*])\S+/gi,
  /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu,
  /\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){3,}\b/g,
  /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{32,}={0,2}/g,
];
// Keys without a known beginning. Long names written like thisOneHere2 must survive, so the mixture decides.
const DOTTED = /(?<![\w.-])[\w-]{2,}\.[\w-]{6,}\.[\w-]{24,}/g, LONG_WORD = /\b[A-Za-z0-9]{20,}\b/g;
const mixed = w => /\d/.test(w) && /[a-z]/.test(w) && /[A-Z]/.test(w);
const scrambled = w => (mixed(w) || (w.length >= 32 && /[a-z]/.test(w))) && (w.match(/\d+|[A-Z]{2,}/g) || []).length > 2;
const SENSITIVE_NAME = /^\.env|\.env$|secret|credential|passw|token|private|\.(?:pem|key|p12|pfx|kdbx|keystore)$|id_(?:rsa|ed25519|ecdsa)/i;

export const lastPart = p => String(p).split(/[\\/]+/).filter(Boolean).pop() || '';

// Only the last piece of a path is kept, and never the name of a home folder.
function shortPath(p) {
  const parts = p.split(/[\\/]+/).filter(Boolean);
  if (/^(?:users|home)$/i.test(parts.at(-2) || '')) return 'the home folder';
  return parts.at(-1) || '';
}
const SEG = '[^\\s/"\'`,;)<>|*{}\\]\\u201c-\\u201f\\u2018-\\u201b\\u00ab\\u00bb\\u2039\\u203a]', LOOSE = '(?:(?!\\.[A-Za-z]\\w{0,7}[\\s,)])[^\\\\/:*?"<>|\\r\\n`,;])';   // one piece of a path; the loose one may hold spaces
const HOME = '(?:file:/+)?(?:(?<![\\w.])[A-Za-z]:|(?<![\\w.])/(?:mnt/|cygdrive/)?[A-Za-z](?=/))?(?<![\\w.])[\\\\/]+(?:[Uu]sers|USERS|[Hh]ome|Documents and Settings)[\\\\/]+';
const HOME_AND_MORE = new RegExp(`${HOME}${LOOSE}{1,60}?[\\\\/]+(?=[^\\s\\\\/])`, 'gi'), HOME_ALONE = new RegExp(`${HOME}[^\\s\\\\/:*?"<>|\`,;)\\]]+(?: \\p{Lu}[\\p{L}'\\u2019-]+){0,3}`, 'gu');
const ROOTED = new RegExp(`(?<![\\w.~/\\\\-])(?:file://)?(?:~|/(?:Volumes|Library|Applications|private|media|mnt|opt|srv|var|data|workspace))/(?:${LOOSE}+/+)*${SEG}*`, 'g');
const UNIX = new RegExp(`(?<![\\w.~/\\\\-])(?:file://)?(?:~|/${SEG}+)/(?:${SEG}+/)*${SEG}*`, 'g');
const ME = (() => { try { const n = lastPart(os.homedir()); return n.length > 1 ? new RegExp(`([\\\\/](?:Users|home)[\\\\/])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'gi') : null; } catch { return null; } })();   // the person's own home folder, by its exact name
function hidePaths(s) {
  if (ME) s = s.replace(ME, '$1me');
  return s
    // a quoted path may hold spaces; a bare one may too, as long as another separator follows
    .replace(/(["'`])(?:file:\/+)?(?:[A-Za-z]:[\\/]|\\\\|~?\/(?!\/))[^"'`\n]*\1/g, m => shortPath(m.slice(1, -1)))
    // a home folder first: its owner's name may hold a space
    .replace(HOME_AND_MORE, ' ~/').replace(HOME_ALONE, 'the home folder').replace(ROOTED, shortPath)
    .replace(/(?:file:\/+)?\b[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n`,;]+[\\/]+)*[^\\/:*?"<>|\s`,;)\]]*/g, shortPath)
    .replace(/(?:file:\/+)?\b[A-Za-z]:\/(?!\/)(?:[^\\/:*?"<>|\r\n`,;]+\/+)*[^\\/:*?"<>|\s`,;)\]]*/g, shortPath)
    .replace(/\\\\[^\\\s]+\\\S*/g, shortPath)
    .replace(UNIX, shortPath)
    .replace(/(?<![\w./\\~@+-])(?:\.{1,2}\/)?(?:[\w.@+-]+\/)+([\w.@+-]*\.[A-Za-z]\w{0,7})\b/g, '$1')
    .replace(/(?<![\w./\\~@+-])(?:[\w.@+-]+\\)+([\w.@+-]+)/g, '$1');
}

export function cut(s, max) {
  if (s.length <= max) return s;
  let t = s.slice(0, max - 1);
  const sp = t.lastIndexOf(' ');
  if (sp > max * 0.6) t = t.slice(0, sp);
  return t.replace(/[\ud800-\udbff]$/, '').replace(/[\s,;:.(-]+$/, '') + '\u2026';
}

/** Free text without code, commands in backticks, addresses, paths and secrets. Null when nothing is left. */
export function cleanText(s, max) {
  if (typeof s !== 'string') return null;
  s = s.slice(0, 6000);
  s = s.replace(/(`{3,}|~{3,})[\s\S]*?(?:\1[`~]*|$)/g, ' ');
  s = s.replace(/^[ \t]*(?:\$[ \t]+|(?:PS[^>\n]*>|[A-Za-z]:\\[^>\n]*>|[\w.-]+@[\w.-]+[: ][^\n$#%]*[$#%])[ \t]*).*$/gm, ' ');   // a pasted terminal line
  s = s.replace(/\*+(?=\S)|(?<=\S)\*+|__/g, '').replace(/(?<![\w])_+(?=\w)|(?<=[\w:.])_+(?!\w)/g, '');   // marks for bold and italic, before anything looks for a secret behind them
  s = s.replace(/<(script|style)\b[\s\S]*?(?:<\/\1>|$)/gi, ' ');
  s = s.replace(/\bhttps?:\/\/[^\s/?#@]*:(?=[^\s@]*[\/?#])[^\s@]*@[^\s)]*/gi, '[address]');         // a login with odd signs in it
  s = s.replace(/(?:\bhttps?:\/\/)?(?<![\w.-])[\w.-]+\.(?:trycloudflare\.com|ngrok(?:-free)?\.(?:app|dev|io)|loca\.lt|ts\.net|devtunnels\.ms|local)(?![\w.-]*\w)(?::\d+)?(?:\/[^\s)]*)?/gi, '[address]');   // the name alone opens these
  s = s.replace(/\b(localhost(?::\d+)?|www\.[\w.-]+|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?=\/[^\s)]*\?))\/[^\s)]*/gi, '$1');
  s = s.replace(/\bhttps?:\/\/(?:[^\s/?#@]*@)?([^\s/?#]+)[^\s)]*/gi, '$1');                      // a web address becomes its site
  s = s.replace(/\b(?!file:)[a-z][a-z0-9+.-]{2,}:\/\/[^\s"'`)]+/gi, '[address]');
  s = s.replace(/(?<![\w./\\@~-])((?:[\w-]{1,63}\.){1,5}(?:com|net|org|io|dev|app|gg|me|co|ai|so|to|link|page|site|cloud|xyz|info|eu|de|uk))\/[^\s)]*/gi, '$1');   // the same without https://
  s = s.replace(/(?<![\w/\\])~[A-Za-z_][\w.-]{0,63}(?=\/)/g, '~');                                          // the home folder of somebody
  s = hidePaths(s);
  s = s.replace(/(`+)([^\n]*?)\1(?!`)/g, (_, q, c) => /[\s;|&$<>{}=]/.test(c.trim()) ? '[code]' : c);       // a name may stay, a command may not
  s = s.replace(DOTTED, m => mixed(m) ? '[hidden]' : m);
  for (const re of SECRET) s = s.replace(re, '[hidden]');
  s = s.replace(LONG_WORD, m => scrambled(m) ? '[hidden]' : m);
  s = s.replace(/([\w)%\]])(\**)[ \t]*\r?\n(?=[ \t]*(?:\r?\n|(?:[-*+]|\d+\.)\s))/g, '$1$2.\n');   // a heading or list line ends its sentence
  s = s.replace(/^\s*(?:#{1,6}|[-*+])\s+/gm, '').replace(/\*\*|__|`/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return s ? cut(s, max) : null;
}

/** The last part of a path when it is harmless to show, else null. */
export function fileName(p) {
  if (typeof p !== 'string') return null;
  const n = lastPart(p.slice(0, 2000));
  if (!n || !/^[\p{L}\p{N}_ .()+@&-]{1,120}$/u.test(n) || SENSITIVE_NAME.test(n)) return null;
  if (cleanText(n, 200)?.replace(/_/g, '') !== n.replace(/_/g, '')) return null;
  if (n.length <= 42) return n;
  const ext = path.extname(n).slice(0, 8);
  return n.slice(0, 40 - ext.length) + '\u2026' + ext;
}
/** The last name of a project folder when it is harmless to show, else null. Never a home folder or the person's own name. */
export function folderName(p) {
  if (typeof p !== 'string') return null;
  const parts = p.slice(0, 2000).split(/[\\/]+/).filter(Boolean), n = parts.at(-1);
  if (!n || n.length > 32 || /^(?:users|home)$/i.test(parts.at(-2) || '') || /^(?:users|home|root|tmp|temp|var|mnt)$/i.test(n) || looksRandom(n)) return null;
  try { if (os.userInfo().username.toLowerCase() === n.toLowerCase()) return null; } catch { /* no such name to hide */ }
  return fileName(n) === n ? n : null;
}
const withFile = (verb, p, other) => { const n = fileName(p); return n ? `${verb} ${n}` : other; };
const IMAGE = /\.(?:png|jpe?g|webp|gif|bmp|svg|tiff?)$/i;
const DOC = /\.(?:md|mdx|html?|pdf|csv|txt|docx?|rst|adoc)$/i;
export const docName = p => typeof p === 'string' && DOC.test(p.trim()) ? fileName(p.trim()) : null;

const looksRandom = w => w.length >= 10 && (w.match(/\d/g) || []).length >= 3 && (w.match(/[a-z]/gi) || []).length >= 3;

/** A short sentence somebody wrote about a step or a job. Refused when it looks like a command. */
export function readable(d, max = 60, strict = true) {
  if (typeof d !== 'string') return null;
  d = d.trim();
  if (d.length < 2 || d.length > 300 || !/\p{L}{2}/u.test(d) || /[`$|<>{}\\\n]|&&|(?:^|\s)--?[A-Za-z]|\w+\(\)|:\/\//.test(d)) return null;
  if (strict && (/passw|secret|token|credential|api.?key|["=]/i.test(d) || d.split(/\s+/).some(looksRandom))) return null;
  const c = cleanText(d, max);
  if (!c || c.includes('[hidden]') || c.includes('[address]')) return null;
  return c[0].toUpperCase() + c.slice(1);
}

// ---------- shell commands ----------

const set = s => new Set(s.split(' '));
const READERS = set('cat head tail sed awk less more type get-content gc jq cut strings xxd bat nl');
const SEARCH = set('grep rg egrep fgrep findstr select-string sls ag ack');
const LISTING = set('ls find fd dir tree get-childitem gci stat wc du df test-path get-item file which where');
const SKIP = set('cd set export echo printf set-location mkdir source . true false pushd popd then do done fi else for if while sort uniq tr tee write-output write-host shopt pwd date esac case local read select-object format-table format-list where-object sort-object foreach-object test [ [[ clear');
const WRAP = set('time env sudo timeout nice start ( { command exec nohup & call');
const SHELLS = /^(?:node|deno|bun|python\d?(?:\.\d+)?|py|bash|sh|zsh|cmd|powershell|pwsh|ruby|perl|php)$/;
const PACKAGES = /^(?:npm|pnpm|yarn|bun|npx|pip\d?|uv|poetry|cargo|go|dotnet|mvn|mvnw|gradle|gradlew|bundle|composer|make|just|task|rake)$/;
const CHECK = /(?:^|[^a-z])(?:tests?|pytest|jest|vitest|spec|check|verify|audit|bench(?:mark)?|lint|probe|typecheck)(?:[^a-z]|$)/i;
const BUILD = /(?:^|[^a-z])(?:build|compile|bundle)(?:[^a-z]|$)/i;

/** What a shell command does: { k: kind, now: words }. The command itself is never returned. */
export function describeCommand(cmd) {
  const other = { k: 'run', now: 'Running a command' };
  if (Array.isArray(cmd)) cmd = cmd.filter(x => typeof x === 'string').join(' ');
  if (typeof cmd !== 'string') return other;
  // drop here-document bodies, then hide quoted text so nothing inside it counts as a command
  let c = cmd.slice(0, 20000).replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\s|$)|$)/g, ' $3 ');
  const quoted = [];
  c = c.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, q => { quoted.push(q.slice(1, -1)); return `\u0001${quoted.length - 1}\u0002`; });
  const full = w => w.replace(/\u0001(\d+)\u0002/g, (_, i) => quoted[i]);
  let first = null;
  for (const seg of c.split(/&&|\|\||[;\n|&]/)) {
    const words = seg.trim().split(/\s+/).filter(Boolean);
    while (words.length && (/^\$?[\w:]+=/.test(words[0]) || WRAP.has(words[0]) || /^\d+[smh]?$/.test(words[0]))) words.shift();
    if (!words.length) continue;
    const verb = lastPart(full(words[0]).replace(/^[({]+/, '')).toLowerCase().replace(/\.(?:exe|cmd)$/, '');
    if (verb === 'test') continue;                        // the shell's own yes/no question
    const rest = words.slice(1), fed = rest.findIndex(w => /^\d*<<<$/.test(w)); if (fed >= 0) rest.splice(fed, 2);
    const inline = SHELLS.test(verb) && rest.some(w => /^-(?:\w*[cep]|[ce]\w*|-eval|-print|-command)$/i.test(w));      // code handed over as text, not a script's name
    const plain = rest.filter(w => !w.startsWith('-') && !/^\d*[<>]/.test(w)).map(full);
    const sub = plain[0] ? lastPart(plain[0]).toLowerCase() : '';
    const tasks = PACKAGES.test(verb) ? plain.slice(0, 3).join(' ') : SHELLS.test(verb) && !inline && plain[0] && plain[0].length < 200 && !/\s/.test(plain[0]) ? lastPart(plain[0]) : '';
    if (/^(?:ctest|pytest|jest|vitest|mocha|tox|eslint|ruff|mypy|phpunit|rspec|playwright)$/.test(verb) || CHECK.test(verb) || CHECK.test(tasks) || rest.includes('--test')) return { k: 'test', now: 'Running a check' };
    if (/^(?:ninja|msbuild|cl|make|cmake|link|tsc|webpack|rollup|gcc|clang|g\+\+|javac|rustc|xcodebuild)$/.test(verb) || BUILD.test(verb) || BUILD.test(tasks)) return { k: 'run', now: 'Building' };
    if (first || SKIP.has(verb)) continue;
    if (SEARCH.has(verb) || (verb === 'git' && sub === 'grep')) first = { k: 'search', now: 'Searching the files' };
    else if (verb === 'cat' && /(?:^|\s)>{1,2}\s*\S/.test(seg)) first = { k: 'edit', now: withFile('Writing', full(seg.match(/>{1,2}\s*(\S+)/)[1]), 'Writing a file') };
    else if (READERS.has(verb)) {
      const f = plain.slice(/^(?:sed|awk|jq)$/.test(verb) ? 1 : 0).filter(p => /\.[A-Za-z0-9]{1,6}$/.test(p) && !/[*?$]/.test(p)).pop();
      first = verb === 'sed' && rest.some(w => /^-\w*i/.test(w)) ? { k: 'edit', now: withFile('Editing', f, 'Editing a file') } : { k: 'read', now: withFile('Reading', f, 'Reading files') };
    } else if (LISTING.has(verb)) first = { k: 'search', now: 'Looking through files' };
    else if (verb === 'git' || verb === 'gh' || verb === 'hg' || verb === 'svn') first = /^(?:commit|push|merge|add|tag|rebase|pr)$/.test(sub) ? { k: 'run', now: 'Saving work in version control' } : { k: 'read', now: 'Looking at the change history' };
    else if (PACKAGES.test(verb) && /^(?:i|install|add|ci|sync|get|restore|update)$/.test(sub)) first = { k: 'run', now: 'Installing packages' };
    else if (SHELLS.test(verb)) first = { k: 'run', now: !inline && /\.\w{1,4}$/.test(sub) && !/\s/.test(plain[0]) ? withFile('Running', plain[0], 'Running a script') : 'Running a script' };
    else if (/^(?:cp|mv|copy|move|copy-item|move-item|rsync)$/.test(verb)) first = { k: 'run', now: 'Moving files into place' };
    else if (/^(?:rm|del|rmdir|remove-item)$/.test(verb)) first = { k: 'run', now: 'Clearing files away' };
    else if (/^(?:sleep|start-sleep|wait)$/.test(verb)) first = { k: 'wait', now: 'Waiting for something to finish' };
    else if (/^(?:curl|wget|invoke-webrequest|iwr|irm|invoke-restmethod)$/.test(verb)) first = { k: 'web', now: 'Fetching from the web' };
    else first = other;
  }
  return first || other;
}

// ---------- tool calls ----------

const patchFile = t => typeof t === 'string' ? /^\*\*\* (?:Update|Add|Delete) File: (.+)$/m.exec(t)?.[1] : null;

/**
 * One tool call in plain words: { k, now, doc? }.
 * k is one of read, search, edit, run, test, web, plan, delegate, wait, other.
 */
export function describeTool(name, input) {
  const i = input && typeof input === 'object' ? input : {}, n = String(name || '');
  const file = i.file_path ?? i.notebook_path ?? i.Path ?? i.path ?? i.AbsolutePath ?? i.TargetFile;
  const say = (k, now, doc) => ({ k, now: cut(now, 60), ...(doc ? { doc } : {}) });
  const read = () => IMAGE.test(file || '') ? say('read', withFile('Looking at', file, 'Looking at a picture')) : say('read', withFile('Reading', file, 'Reading a file'));
  switch (n) {
    case 'Read': case 'read_file': case 'view_file': case 'view_image': return read();
    case 'Write': case 'write_file': case 'write_to_file': return say('edit', withFile('Writing', file, 'Writing a file'), docName(file));
    case 'Edit': case 'MultiEdit': case 'NotebookEdit': case 'edit_file': case 'replace_file_content': case 'multi_replace_file_content': return say('edit', withFile('Editing', file, 'Editing a file'), docName(file));
    case 'apply_patch': { const f = patchFile(i.command ?? i.input ?? i.patch); return say('edit', withFile('Editing', f, 'Editing files'), docName(f)); }
    case 'Grep': case 'Glob': case 'LSP': case 'grep_search': case 'codebase_search': return say('search', 'Searching the files');
    case 'LS': case 'list_dir': case 'find_by_name': return say('search', 'Looking through files');
    case 'Bash': case 'PowerShell': case 'run_command': case 'Monitor': {
      const d = describeCommand(i.command ?? i.CommandLine), said = isOff('AGENT_HIVE_SUMMARIES') ? null : readable(i.description ?? i.toolSummary);
      return say(d.k, said || d.now);
    }
    case 'WebSearch': case 'search_web': return say('web', 'Searching the web');
    case 'WebFetch': case 'read_url_content': return say('web', 'Reading a web page');
    case 'Agent': case 'Task': case 'spawn_agent': case 'invoke_subagent': return say('delegate', 'Sending out an agent');
    case 'Workflow': return say('delegate', 'Starting a workflow');
    case 'swarm': return /add/.test(i.action) ? say('delegate', 'Sending out an agent') : /kill/.test(i.action) ? say('delegate', 'Sending an agent home') : say('delegate', 'Checking on the agents');
    case 'read_board': return say('wait', 'Reading the team board');
    case 'post_message': return say('delegate', 'Writing on the team board');
    case 'swarm_wait': return say('wait', 'Waiting for the team');
    case 'define_subagent': return say('delegate', 'Preparing an agent');
    case 'SendMessage': case 'send_message': case 'send_input': case 'followup_task': return say('delegate', 'Talking to another agent');
    case 'manage_subagents': case 'list_agents': case 'ListAgents': return say('delegate', 'Checking on the agents');
    case 'TaskStop': case 'KillShell': case 'close_agent': case 'interrupt_agent': return say('delegate', 'Stopping a background job');
    case 'TaskOutput': case 'BashOutput': case 'wait': case 'wait_agent': case 'manage_task': case 'write_stdin': case 'schedule': case 'ScheduleWakeup': return say('wait', 'Waiting for something to finish');
    case 'EnterPlanMode': case 'ExitPlanMode': case 'enter_plan_mode': case 'exit_plan_mode': case 'update_steps': case 'update_focus': case 'update_plan': case 'TodoWrite': case 'TaskCreate': case 'TaskUpdate': case 'TaskList': case 'TaskGet': return say('plan', 'Working on the plan');
    case 'AskUserQuestion': case 'ask_question': case 'request_user_input': return say('wait', 'Waiting for an answer');
    case 'Skill': return say('other', 'Reading a how-to');
    case 'ToolSearch': return say('other', 'Looking for the right tool');
    case 'StructuredOutput': case 'finish': return say('other', 'Handing in the result');
    case 'generate_image': return say('other', 'Making a picture');
  }
  if (/browser|chrome|playwright|puppeteer/i.test(n)) return say('other', 'Using a browser');
  return say('other', /^mcp_/.test(n) || n === 'call_mcp_tool' || n === 'read_resource' ? 'Using a connected tool' : 'Using a tool');
}

// ---------- names and roles ----------

/** "code-reviewer" or "docs_review" or "my-plugin:reviewer" as readable words. */
export function prettyName(raw) {
  if (typeof raw !== 'string') return null;
  const s = cleanText(raw.split(':').pop().replace(/([a-z])([A-Z])/g, '$1 $2').split(/[-_/.\s]+/).filter(Boolean).join(' ').toLowerCase(), 48);
  return s && !s.includes('[') ? s[0].toUpperCase() + s.slice(1) : null;
}
export const slug = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export const ROLES = ['scout', 'builder', 'tester', 'reviewer', 'planner', 'worker'];
const ROLE_WORDS = [
  ['reviewer', /\b(?:re-?view\w*|audit\w*|critic\w*|critique\w*|inspect\w*|judg\w*|approv\w*|second opinion)\b/],
  ['tester', /\b(?:test\w*|qa|bench\w*|measur\w*|profil\w*|verif\w*|validat\w*|check\w*|debug\w*|reproduc\w*|smoke)\b/],
  ['planner', /\b(?:plan\w*|design\w*|architect\w*|spec|specs|specif\w*|outline\w*|strateg\w*|roadmap)\b/],
  ['builder', /\b(?:build\w*|implement\w*|writ\w*|fix\w*|refactor\w*|cod(?:er|ing)|develop\w*|migrat\w*|creat\w*|add(?:s|ing|ed)?|edit\w*|updat\w*|port(?:s|ing|ed)?|renam\w*|clean\w*|engineer|patch\w*|draft\w*|generat\w*)\b/],
  ['scout', /\b(?:scout\w*|explor\w*|research\w*|search\w*|find\w*|investigat\w*|map\w*|survey\w*|read(?:s|er|ing)?|look\w*|gather\w*|analy[sz]\w*|trac(?:e|ing)|locat\w*|discover\w*|compar\w*)\b/],
];
/** The role named first in a type or title, or null when it names none. */
export function roleFromWords(text) {
  const s = String(text ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[-_/:.]+/g, ' ');
  let best = null, at = Infinity;
  for (const [role, re] of ROLE_WORDS) { const m = re.exec(s); if (m && m.index < at) { at = m.index; best = role; } }
  return best;
}
/** The role shown by real tool use, or null while it is too early to say. `over` = the agent has ended, decide now. */
// Writing one report at the end does not make a scout a builder: documents are counted apart, as 'doc'.
export function roleFromTools(kinds, over) {
  const n = k => kinds[k] || 0, all = Object.values(kinds).reduce((a, b) => a + b, 0);
  if (n('edit') >= 1 || n('doc') >= 3) return 'builder';
  if (all < 12 && !(over && all > 0)) return null;
  const look = n('read') + n('search') + n('web') + n('doc'), runs = n('test') + n('run'), plans = n('plan');
  if (plans > look && plans > runs) return 'planner';
  if (n('test') && runs >= look) return 'tester';
  if (look > runs) return 'scout';
  return over || all >= 24 ? 'worker' : null;
}

// ---------- what an agent hands in ----------

export function pickFound(r) {
  if (isOff('AGENT_HIVE_SUMMARIES')) return null;
  if (typeof r === 'string') return cleanText(r, 280);
  if (!r || typeof r !== 'object') return null;
  for (const k of ['summary', 'found', 'findings', 'verdict', 'answer', 'result', 'conclusion', 'message', 'why', 'notes']) if (typeof r[k] === 'string' && r[k].trim()) return cleanText(r[k], 280);
  return null;
}
export function pickDoc(r) {
  if (typeof r === 'string') { const m = /(?<![\w.()+-])([\w.()+-]{1,120}\.md)\b/.exec(r); return m ? docName(m[1]) : null; }
  if (!r || typeof r !== 'object') return null;
  const vals = ['file', 'doc', 'report_path', 'reportPath', 'path', 'report'].map(k => r[k]);
  for (const k of ['files', 'files_written', 'artifacts']) if (Array.isArray(r[k])) vals.push(...r[k].filter(v => typeof v === 'string' && /\.md$/i.test(v)));
  for (const v of vals) if (typeof v === 'string' && v.length < 400) { const n = docName(v); if (n) return n; }
  return null;
}
