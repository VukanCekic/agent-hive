# Changelog

## 0.2.3

- Antigravity: chats of older versions show up too. Those versions do not say which event a hook is called for.
- The trailer is no longer part of the repo.

## 0.2.2

- **Antigravity: the plugin could block every tool.** Antigravity before 1.5.30 refuses a tool when the hook in front of it answers
  `{}` ("tool call denied by pre-tool hook"). The hook now answers nothing at all. Please update: uninstall it, then install it again.
- An empty hive says why: when your tool cannot find Node, `open`, `start`, `status` and the page tell you what to do.
- The README says that the Codex app needs its hooks trusted in the terminal version, and how to check Node on a Mac.

## 0.2.1

- Claude Code and Codex: the plugin no longer asks for your prompts. The queen begins to work at her first step.
- The README says where to run the commands and what to do when `claude` is not found.

## 0.2.0

- Creatures climb out of a cracking egg, dig themselves in and out, sleep with Zs, and are taken in by the floor when they fail. Nobody
  walks through anybody.
- A swarm worker that never said it was done counts as failed ("Ended without a report"), no longer as finished.
- A chat of which only the agents reported says so, instead of "Your turn".
- Another tool is shown under the name given with `--tool`.
- `stop` says what to do when the `.agent-hive` folder was deleted while the hive ran.
- More kinds of keys, logins, home folders and web addresses are taken out of texts, and no text can hold up a hook any more.

## 0.1.0

First version: a live hive for Claude Code, OpenAI Codex and Google Antigravity, with helpers, workflows, ultra mode and
swarms, several chats, a page for desktop and phone, and a command for any other tool.
