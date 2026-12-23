# Data contract, version 3 (neutral)

The page knows nothing about any project. It shows agents, what kind of work they do, and which tool runs them.

GET /api/state -> JSON. The same object is pushed as Server-Sent Events on GET /api/live
(event "state", whole object, only when something changed; event "ping" every 15 s).

{
  "v": 3,
  "generatedAt": 1766416000000,        // ms, server clock
  "stale": false,                       // true when a source that worked before cannot be read now
  "pcLoad": 0.41,                       // 0..1, real total CPU load of this computer, or null
  "chats": [{                           // one entry per conversation, last active first, max 12, none older than 24 h
    "id": "stable unique id",
    "name": "Checkout page",            // the chat's own title in its tool; else the project folder's name; else "Claude chat"
    "host": "claude" | "codex" | "antigravity" | "other",
    "tool": "Codex" | null,             // the tool's name for people; for "other" what --tool said, null when nobody said
    "status": "working" | "quiet" | "idle" | "done",   // the MAIN agent: idle = its turn ended, it waits for the person; done = closed or silent for a long time
    "startedAt": ms|null, "lastActivityAt": ms|null, "steps": 74 | null, "tokens": 105511 | null,
    "now": "Reading Parser.ts" | null   // what the main agent itself does; null = it was never heard of, only its agents were
  }],
  "agents": [{                          // everything the main agents sent out, of all chats; the page filters by chat
    "id": "stable unique id", "chat": "id of the chat", "parent": "id of the agent that sent it" | null,
    "title": "Readable title", "kind": "helper" | "task",     // helper = a sub-agent of any sort (single, workflow, swarm); task = a to-do item not started
    "role": "scout" | "builder" | "tester" | "reviewer" | "planner" | "worker",
    "status": "waiting" | "working" | "quiet" | "done" | "failed",      // quiet = running, nothing logged for 120 s
    "startedAt": ms|null, "endedAt": ms|null, "lastActivityAt": ms|null,
    "steps": 74 | null, "tokens": 105511 | null,               // null = this tool does not report it
    "now": "Reading Parser.ts" | null,                         // plain words, max 60 chars, never raw commands or file contents
    "found": "first 280 chars of the agent's own summary" | null,
    "doc": "REPORT.md" | null
  }],
  "events": [{ "at": ms, "chat": "chat id", "id": "agent id", "type": "hatched" | "finished" | "failed", "text": "..." }]  // newest first, max 60
}

Roles: scout = searches and reads, builder = writes and edits, tester = runs and measures, reviewer = checks others' work,
planner = plans and designs, worker = anything else or not known yet. A role comes from the agent's own type, name or
real tool use. It is decided once and then stays, so a creature does not jump between buildings.

Every number and state on screen comes from this object. Nothing is invented; unknown is null and shown as unknown.
"waiting" agents are open to-do items a tool really reported (kind "task") or jobs listed in a plan file.

The page shows ONE chat at a time and lets the person cycle through them. The queen is that chat's main agent. Every
creature is a sub-agent she sent out, however it was started (one helper, a workflow, a swarm). A chat without
sub-agents is just the queen at work.
