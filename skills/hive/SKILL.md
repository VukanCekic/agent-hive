---
name: hive
description: Opens the hive, a local web page that shows a chat on this computer and the agents it sent out as live creatures. Use when the person says "open the hive", "show my agents", "is the hive running" or "stop the hive".
---

# The hive

The program is `bin/hive.mjs` in the root folder of this plugin, two folders above this file
(`<this skill's folder>/../../bin/hive.mjs`). It needs Node 20 or newer and nothing else.

1. To open the hive, run this and wait for it to end (a few seconds):

   `node "<plugin folder>/bin/hive.mjs" open`

   It starts the page in the background if needed, opens the browser and prints the address.
2. Give the person the address it printed. Do not guess it.
3. To check or stop it, run the same program with `status` or `stop` instead of `open`.

If the command `node` is not found, say that the hive needs Node 20 or newer from nodejs.org, and stop.
Do not install it unasked. If Node is there but only under its full path (nvm and similar), opening the page that way is not enough:
the plugin's hooks call plain `node`, so the hive stays empty. Tell the person to quit this app completely, open it again and
start a new chat; it reads the PATH only when it starts. If the program prints a line about `node` and the PATH, pass it on. If it says the port is used by another program, tell the person and offer to run it with another
port in the environment variable `AGENT_HIVE_PORT`. If this shell is not allowed to start programs or
open ports, give the person the full command to run in their own terminal.

The page listens on this computer only. Never put it on a public address, and never change the
person's hook, plugin or network settings to make it work.
