# agent-hive

Your coding agent and its helpers as live creatures in a 3D hive, on a page that runs only on your own
computer. The queen is the agent you are talking to. Every agent she sends out is a creature: a single
helper, a whole workflow or a swarm. You see who works, on what, and what came out of it. With several
chats open, you switch between them.

![A chat with five agents at work, seen on a desktop screen](docs/desktop.webp)

*The built-in demo, `?mock=1`. Everything you see in your own hive is real.*

It works with Claude Code, OpenAI Codex and Google Antigravity, and with anything else that can run one command.
Nothing leaves your computer. No account, no packages to install, no model calls.

## Install

You need [Node](https://nodejs.org) 20 or newer. Run the commands for your tool once, in a terminal, in any folder.

**Claude Code**

```
claude plugin install agent-hive --marketplace VukanCekic/agent-hive
```

`command not found: claude`? The desktop app does not bring the command along. [Install it](https://code.claude.com/docs/en/setup),
follow the note about `PATH` if it prints one, and try again. The app then has the plugin too.

**Codex**

```
codex plugin marketplace add VukanCekic/agent-hive
codex plugin add agent-hive@agent-hive
```

Then start `codex` in a terminal, type `/hooks` inside it and trust the agent-hive hooks. Codex asks this for every plugin with
hooks and skips them until you do. If you use the Codex app, do this step in the terminal too, then quit the app and open it again. They note which agent works; none of them asks for your prompts.

**Antigravity**

```
agy plugin install https://github.com/VukanCekic/agent-hive
```

Then, in any of them, start a new chat and say **"open the hive"**. That needs nothing else.

To run it yourself, get a copy first (`git clone https://github.com/VukanCekic/agent-hive`, then `cd agent-hive`). All
`node bin/hive.mjs` commands on this page run in that folder:

```
node bin/hive.mjs open       # also: start, stop, status
```

The page is on http://localhost:18950. All tools on one computer share one hive.
To install from a folder instead of GitHub, put its path where `VukanCekic/agent-hive` or the address stands.

### Update or remove

Stop the hive first ("stop the hive", or `node bin/hive.mjs stop`), else the old page keeps running.

| | Update | Remove |
|---|---|---|
| Claude Code | `claude plugin marketplace update agent-hive`, then `claude plugin update agent-hive@agent-hive` | `claude plugin uninstall agent-hive@agent-hive` |
| Codex | `codex plugin marketplace upgrade agent-hive`, then `codex plugin add agent-hive@agent-hive` | `codex plugin remove agent-hive@agent-hive` |
| Antigravity | uninstall, then install again | `agy plugin uninstall agent-hive` |

What is left after that is the `.agent-hive` folder in your home folder. Delete it.

## What you see

| | What it is | Where it comes from |
|---|---|---|
| Queen | The main agent of one chat. She works from your message until her turn ends and her helpers are done, then she waits for you. | every tool |
| Creature | An agent she sent out, under its own name | Claude Code: helpers and workflows ("ultracode"). Codex: sub-agents. Antigravity: sub-agents and `/swarm` workers. |
| Waiting job | An open item on a to-do list. When it is taken up or done, it leaves the list. | tools that keep a list |

How to read what a creature does:

| It | Means |
|---|---|
| hatches from an egg | an agent starts. Eggs that stay closed are jobs still waiting. |
| works at a building | the building is its kind of work, such as testing or reviewing |
| calls, a green light runs to the queen, then it lies down and sleeps (Zs) | it finished and its result is in |
| falls over and the floor closes over it | it failed. It stays in the list and in the count. |
| digs itself in after a few minutes of sleep | nothing new, it only makes room. It stays in the list. |

Rules worth knowing:

- **The queen wakes up a moment late.** In Claude Code and Codex she starts to work when your agent takes its first step,
  such as reading a file, not when you press Enter. If it only answers and takes no step, she stays on "Your turn". That is
  the price for the hive not getting your messages.
- **The name of a chat** is the title your tool gives it, else the name of the project folder.
- **Quiet** means running, but nothing was reported for 2 minutes.
- **An agent that never reports an end** (crash, closed window) is not left at work for ever, and is never
  shown as a success. When its chat closes, it counts as failed. The same after 30 minutes of
  silence, or 2 hours while a long tool call is still open. If it speaks again, it is back at work.
- **A chat** that was closed is done. One that waited for you for 4 hours counts as closed too. The 12 most
  recent chats of the last 24 hours are kept.
- **Names are not guessed.** When a tool does not say which agent does which job, the agent carries its type
  as a name until that is certain.
- **A kind of work** (scout, builder, tester, reviewer, planner, worker) comes from the agent's type or
  name, else from what it really does. It is decided once.
- **PC load** at the top is how busy the whole computer is, not only your agents.
- **Tokens** are shown only when a tool reports a true total. The hooks of these three tools do not.

## Privacy

Each tool starts a small script (`bin/emit.mjs`) when something happens. The script reduces the message to
one short line and adds it to a journal in `.agent-hive` in your home folder.

**Written down:** the time, which tool, ids as short hashes, the kind of step in plain words such as "Reading Parser.ts",
the agent's own one-line description of a shell command (up to 60 characters), the title of the chat, the last name of the
project folder, the short title, type and kind of work of an agent or to-do item, who sent out whom, the names of documents
written, why something failed, and the first 280 characters of a helper's own closing message.

**Never written down:** your messages, prompts, commands, file contents, tool output, full paths. In Claude Code
and Codex the plugin does not ask for your prompts at all: the queen begins to work at her first step, not when you press
Enter. Antigravity hands your last message to the script with its own events; the script drops the text.
Free text is cleaned first: code, commands in backticks, paths, mail addresses and anything that looks like a key or
password are taken out, and web addresses are cut down to the name of the site.

**Read, never changed:** titles are not part of what the tools tell the script. It looks them up in small files beside the
chat and, for Claude Code, in the last 128 KB of the conversation file itself, from which only the title is taken. For an
Antigravity swarm it also reads which workers there are and their own "done" posts on the team board. Which files and
which fields is listed at the top of `server/names.mjs`. Some tools make up a chat title from your first message. Set
`AGENT_HIVE_TITLES=off` to use the folder name instead.

The cleaning is careful, not perfect: a closing message is free text, and a secret in ordinary words, a PIN, a card number
or the address of a computer in your network could slip through. Set `AGENT_HIVE_SUMMARIES=off` to keep closing messages and the descriptions of commands out altogether.

Journals are deleted after 3 to 4 days, while the plugin or the hive is in use. You can delete the `.agent-hive` folder
whenever you like; stop the hive before, because `stop` finds it through a note in that folder. The script and the page never contact any other computer. The page listens on
127.0.0.1 only, can only read, and refuses other websites. Other accounts on the same computer can open it, so on a shared
machine turn titles and summaries off. The hooks never block or change what an agent does.

## On your phone

<img src="docs/phone.webp" width="280" alt="One agent up close on a phone">

The page is not reachable from other devices, on purpose. To see it on your phone, use a private network that
only your own devices are in. With [Tailscale](https://tailscale.com) on both devices:

```
tailscale serve --bg 18950
```

Then open the `https://….ts.net` address it prints. This stays on, also after a restart, until you end it with
`tailscale serve --https=443 off`. Do not use `tailscale funnel`, a public tunnel, or port
forwarding: there is no password, and anybody with the address could watch. For another private name, set
`AGENT_HIVE_ALLOW_HOSTS` and give it https: over plain http the page opens but shows no data, on purpose.

## Connect another tool

One command per event. Any script, editor or agent that can run a command can use it:

```
node bin/hive.mjs event chat  --id c1 --title "Checkout page" --tool "My tool"   # the main agent works on a message
node bin/hive.mjs event start --id a1 --chat c1 --title "Docs" --role scout      # it sends out an agent
node bin/hive.mjs event step  --id a1 --now "Reading Parser.ts" --kind read
node bin/hive.mjs event done  --id a1 --summary "Nine pages checked" --doc REPORT.md
node bin/hive.mjs event idle  --id c1                                            # its turn ended
node bin/hive.mjs event done  --id c1                                            # the chat was closed
```

Also: `event failed --id a1 --why stopped|error|limit`, and `--parent <id>` for an agent sent out by another agent.
The id is any text that stays the same for one agent. `node bin/hive.mjs help` lists everything. The hive does not
have to be running.

## Settings

Environment variables. The first four also matter to the hooks, so set them where your coding tool starts too.

| Name | Default | Meaning |
|---|---|---|
| `AGENT_HIVE_HOME` | `.agent-hive` in your home folder | where the journal is kept |
| `AGENT_HIVE_SUMMARIES` | on | `off` leaves out closing messages and descriptions of commands |
| `AGENT_HIVE_TITLES` | on | `off` names chats by their folder only |
| `AGENT_HIVE_KEEP_DAYS` | 3 | days a journal is kept (1 to 30) |
| `AGENT_HIVE_PORT` | 18950 | port of the page. A hive that already runs keeps its port until you stop it. |
| `AGENT_HIVE_PLAN` | none | a file with jobs that have not begun: `[{ "label": "docs", "title": "Write the docs", "role": "builder" }]`. A job leaves the list when an agent with that title starts. |
| `AGENT_HIVE_CLAUDE_LOGS` | none | the folder of Claude Code workflow logs of one chat (the one that holds `wf_*`), read only. Adds token counts and shows a run that began before you installed this. Not read at all when unset. |
| `AGENT_HIVE_SHOW_HOURS` | 12 | how long ended agents stay on the page (up to 24) |
| `AGENT_HIVE_LOST_MINUTES`, `AGENT_HIVE_LOST_OPEN_MINUTES` | 30, 120 | silence after which an agent counts as gone, without and with an open tool call |
| `AGENT_HIVE_CHAT_HOURS` | 4 | waiting time after which a chat counts as closed |
| `AGENT_HIVE_ALLOW_HOSTS` | none | extra private host names for the page, over https |

## Limits

- **Without Node nothing happens.** The hooks end quietly and your tool works as before, but the hive stays empty.
  Hive empty while an agent works? Your tool probably cannot find Node, for example because you installed it while the tool was
  open. Quit the tool completely (on a Mac: Cmd+Q), open it again and start a new chat. If that does not help, `node -v` has
  to work in a new terminal window first. On a Mac, `zsh -lc 'node -v'` has to work as well: Codex looks for Node that way, and
  nvm is often set up for terminal windows only. The installer from [nodejs.org](https://nodejs.org) covers both.
- Only sessions on this computer report. Cloud sessions do not.
- Names come from files that belong to the tools. When a tool changes them, creatures carry their type or the
  project folder instead, and everything else goes on.
- Claude Code: a chat that was open before the installation may not appear. Start a new one. A workflow agent that uses
  no tool may be missing its result. The built-in web page reader is not shown. To-do items appear only in sessions that
  have the to-do tools.
- Codex: web searches are invisible to hooks, and a closing message can be missing.
- Antigravity: closing messages of ordinary sub-agents are not reported. The workers of a swarm run no hooks, so the hive reads
  them beside their queen whenever she does something: you see their name, number of steps and result, but not each step as it happens.
  Agents need App 2.38 or CLI 1.5.22; older versions show them as chats. Its hooks cannot run in the background, so each adds a
  fraction of a second.

## What was tested

Installed from a folder and from GitHub, and used in real sessions on Windows, with small jobs, in December 2026:

| | Claude Code 2.1.354 | Codex CLI 0.177.3 | Antigravity CLI 1.6.2 |
|---|---|---|---|
| Two helpers sent out by hand | yes | yes | yes |
| Many agents at once | a workflow ("ultracode") | effort level "ultra" | `/swarm` |
| Seen in the hive: chat, agents by name, steps, results | yes | yes | yes, swarm workers without single steps |

The tests also run on Linux and macOS, with invented messages of the same shape. Not tested yet: real sessions on Linux and macOS, the Antigravity desktop app, and a full working day. Reports are welcome.

Run the tests with `node --test`.

## License

MIT, see [LICENSE](LICENSE). Parts by others are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

<!--
Why the repository is laid out like this (one folder, three tools)

  .claude-plugin/plugin.json          Claude Code: manifest. Names no hooks, because hooks/hooks.json is loaded by itself.
  .claude-plugin/marketplace.json     Claude Code: this repository is its own marketplace, the plugin is its root.
  hooks/hooks.json                    Claude Code: hooks.
  .codex-plugin/plugin.json           Codex: manifest. Its "hooks" entry REPLACES the default hooks/hooks.json.
  hooks/codex.json                    Codex: hooks.
  .agents/plugins/marketplace.json    Codex: marketplace, read before the one in .claude-plugin.
  .antigravity-plugin/plugin.json     Antigravity: manifest, the place its docs give for repositories shared by several tools.
  hooks.json                          Antigravity: hooks. Always this name at the root, in its own shape with named groups.
  skills/hive/SKILL.md                All three.

There is no plugin.json at the root on purpose: Codex and Antigravity would both read it, each in its own way.
"agy plugin validate" warns that hooks/hooks.json is never loaded. That is right and wanted.

The hook commands look odd because each must stay silent and end with 0 in every shell its tool may pick, also
when Node is missing:
  Claude Code   sh, Git Bash or PowerShell     node ... ; exit 0
  Codex         sh, PowerShell or cmd          node ... ; exit 0 # & exit 0
                (0.177.3 takes PowerShell. cmd would look for a "node" in the project folder first, so do not make it use cmd.)
  Antigravity   sh or cmd                      node ... || exit 0
-->
