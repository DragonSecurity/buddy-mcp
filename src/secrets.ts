/**
 * Recognises text that looks like a credential, so it never becomes a memory.
 *
 * A memory is durable, searchable and injected into later sessions — the three
 * properties that turn a secret pasted once into a secret leaked forever. This is
 * a seatbelt, not a vault: a pattern list catches the shapes that are common and
 * misses ones it has never seen. Callers refuse or exclude on a hit; nothing here
 * claims a miss means clean.
 *
 * The result names the *kind* of match and never the matched text, because the
 * result is itself rendered back to the model and into a terminal.
 */

interface Rule {
  kind: string;
  re: RegExp;
}

const RULES: Rule[] = [
  { kind: 'private key', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
  { kind: 'AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { kind: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/ },
  { kind: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { kind: 'OpenAI API key', re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/ },
  { kind: 'Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { kind: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: 'Stripe key', re: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}/ },
  { kind: 'npm token', re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { kind: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  {
    kind: 'credential in a URL',
    // The scheme is bounded: unbounded, a 64 KB run of `a.a.a…` costs a quadratic
    // scan (~1 s per file), and a hostile repo can commit a thousand of them.
    re: /\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s/:@]{1,256}:[^\s/@]{6,256}@[^\s/]+/i,
  },
];

function entropy(s: string): number {
  const counts = new Map<string, number>();
  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * A long run of mixed-case letters and digits with near-random character spread.
 *
 * Slashes are deliberately outside the alphabet so file paths never qualify, and
 * all three character classes are required so hex digests — git SHAs, content
 * hashes, which memories legitimately cite — do not either.
 */
function highEntropyToken(text: string): boolean {
  for (const m of text.matchAll(/[A-Za-z0-9_+=-]{32,}/g)) {
    const t = m[0];
    if (!/[a-z]/.test(t) || !/[A-Z]/.test(t) || !/[0-9]/.test(t)) continue;
    // A key fingerprint is published to be compared, not kept secret.
    if (/SHA(?:256|512|1):$/i.test(text.slice(Math.max(0, m.index - 7), m.index))) continue;
    // Identifiers glued together — `rule_uuid=Filter_rule123` — are words, not keys:
    // every piece is letters with at most a numeric tail.
    if (t.split(/[_=-]+/).filter(Boolean).every((p) => /^[A-Za-z]+[0-9]*$/.test(p))) continue;
    if (entropy(t) >= 4.3) return true;
  }
  return false;
}

/** The kind of credential `text` appears to contain, or null. */
export function detectSecret(text: string): string | null {
  for (const rule of RULES) if (rule.re.test(text)) return rule.kind;
  if (highEntropyToken(text)) return 'high-entropy token';
  return null;
}
