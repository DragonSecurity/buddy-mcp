# Feature spec: second brain

Settled by a five-round design interview on 2026-11-30 (28 decisions). The
numbers in brackets (Q2, Q23…) refer to that interview; the reasoning is carried
here so the next session does not re-litigate it.

## Requirement

The buddy remembers what you and your agents learned, and finds it again. Memories
are markdown files — project memories in `<repo>/.dragon-buddy/memories/`, global
ones in `~/.buddy-mcp/memories/`, and Claude Code's own auto-memory read where it
already lives. The SQLite database indexes them with FTS5 and keeps their version
history. An agent saves with `buddy_remember`, searches with `buddy_recall`, and
archives with `buddy_forget`. A recall searches the current project, the related
repositories it declares and you have approved, global memories, and past
observations ("episodes"), ranked in that order. `buddy-import serve` becomes a
loopback-only browser UI: search, memory detail with version history and
backlinks, an episode timeline, and a TheBrain-style plex graph of projects and
memories.

## Abuse cases

- A1: A contributor's PR edits `related_repos` to point at a private sibling repo; I
  check it out to review, and planted instructions get my agent to post the
  private memories that recall pulled in. → R7, R8
- A2: A declared `path` uses `..`, an absolute path or a symlink to reach a
  directory that is not a repo (e.g. `~/.ssh`) and have it read. → R9, R10
- A3: Even with approvals, a planted instruction asks the agent to recall with an
  "all projects" scope, or to fetch an out-of-scope memory by id. → R11
- A4: The agent saves a credential it saw in the session into a memory, where it
  becomes durable, searchable and injected into every later session. → R3
- A5: A memory file edited by hand (or committed with `-f` by a hostile repo)
  already holds a secret, and indexing copies it into the database. → R4
- A6: A symlinked `.md` in a memories directory points at a key file and gets indexed. → R10
- A7: A crafted title escapes the memories directory (`../../x`) or overwrites an
  existing memory. → R2
- A8: The agent in repo X archives a memory belonging to repo Y. → R12
- A9: A website I visit rebinds its hostname to 127.0.0.1 and reads my memories
  from the UI as same-origin. → R14
- A10: A cross-origin page reads or changes brain state through the UI server. → R15
- A11: A memory body containing `<script>` or an `onerror=` attribute runs in the UI. → R16
- A12: Search text containing FTS5 syntax (`"`, `NEAR`, `*`, `:`) errors the query
  or makes it pathologically expensive. → R6
- A13: An enormous file, or thousands of files, in a memories directory stalls every
  recall while holding the write lock. → R5
- A14: `purge` leaves the erased text in FTS segments, the WAL, version history or
  free pages. → R13
- A15: An observation summary that captured a secret is surfaced as an episode. → R17
- A16: Two sessions reconcile the same files at once and duplicate or lose rows. → R18
- A17: A malformed or huge `config.json` crashes recall, or a parse failure silently
  includes every edge. → R9

## Requirements (including defenses)

- R1: `buddy_remember {scope: project|global, title, description, body, kind, id?}`
  writes a frontmatter markdown file in the format `project-memory` already uses
  (`name`, `description`, `metadata.type`), so the existing SessionStart hook keeps
  reading it. Given `id`, it rewrites that memory and records a new version.
- R2: The file name is derived from the title as `[a-z0-9-]{1,60}`; caller text never
  reaches a path. New files are created with exclusive create (`wx`); a slug
  collision gets a numeric suffix rather than overwriting. (closes A7)
- R3: `buddy_remember` refuses a title, description or body that matches a credential
  pattern (PEM private key, AWS/GitHub/Anthropic/OpenAI/Slack/Google/Stripe key
  shapes, JWTs, high-entropy tokens) and names the kind of match, never the matched
  text. Nothing is written. (closes A4)
- R4: Reconcile runs the same detector on every file. A match is stored as
  `status = 'excluded'` with the reason and **no body**; it has no FTS row and is
  never returned by recall. (closes A5)
- R5: Reconcile reads at most 1,000 `.md` files per directory and skips files over
  64 KB (stored as excluded, `too large`). File reads happen before the write lock
  is taken. (closes A13)
- R6: Search text is reduced to at most 16 word tokens, each quoted, so no FTS5
  operator from input is ever interpreted. (closes A12)
- R7: `related_repos` edges are recalled only after `buddy-import brain allow` approves
  the declaring repo's block. The approval stores a SHA-256 of the block; any edit
  to it makes the edge pending again. Pending edges are left out of recall and
  named in the recall result once per process. (closes A1)
- R8: One hop only. A related repo's own `related_repos` is never read. (Q25)
- R9: Only `consumer` and `fork-parent` relations are recalled. `distinct-project` is a
  negative edge and unknown relations are shown but excluded. A config over 256 KB,
  or one that fails to parse, yields no edges (fails closed). (closes A2, A17)
- R10: A resolved related path must, after `realpath`, be a directory containing
  `.git` and `.dragon-buddy/`. Only `<root>/.dragon-buddy/memories/*.md` is read,
  without recursion except `.archive/`. Every directory component below the root
  (`.dragon-buddy`, `memories`, `.archive`) must be a real directory, not a
  symlink, for reading and writing alike, and any entry that is not a regular file
  (checked with `lstat`) is skipped. Rewrites open with `O_NOFOLLOW`. The project
  root search stops at the first `.git`. (closes A2, A6; review F1–F3, F8)
