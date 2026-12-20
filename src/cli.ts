#!/usr/bin/env node
import { basename } from 'node:path';
import { backfillFromTranscripts, TRANSCRIPT_ROOT } from './backfill.js';
import { CLAUDE_JSON, FIORA_DB, importFromFiora, rescueOriginal } from './import.js';
import { approveRelated, BrainError, compact, indexRepos, projectRoot, purge, readRelated } from './brain.js';
import { DEFAULT_PORT, HOST, serve } from './serve.js';
import { statePath } from './state.js';
import { PERSONALITY_IDS } from './types.js';
import type { PersonalityId } from './types.js';

/**
 * The name to print in usage and hints: whichever of the two bins ran this.
 * `buddy` is the short form; `buddy-import` is the original name, kept so that
 * scripts and docs written against it keep working. Anything else — `node
 * dist/cli.js` from a checkout — gets the short form.
 */
const PROG = basename(process.argv[1] ?? '') === 'buddy-import' ? 'buddy-import' : 'buddy';

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

function main(): void {
  const cmd = process.argv[2];

  if (cmd === 'serve') {
    if (process.argv.includes('--host')) {
      process.stderr.write(
        '--host was removed: serve now exposes your memories, so it only ever binds loopback.\n',
      );
      process.exit(1);
    }
    const port = Number(flag('port') ?? DEFAULT_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      process.stderr.write(`Invalid --port "${flag('port')}". Expected 1-65535.\n`);
      process.exit(1);
    }

    serve({ port }).then(
      (server) => {
        process.stdout.write(
          [
            `${PROG} serve — brain UI on http://${HOST}:${port}/`,
            `  reading ${statePath()}`,
            '  loopback only; open it at that exact address (other hostnames are refused)',
            '',
          ].join('\n'),
        );
        const stop = () => server.close(() => process.exit(0));
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
      },
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        process.stderr.write(`Could not listen on ${HOST}:${port} — ${msg}\n`);
        process.exit(1);
      },
    );
    return;
  }

  if (cmd === 'brain') {
    brain(process.argv[3], process.argv.slice(4));
    return;
  }

  if (cmd === 'backfill') {
    const tolerance = Number(flag('tolerance') ?? 120);
    const r = backfillFromTranscripts({
      root: flag('from'),
      toleranceMs: Math.max(1, tolerance) * 1000,
      dryRun: process.argv.includes('--dry-run'),
    });
    process.stdout.write(
      [
        r.dryRun ? 'Backfill (dry run — nothing written)' : 'Backfill complete',
        '',
        `  transcript observations  ${r.transcriptObservations}`,
        `  generic events           ${r.candidateEvents}`,
        `  matched within ${tolerance}s${' '.repeat(Math.max(1, 10 - String(tolerance).length))}${r.matched}`,
        r.dryRun ? '' : `  events relabelled        ${r.updated}`,
        `  still generic            ${r.stillGeneric}  (no surviving transcript)`,
        '',
        'Recovered kinds:',
        ...Object.entries(r.kinds)
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `  ${String(n).padStart(4)}  ${k}`),
        '',
        'XP is left exactly as awarded — only the labels are restored.',
        '',
      ]
        .filter((l) => l !== '')
        .join('\n') + '\n',
    );
    return;
  }

  if (cmd !== 'import' && cmd !== 'rescue') {
    process.stdout.write(
      [
        'buddy-mcp',
        '',
        'Usage:',
        `  ${PROG} import [--from <path>] [--personality <id>] [--force]`,
        `  ${PROG} rescue [--identity <path>] [--events <path|none>]`,
        `${' '.repeat(PROG.length + 10)}[--personality <id>] [--force]`,
        `  ${PROG} backfill [--dry-run] [--tolerance <seconds>] [--from <dir>]`,
        `  ${PROG} serve [--port <n>]`,
        `  ${PROG} brain allow [<repo>] [--yes]`,
        `  ${PROG} brain purge <id> --yes`,
        `  ${PROG} brain compact`,
        `  ${PROG} brain index <repo>...`,
        '',
        'serve    Browse the brain — search, graph, timeline — in a browser.',
        `         Loopback only (${HOST}). Never changes the buddy: browsing does`,
        '         not keep it awake or feed its streak.',
        `  --port         listen port (default: ${DEFAULT_PORT})`,
        '',
        'brain allow  Let recall in <repo> (default: this one) search the repos',
        '             its .dragon-buddy/config.json declares in related_repos.',
        '             Shows each resolved path; --yes approves that exact block,',
        '             and editing it asks again.',
        'brain purge  Erase a memory for good: file, versions, index, free pages.',
        '             Agents can only archive; this is the only real delete.',
        '             For Claude Code memory, delete the file first.',
        'brain compact  Finish an erase that another open session held up.',
        'brain index  Add repos to the UI\'s "Everything" view without opening',
        '             a session in each.',
        '',
        'backfill Recover real task descriptions for imported history by',
        "         matching Claude Code's transcripts to stored events by time.",
        `  --from         transcript root (default: ${TRANSCRIPT_ROOT})`,
        '  --tolerance    match window in seconds (default: 120)',
        '  --dry-run      report what would change, write nothing',
        '',
        'import   Move a @fiorastudio/buddy companion in.',
        `  --from         source database (default: ${FIORA_DB})`,
        '',
        "rescue   Restore the companion Anthropic's /buddy left behind, and",
        '         optionally graft on a later buddy\'s XP history.',
        `  --identity     original record (default: ${CLAUDE_JSON})`,
        `  --events       history to graft on, or "none" (default: ${FIORA_DB})`,
        '',
        'Both:',
        `  --personality  one of: ${PERSONALITY_IDS.join(', ')}`,
        '                 (rescue infers it from the original bio when omitted)',
        '  --force        replace an existing buddy',
        '',
      ].join('\n'),
    );
    process.exit(cmd ? 1 : 0);
  }

  const personality = flag('personality') as PersonalityId | undefined;
  if (personality && !PERSONALITY_IDS.includes(personality)) {
    process.stderr.write(`Unknown personality "${personality}". Choose from: ${PERSONALITY_IDS.join(', ')}\n`);
    process.exit(1);
  }

  const force = process.argv.includes('--force');

  try {
    if (cmd === 'rescue') {
      const eventsFlag = flag('events');
      const r = rescueOriginal({
        identityFrom: flag('identity'),
        eventsFrom: eventsFlag === 'none' ? null : eventsFlag,
        personality,
        force,
      });
      process.stdout.write(
        [
          `Rescued ${r.name}.`,
          '',
          `  born        ${r.bornAt}`,
          `  level       ${r.level}  (${r.totalXp} lifetime xp)`,
          `  events      ${r.events}${r.eventsSource ? ` grafted from ${r.eventsSource}` : ''}`,
          `  streak      ${r.longestStreak} days (reconstructed)`,
          `  personality ${r.personality}${r.personalityInferred ? ' (inferred from the original bio)' : ''}`,
          r.bio ? `\nOriginal description:\n  ${r.bio}` : '',
          `\nIdentity from ${r.identitySource}`,
          `Stored at ${statePath()}`,
          '',
        ]
          .filter(Boolean)
          .join('\n'),
      );
      return;
    }

    const r = importFromFiora({
      source: flag('from'),
      personality,
      force,
    });
    process.stdout.write(
      [
        `Imported ${r.name} — level ${r.level}, ${r.totalXp} lifetime xp, ${r.events} events.`,
        `Born ${r.bornAt.slice(0, 10)}. Longest streak reconstructed: ${r.longestStreak} days.`,
        `Personality: ${r.personality}.`,
        r.bio ? `\nPrevious bio:\n  ${r.bio}` : '',
        `\nStored at ${statePath()}`,
        '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  } catch (err) {
    process.stderr.write(`Import failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

function brain(sub: string | undefined, args: string[]): void {
  const now = new Date();
  try {
    if (sub === 'allow') {
      const yes = args.includes('--yes');
      const target = args.find((a) => a !== '--yes');
      const root = projectRoot(target ?? process.cwd());
      // Show first, approve second: an edge's name is whatever the config says, so
      // the decision has to rest on the resolved path, not on a familiar name.
      const r = yes ? approveRelated(root, now) : readRelated(root);
      if (!r.hash) throw new BrainError(`No related_repos declared in ${root}/.dragon-buddy/config.json.`);
      const lines = [yes ? `Approved related_repos for ${root}:` : `related_repos declared by ${root}:`, ''];
      for (const e of r.edges) {
        const joins = (e.relation === 'consumer' || e.relation === 'fork-parent') && e.root;
        const shown = !yes && joins ? 'would join' : e.status;
        lines.push(`  ${shown.padEnd(10)} ${e.name} (${e.relation || 'no relation'})`);
        lines.push(`             ${e.root ? `→ ${e.root}` : e.problem}`);
      }
      lines.push(
        '',
        yes
          ? 'Approved edges join recall in that repo until the block changes.'
          : 'Approving lets recall in this repo search the memories at every "would join" path above.\n' +
              `If each path is one you expect, run: ${PROG} brain allow ${target ? `${target} ` : ''}--yes`,
        'Negative, excluded and unresolved edges are never searched.',
        '',
      );
      process.stdout.write(lines.join('\n'));
      return;
    }

    if (sub === 'purge') {
      const id = Number(args[0]);
      if (!Number.isInteger(id) || id < 1) throw new BrainError(`Usage: ${PROG} brain purge <id> --yes`);
      if (!args.includes('--yes')) {
        throw new BrainError(`This erases memory #${id} permanently — the file and its history. Re-run with --yes.`);
      }
      const { row, erased, detail } = purge(id);
      process.stdout.write(
        [
          `Purged #${id} ${row.slug}.`,
          row.source === 'claude-memory' ? '  (its file was already deleted)' : `  deleted ${row.path}`,
          erased
            ? '  index, versions, free pages and WAL erased'
            : `  index and versions deleted, but NOT yet erased from disk: ${detail}.\n  Close other Claude Code sessions, then run: ${PROG} brain compact`,
          '',
        ].join('\n'),
      );
      if (!erased) process.exitCode = 2;
      return;
    }

    if (sub === 'compact') {
      const { erased, detail } = compact();
      process.stdout.write(erased ? 'Free pages and WAL erased.\n' : `Not finished: ${detail}.\n`);
      if (!erased) process.exitCode = 2;
      return;
    }

    if (sub === 'index') {
      if (args.length === 0) throw new BrainError(`Usage: ${PROG} brain index <repo>...`);
      for (const r of indexRepos(args, now)) {
        process.stdout.write(`  ${r.ok ? 'indexed' : 'skipped'}  ${r.root}${r.problem ? ` — ${r.problem}` : ''}\n`);
      }
      return;
    }

    throw new BrainError(`Usage: ${PROG} brain allow [<repo>] [--yes] | purge <id> --yes | compact | index <repo>...`);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

main();
