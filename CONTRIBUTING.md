# Contributing

Thank you for looking. The rules that keep this project small and trustworthy:

- **No dependencies and no build step.** Node 20 and a browser are enough.
- **The page must stay true.** A creature stands for a real agent, a number for something counted. No invented activity.
- **Nothing private is written down.** New text from a tool goes through `cleanText()` in `server/words.mjs`, and a test shows
  what is taken out. When in doubt, leave it out.
- **A hook never blocks and never fails loudly.** It always ends with exit code 0. It prints nothing:
  Antigravity before 1.5.30 takes `{}` for a refusal.
- **Own designs only.** No art, names or sounds from games, films or other products.

Run `node --test` before you open a pull request. `CONTRACT.md` describes the data between the server and the page.

To support another tool, add an adapter in `server/adapters.mjs` that turns its messages into the events listed at the top
of that file, its name to `NAMES` in `server/hive.mjs`, and a test with messages of the shape the tool really sends, with invented contents.

To look at the page without any agents, start the hive and open `http://localhost:18950/?mock=1`.
For work on the animations there are close-ups in `public/js/dev.js` (`?view=`) and a frame timer (`?perf`).

## The models

`tools/sculpt` holds the scripts the creatures and buildings are made with: shapes as distance fields, turned into meshes
(`queen.mjs`, `bugs.mjs`, `props.mjs`, `frame.mjs`), unwrapped with Blender (`unwrap.py`), packed (`pack.mjs`), textured by the
same scripts with `SKIN=0/1`, and written as WebP (`finish.py`, needs Python with numpy, scipy and Pillow). `tools/bake` takes the pictures for
the console. You need none of this to use or change the page.