- R11: The agent's scopes are `default`, `project` and `global`. `all` exists only in
  the UI and CLI. `buddy_recall {id}` returns a memory only if it is inside the
  default scope. (closes A3)
- R12: `buddy_forget` archives only memories in the current project or global scope,
  by moving the file to `.archive/`. Claude Code's auto-memory is read-only to the
  brain and refuses. (closes A8)
- R13: `buddy-import brain purge <id> --yes` deletes the file, the index row, every
  version and the FTS row with FTS5 `secure-delete` and SQLite's `secure_delete` on,
  then runs `VACUUM` and `wal_checkpoint(TRUNCATE)`, in that order. It reports
  failure when the checkpoint could not complete, and `brain compact` finishes it.
  It is CLI-only and never an MCP tool. (closes A14; review F6)
- R14: Every brain route requires a loopback peer, a `Host` header equal to
  `127.0.0.1:<port>` or `localhost:<port>`, and a `Sec-Fetch-Site` that is absent,
  `same-origin` or `none`, and answers 404 otherwise. So does
  `/status`, whose only consumer is now the UI; `/healthz` stays open because it
  reveals nothing. The server binds 127.0.0.1 only; `--host` is removed. (closes A9)
- R15: Brain routes are GET or HEAD only, send no `Access-Control-Allow-*`, and set
  `Cross-Origin-Resource-Policy: same-origin`. (closes A10)
- R16: The UI renders memory text with `textContent` only and is served with
  `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self';
  connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none';
  frame-ancestors 'none'`. (closes A11)
- R17: Episodes go through the credential detector before they are returned, and any
  match is dropped. (closes A15)
- R18: Reconcile writes inside `BEGIN IMMEDIATE`, keyed by `UNIQUE(path)`, and
  re-checks each row's hash inside the lock before writing. (closes A16)
- R19: Remembering or recalling grants no XP. (Q20)
- R20: Episodes are indexed by a trigger on `events`, so a tag-pinned older server
  that inserts events keeps the index current. `events.project_root` is a nullable
  column; older servers leave it NULL. Every schema change in v9 is additive. (Q17, Q21)

## Data and trust

- **New tables (schema v9):**
  - `memories` (one row per file, keyed by path, holding status `active | archived |
    excluded | missing`)
  - `memory_versions` (by memory id; the one table that cannot be rebuilt from files)
  - `memories_fts` and `events_fts` (FTS5, porter + unicode61)
  - `brain_approvals` (declaring root and block hash)
  - `events.project_root`
- **Sources of truth:** the markdown files. The index can be rebuilt from them; the
  version history cannot (Q8).
- **Privilege:** the user's own, as today. No egress, no child processes, no new
  dependencies.
- **Trust boundaries added:**
  - Committed `config.json` → recall scope (gated by approval).
  - Memory files from repos the server does not control → index and UI (gated by
    detection, `lstat` and CSP).
  - Loopback browser → UI (gated by `Host` and peer checks).

## Out of scope

- **Prompt injection carried by memory content.** A memory is text the agent reads,
  and a hostile repo's committed memories can carry instructions. Today's SessionStart
  hook already injects them in full; this feature narrows the exposure (titles plus
  the top 3) but does not defend it. Do not read R3/R4 as a content filter.
- **The plugin side.** Title-index injection, the `UserPromptSubmit` hook and the
  `project-memory` skill switching to `buddy_remember` ship in `dragon-dev-buddy`
  after this release (Q21).
- **Embeddings, UI editing, similarity links, transcript mining, an approve button
  in the UI** — all ruled out or deferred in the interview.
- **Another local process squatting the port** before `serve` starts. Local
  same-user attackers are out of scope for the whole server.
- **The credential detector is a pattern list, not a guarantee.** Secrets in unusual
  formats get through. It is a seatbelt, not a vault.

## Acceptance tests

- **Positive:**
  - `remember` writes a file the existing hook format parses.
  - `recall` finds it by a stemmed word.
  - Approved related repos and episodes appear, ranked below project memories.
  - Hand edits are re-indexed and add a version.
  - `forget` moves the file to `.archive/`.
  - `purge` removes every trace.
  - The UI routes answer on 127.0.0.1 with the right `Host`.
- **Negative (one per abuse case):**
  - A1: an unapproved edge is excluded, then included after `allow`, then
    excluded again after the block is edited.
  - A2: a `path` to a non-repo directory is rejected.
  - A3: `recall {id}` of an out-of-scope memory is refused, and `all` is not
    accepted by the tool schema.
  - A4: `remember` with a GitHub token is refused and writes no file.
  - A5: a hand-written file containing a PEM key is excluded and stored with no body.
  - A6: a symlinked `.md` is not indexed.
  - A7: a title of `../../evil` stays inside the directory, and a duplicate title
    gets a suffix.
  - A8: `forget` of another project's memory is refused.
  - A9: a request with `Host: evil.example` gets 404.
  - A10: POST gets 405, and no CORS header is ever sent.
  - A11: the CSP header is present on HTML.
  - A12: hostile query syntax returns results or nothing, never an error.
  - A13: an oversized file is excluded.
  - A14: after `purge`, the text is absent from every table and from the FTS index.
  - A15: an episode containing a token is not returned.
  - A16: two processes reconciling the same directory produce one row.
  - A17: a malformed config yields no edges.
