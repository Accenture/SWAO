// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { load } from 'js-yaml';
import type { PassContext, PassResult } from '@swao/core';
import type { LlmPassResponse } from './types.js';
import type { Signal } from '@swao/core';
import { SIGNAL_SCHEMA_HINT, normalizeSignal, logPortfolio, listInputFiles, normalizeDashes, isEvidenceNote } from '@swao/core';
import { llmSkipResult, llmInvalidResponseResult } from './llm-skip.js';
import { getFileCategory, selectContextChunks, PASS_WEIGHTS } from './context-file-weights.js';
import type { ScoredChunk } from './context-file-weights.js';
import {
  readInfraRoleOverrides, resolveInfraRole, infraRoleLabel, stripInfraRoleTag, TARGET_CAPABILITY_GAP_TAG,
} from './infra-input-role.js';
import type { InfraRole, InfraRoleEntry } from './infra-input-role.js';

function readFileSync_safe(filePath: string): string | null {
  if (!existsSync(filePath)) return null;
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

// Subdirs under wsp/inputs/ that the CTX pass MUST NOT walk:
// - source/     = the cloned application source (massive; analysed by static-analysis passes)
// - catalogs/   = the bundled regime catalogs + consultant overlays
// - llm-gateway/ = LLM connector YAML files; large NDJSON call logs eat the prompt budget (#1537)
const CTX_SKIP_TOP_DIRS = new Set(['source', 'catalogs', 'llm-gateway']);

// Patterns for files that are not engagement context and must be excluded from CTX
// ingestion. SBOM exports consume large prompt budgets while contributing no
// architecture context. Matched against the relative file path (#1349/#1351).
//
// #1356: lock-file patterns (package-lock.json, pnpm-lock.yaml, yarn.lock, etc.)
// are not listed here -- the extension allowlist (line ~89) only admits .md, .txt,
// .yaml, .yml, .json, .csv, so .lock files never reach isExcluded(). Listing them
// here was dead code and is now removed.
const CTX_EXCLUDE_PATTERNS: RegExp[] = [
  /(?:^|[/\\])(?:[^/\\]*(?:sbom|bom)[^/\\]*)\.xlsx\.[^/\\]*\.csv$/i,  // SBOM Excel sheet exports (e.g. SBOM-app.xlsx.Sheet.csv, bom.xlsx.ffae1b.csv)
  /\.cdx\.json$/i,             // CycloneDX SBOM exports
  // #1349: lock files that bypass the extension filter because they end in .json or .yaml.
  // yarn.lock / Cargo.lock / *.lock are dropped earlier by the extension allowlist.
  /(?:^|[/\\])package-lock\.json$/i,
  /(?:^|[/\\])pnpm-lock\.yaml$/i,
];

function isExcluded(relPath: string): boolean {
  return CTX_EXCLUDE_PATTERNS.some((re) => re.test(relPath));
}

const CTX_CHUNK_SIZE = 3_000;

// Chunk is a ScoredChunk -- category replaces the old tier field (#2958).
// #3429: infraRole marks infrastructure inputs as current platform or target LZ.
type Chunk = ScoredChunk & { infraRole?: InfraRole };

// #1236/#1500: Anthropic streaming timeout fires at ~60s; observed safe threshold
// is ~25,800 chars (42s). Default 28,000 gives 25% headroom below the failing
// 39,764-char prompt. SWAO_CTX_PROMPT_MAX_CHARS env var overrides (max 110000 for
// advanced use; only raise on a model/endpoint whose timeout is confirmed larger).
// #2957: raised ceiling from 55000 to 110000 for large workspace support.
const CTX_PROMPT_MAX_CHARS = Math.min(
  parseInt(process.env['SWAO_CTX_PROMPT_MAX_CHARS'] ?? '55000', 10) || 55_000,
  110_000,
);

/** Read context.allocations, context.categories (#2968) and context.infra_roles (#3429) from .swao.yml. */
function readContextConfig(workspacePath: string): {
  allocations: Record<string, number>;
  categories: Record<string, number>;
  infraRoles: InfraRoleEntry[];
} {
  const ymlPath = join(workspacePath, '.swao.yml');
  if (!existsSync(ymlPath)) return { allocations: {}, categories: {}, infraRoles: [] };
  try {
    const parsed = load(readFileSync(ymlPath, 'utf-8')) as { context?: { allocations?: Record<string, number>; categories?: Record<string, number> } } | null;
    const ctx = parsed?.context ?? {};
    return {
      allocations: ctx.allocations ?? {},
      categories: ctx.categories ?? {},
      infraRoles: readInfraRoleOverrides(parsed),
    };
  } catch {
    return { allocations: {}, categories: {}, infraRoles: [] };
  }
}

/** Walk wsp/inputs/, apply exclusions, split into CTX_CHUNK_SIZE chunks, return tiered chunks. */
function collectChunks(importsDir: string, infraRoles: readonly InfraRoleEntry[] = []): { chunks: Chunk[]; filesExcluded: string[] } {
  if (!existsSync(importsDir)) return { chunks: [], filesExcluded: [] };
  const allowed = new Set(['.md', '.txt', '.yaml', '.yml', '.json', '.csv']);
  const chunks: Chunk[] = [];
  const filesExcluded: string[] = [];

  // #3428: sibling input walker of the central source scope (sorted per
  // directory as before; wsp/inputs/ is operator-curated, so no source skips).
  for (const f of listInputFiles(importsDir, { skipTopLevelDirs: CTX_SKIP_TOP_DIRS })) {
    const rel = f.rel;
    if (!allowed.has(f.ext)) continue;
    if (isExcluded(rel)) {
      filesExcluded.push(rel);
      continue;
    }
    const content = readFileSync_safe(f.abs);
    if (!content) continue;
    const category = getFileCategory(rel);
    const infraRole = resolveInfraRole(rel, infraRoles);
    // Split into fixed-size chunks with part labels.
    const totalParts = Math.max(1, Math.ceil(content.length / CTX_CHUNK_SIZE));
    for (let p = 0; p < totalParts; p++) {
      const sliceContent = content.slice(p * CTX_CHUNK_SIZE, (p + 1) * CTX_CHUNK_SIZE);
      chunks.push({
        relativePath: rel,
        partNum: p + 1,
        totalParts,
        content: sliceContent,
        charCount: sliceContent.length,
        category,
        ...(infraRole ? { infraRole } : {}),
      });
    }
  }

  return { chunks, filesExcluded };
}

// #3429: infrastructure inputs carry a role. Target landing-zone snapshots are
// where the application may move, not where it runs; a mismatch with the
// documentation is a target-platform gap, not a contradiction.
const INFRA_ROLE_PROMPT_LINES: readonly string[] = [
  'Infrastructure inputs are labelled with a role: [CURRENT-INFRA] = the platform the application runs on today; [TARGET-LZ] = a candidate target landing zone (not deployed for this application).',
  'Report contradictions only between documents/code and [CURRENT-INFRA] inputs. Never report a contradiction against a [TARGET-LZ] input.',
  `When the documentation requires a capability a [TARGET-LZ] input does not provide, emit a target-platform gap signal with "implies": ["${TARGET_CAPABILITY_GAP_TAG}"].`,
  'Cite evidence by file path without the role label.',
];

/** Chunk separator line; role-tagged for infrastructure inputs (#3429). */
export function ctxChunkLabel(chunk: Pick<Chunk, 'relativePath' | 'partNum' | 'totalParts' | 'infraRole'>): string {
  const tag = infraRoleLabel(chunk.infraRole);
  const prefix = tag ? `${tag} ` : '';
  return chunk.totalParts > 1
    ? `--- ${prefix}${chunk.relativePath} [part ${chunk.partNum}/${chunk.totalParts}] ---`
    : `--- ${prefix}${chunk.relativePath} ---`;
}

const SEVERITY_RANK: Record<string, number> = {
  critical: 5, high: 4, medium: 3, low: 2, informational: 1, positive: 0,
};

/** #4401: values that carry no reference: empty, an empty list or object, null. */
const STRUCTURAL_EVIDENCE_VALUES = new Set(['', '[]', '{}', 'null', '~', 'none', 'n/a', '""', "''"]);

/**
 * #4401: an evidence entry that is an empty or structural value rather than a
 * reference: `''`, `[]`, `{}`, `null`, or a key with such a value
 * (`files: []`, `documents: {}`), as an LLM writes it when it has nothing to
 * cite. Such an entry yields no evidence reference and no warning.
 */
export function isStructuralEvidenceValue(ref: string): boolean {
  const v = ref.trim();
  if (STRUCTURAL_EVIDENCE_VALUES.has(v.toLowerCase())) return true;
  const colon = v.indexOf(':');
  if (colon <= 0) return false;
  const key = v.slice(0, colon).trim();
  if (!/^[A-Za-z_][\w-]*$/.test(key) || /^https?$/i.test(key)) return false;
  return STRUCTURAL_EVIDENCE_VALUES.has(v.slice(colon + 1).trim().toLowerCase());
}

/**
 * #4401: an http(s) evidence reference is an external source (a vendor page,
 * an end-of-life calendar). It is kept as a link and never resolved against
 * the workspace, so it is not counted as unresolved.
 */
export function isExternalEvidenceUrl(ref: string): boolean {
  const v = ref.trim();
  if (!/^https?:\/\/\S+$/i.test(v)) return false;
  try {
    const u = new URL(v);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '';
  } catch {
    return false;
  }
}

/**
 * #4445: the external URL of an evidence entry, or null. Accepts a bare
 * http(s) URL and a key-prefixed one (`evidence_url: https://...`,
 * `source: https://...`), as an LLM writes it when it echoes a research field.
 */
export function externalEvidenceUrlOf(ref: string): string | null {
  const v = ref.trim();
  if (isExternalEvidenceUrl(v)) return v;
  const colon = v.indexOf(':');
  if (colon <= 0) return null;
  const key = v.slice(0, colon).trim();
  if (!/^[A-Za-z_][\w.-]*$/.test(key) || /^https?$/i.test(key)) return null;
  const rest = v.slice(colon + 1).trim();
  return isExternalEvidenceUrl(rest) ? rest : null;
}

// #4455: the note rule is shared with the publication (core evidence-note.ts).
export { isEvidenceNote };

/**
 * #3429: a CTX signal whose file evidence cites at least one target-LZ input
 * and no current-infrastructure input is a target-platform gap, whatever the
 * LLM called it. Tag it, cap its severity at medium and make the derivation
 * say so. Deterministic guard on top of the prompt guidance.
 */
function reclassifyTargetOnlySignal(signal: Signal, evidenceRoles: ReadonlySet<InfraRole>): boolean {
  if (!evidenceRoles.has('target') || evidenceRoles.has('current')) return false;
  const implies = signal.implies ?? [];
  if (!implies.includes(TARGET_CAPABILITY_GAP_TAG)) signal.implies = [...implies, TARGET_CAPABILITY_GAP_TAG];
  if (signal.severity && (SEVERITY_RANK[signal.severity] ?? 0) > SEVERITY_RANK['medium']) signal.severity = 'medium';
  const prefix = 'Target platform gap (target landing zone, not current infrastructure): ';
  if (!signal.derivation.startsWith(prefix)) signal.derivation = prefix + signal.derivation;
  return true;
}

function buildCtxPrompt(
  importsDir: string,
  chunks: Chunk[],
  filesExcluded: string[],
  opts?: { budgetOverride?: number; userCategories?: Record<string, number>; batch?: { index: number; previousChunks: number } },
): {
  prompt: string;
  chunksIncluded: number;
  chunksExcluded: number;
  budgetExcludedFiles: Set<string>;
  /** #2672: the chunks left out by the budget, for a follow-up batch. */
  excludedChunks: Chunk[];
  /** #2672: the chunks this prompt carries. */
  includedChunks: Chunk[];
} {
  const effectiveBudget = opts?.budgetOverride != null
    ? Math.min(opts.budgetOverride, 110_000)
    : CTX_PROMPT_MAX_CHARS;
  const header = [
    'CONTEXT_INGESTION_PASS',
    `wsp/inputs/ directory: ${importsDir}`,
    `Chunks available: ${chunks.length}  Files excluded by pattern: ${filesExcluded.length}`,
    'Ingest all context inputs. Detect contradictions between documents and code evidence. Identify data gaps.',
    'Return JSON: { "signals": [...], "assessment": { "context_inputs_found": number, "contradictions_detected": number }, "context_overrides": [] }',
    'Signal IDs must use prefix CTX-NN.',
    // #3429: role guidance only when infrastructure inputs are present, so the
    // prompt (and its cassette hash) is unchanged for document-only workspaces.
    ...(chunks.some((c) => c.infraRole !== undefined) ? INFRA_ROLE_PROMPT_LINES : []),
    // #2672: a follow-up batch sees only the chunks the earlier batches could not carry.
    ...(opts?.batch ? followUpBatchLines(opts.batch.index, opts.batch.previousChunks) : []),
    '',
    SIGNAL_SCHEMA_HINT,
    '',
  ].join('\n');

  if (chunks.length === 0) {
    return {
      prompt: header + '\nNo import files found. Emit a CTX signal noting reduced context coverage.',
      chunksIncluded: 0,
      chunksExcluded: 0,
      budgetExcludedFiles: new Set(),
      excludedChunks: [],
      includedChunks: [],
    };
  }

  // Category-weight selection (#2958): replaces tier sort with relevance-weighted
  // ordering. Architecture/compliance/intake rank highest for pass-04; terraform
  // and structured files rank lower to prevent large JSON state files exhausting
  // the budget before prose docs are included.
  // #2968: userCategories from .swao.yml context.categories applied as multipliers.
  const budgetForChunks = effectiveBudget - header.length;
  const { included, excluded } = selectContextChunks(chunks, budgetForChunks, '04', opts?.userCategories);

  const parts: string[] = [header];
  for (const chunk of included) {
    parts.push(ctxChunkLabel(chunk));
    parts.push(chunk.content);
    parts.push('');
  }

  if (excluded.length > 0 && !opts?.batch) {
    const excludedByFile = new Map<string, number>();
    for (const c of excluded) {
      excludedByFile.set(c.relativePath, (excludedByFile.get(c.relativePath) ?? 0) + 1);
    }
    const excludedSummary = [...excludedByFile.entries()]
      .map(([f, n]) => `${f} (${n} chunk${n !== 1 ? 's' : ''})`)
      .join(', ');
    const first = excluded[0];
    const firstWeight = PASS_WEIGHTS['04']?.[first.category] ?? 1.0;
    console.warn(
      `[warn] CTX: ${excluded.length} chunk(s) from ${excludedByFile.size} file(s) left out of the first prompt (budget)` +
      ` (${effectiveBudget} chars max).` +
      ` First excluded: ${first.relativePath}, category=${first.category}, weight=${firstWeight} for pass 04.` +
      ` Excluded: ${excludedSummary}.` +
      ` Up to ${CTX_MAX_BATCHES - 1} follow-up batch(es) analyse them (#2672).`,
    );
  }

  return {
    prompt: parts.join('\n'),
    chunksIncluded: included.length,
    chunksExcluded: excluded.length,
    budgetExcludedFiles: new Set(excluded.map((c) => c.relativePath)),
    excludedChunks: excluded,
    includedChunks: included,
  };
}

/**
 * #2672 (owner decision 2026-11-30, lossless): chunks the prompt budget leaves
 * out are analysed in follow-up batches instead of being dropped; at most
 * CTX_MAX_BATCHES prompts per run (the first included). A workspace within the
 * budget makes one call, with the same prompt as before.
 */
export const CTX_MAX_BATCHES = 3;

function followUpBatchLines(index: number, previousChunks: number): string[] {
  return [
    `FOLLOW-UP BATCH ${index}: ${previousChunks} other chunk(s) of the same inputs were analysed in earlier batches.`,
    'Report only what these chunks show. Do not report that information is missing or absent: the other chunks are not in this prompt.',
  ];
}

export async function runCtxPass(ctx: PassContext): Promise<PassResult> {
  const { workspacePath, iter, assessedAt, llm } = ctx;

  if (!llm) {
    // LLM-optional alignment (#0550): no provider configured -> graceful skip.
    return llmSkipResult({ id: 4, name: 'context_ingestion', signalPrefix: 'CTX', iter, assessedAt });
  }

  // #0227: context inputs live under wsp/inputs/ (per-app scope). The
  // walker skips wsp/inputs/source/ (cloned app source) and
  // wsp/inputs/catalogs/ (regime catalogs) -- see CTX_SKIP_TOP_DIRS.
  // #1351: files are now split into 3000-char chunks sorted by priority tier
  // (T1 prose > T2 YAML > T3 CSV > T4 JSON) and filled greedily into the
  // prompt budget. SBOM exports and lock files are excluded by pattern (#1349).
  const importsDir = join(workspacePath, 'wsp', 'inputs');
  const ctxConfig = readContextConfig(workspacePath);
  const { chunks, filesExcluded } = collectChunks(importsDir, ctxConfig.infraRoles);
  // Priority: explicit .swao.yml allocation > connector-derived budget (#2959) > env/default constant
  const budgetOverride = ctxConfig.allocations['ctx'] ?? ctx.ctxPromptBudget;
  const userCategories = Object.keys(ctxConfig.categories).length > 0 ? ctxConfig.categories : undefined;

  // C-09: Placeholder detection BEFORE the LLM call (#0468).
  // Files still containing sample/placeholder text will cause the LLM to
  // hallucinate findings based on fabricated data -- warn early.
  const PLACEHOLDER_PATTERNS = [
    /Sample\s*\/\s*placeholder/i,
    /replace-with-/i,
    /Replace before the assessment/i,
  ];
  const placeholderFiles: string[] = [];
  const seenFiles = new Set<string>();
  for (const chunk of chunks) {
    if (seenFiles.has(chunk.relativePath)) continue;
    seenFiles.add(chunk.relativePath);
    if (PLACEHOLDER_PATTERNS.some((p) => p.test(chunk.content))) {
      placeholderFiles.push(chunk.relativePath);
      console.warn(`[warn] CTX: ${chunk.relativePath} contains placeholder text, findings may be hallucinated`);
    }
  }

  if (filesExcluded.length > 0) {
    console.log(`[info] CTX: ${filesExcluded.length} file(s) excluded by pattern (SBOM exports / lock files): ${filesExcluded.join(', ')}`);
  }

  const first = buildCtxPrompt(
    importsDir, chunks, filesExcluded,
    { budgetOverride, userCategories },
  );
  const { prompt } = first;

  // #1697: warn before the LLM call when the configured token ceiling is smaller
  // than the expected CTX response size. The CTX pass emits ~6000-8000 output
  // tokens for a typical workspace; if MODEL_OUTPUT_CEILING < 8000, the response
  // will be truncated mid-JSON and quality.truncated will be set in the CallRecord.
  const EXPECTED_CTX_RESPONSE_TOKENS = 8000;
  const MODEL_OUTPUT_CEILING = parseInt(process.env['SWAO_TOKEN_CEILING'] ?? '8192', 10);
  if (MODEL_OUTPUT_CEILING < EXPECTED_CTX_RESPONSE_TOKENS) {
    logPortfolio('warn', 'ctx.pass.ceiling-risk',
      `Token ceiling (${MODEL_OUTPUT_CEILING}) is below the expected CTX response size (${EXPECTED_CTX_RESPONSE_TOKENS}). ` +
      `CTX pass output may be truncated -- set SWAO_TOKEN_CEILING to at least ${EXPECTED_CTX_RESPONSE_TOKENS}.`,
      { context: { ceiling: MODEL_OUTPUT_CEILING, expected: EXPECTED_CTX_RESPONSE_TOKENS } },
    );
  }

  const raw = await llm.complete(prompt);

  // #1096 defensive: strip leading/trailing garbage before parsing (same
  // pattern as pass-03 and pass-12).
  let parsed: LlmPassResponse & { context_overrides?: unknown[] };
  const parseCtxResponse = (text: string): (LlmPassResponse & { context_overrides?: unknown[] }) | null => {
    try {
      let candidate = text;
      const fenceOpen = text.indexOf('```');
      if (fenceOpen !== -1) {
        const contentStart = text.indexOf('\n', fenceOpen);
        if (contentStart !== -1) {
          const closingFence = text.indexOf('\n```', contentStart + 1);
          if (closingFence !== -1) candidate = text.slice(contentStart + 1, closingFence);
        }
      }
      const a = candidate.indexOf('{');
      const b = candidate.lastIndexOf('}');
      const parsedBatch = JSON.parse(a >= 0 && b >= 0 ? candidate.slice(a, b + 1) : text) as LlmPassResponse & { context_overrides?: unknown[] };
      return Array.isArray(parsedBatch.signals) ? parsedBatch : null;
    } catch { return null; }
  };
  try {
    let candidate = raw;
    const fenceOpen = raw.indexOf('```');
    if (fenceOpen !== -1) {
      const contentStart = raw.indexOf('\n', fenceOpen);
      if (contentStart !== -1) {
        const closingFence = raw.indexOf('\n```', contentStart + 1);
        if (closingFence !== -1) {
          candidate = raw.slice(contentStart + 1, closingFence);
        }
      }
    }
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    const slice = first >= 0 && last >= 0 ? candidate.slice(first, last + 1) : raw;
    parsed = JSON.parse(slice) as LlmPassResponse & { context_overrides?: unknown[] };
  } catch {
    // #1677: detect likely token-ceiling truncation. When the LLM hits its max
    // output token limit the response is cut off mid-JSON and the HTTP status
    // is still 200 -- there is no "finish_reason: length" surfaced to us.
    // Heuristic: if the raw response is long AND does not end with a closing
    // brace, the JSON was truncated at the ceiling rather than being malformed.
    const rawTrimmed = raw.trimEnd();
    const likelyTruncated = raw.length > 5_000 && !rawTrimmed.endsWith('}') && !rawTrimmed.endsWith(']');
    const truncNote = likelyTruncated
      ? ' (response truncated at token ceiling -- switch to a model with higher max_tokens or reduce input file set)'
      : '';
    if (likelyTruncated) {
      logPortfolio('warn', 'ctx.pass.truncation-detected',
        `CTX: LLM response appears truncated at token ceiling (${raw.length} chars, no closing brace).` + truncNote,
        { context: { raw_length: raw.length, likely_truncated: true } },
      );
    }
    logPortfolio('error', 'ctx.pass.json-parse-error',
      `CTX pass: LLM response is not valid JSON.${truncNote}`,
      { context: { raw_response_prefix: raw.slice(0, 200), raw_length: raw.length, likely_truncated: likelyTruncated } },
    );
    // #2441: return a graceful skip rather than throwing so the rest of the assessment continues.
    // The error is already logged above; the pass file shows a single CTX-00 skip signal.
    // #3158: with its own reason; a parse failure used to be reported as
    // no_llm_provider although a provider was configured and answered.
    return llmInvalidResponseResult({
      id: 4, name: 'context_ingestion', signalPrefix: 'CTX', iter, assessedAt,
      detail: likelyTruncated ? 'response truncated at the token ceiling' : 'response is not valid JSON',
    });
  }

  const signals: Signal[] = parsed.signals.map(normalizeSignal);

  // #2672: follow-up batches for the chunks the budget left out. Signals of a
  // later batch are renumbered after the earlier ones; the assessment block of
  // the first batch is kept. Chunks still left after CTX_MAX_BATCHES stay
  // budget-excluded and are logged as a structured event.
  let remaining = first.excludedChunks;
  let analysedChunks = first.chunksIncluded;
  let batches = 1;
  const followUpFailures: string[] = [];
  while (remaining.length > 0 && batches < CTX_MAX_BATCHES) {
    batches++;
    const next = buildCtxPrompt(importsDir, remaining, filesExcluded, {
      budgetOverride, userCategories, batch: { index: batches, previousChunks: analysedChunks },
    });
    if (next.includedChunks.length === 0) break;
    const batchRaw = await llm.complete(next.prompt);
    const batchParsed = parseCtxResponse(batchRaw);
    if (batchParsed) {
      let n = signals.reduce((m, s) => Math.max(m, Number(/(\d+)$/.exec(s.id)?.[1] ?? 0)), 0);
      for (const s of batchParsed.signals.map(normalizeSignal)) {
        n++;
        signals.push({ ...s, id: `CTX-${String(n).padStart(2, '0')}` });
      }
    } else {
      followUpFailures.push(`batch ${batches}`);
    }
    analysedChunks += next.includedChunks.length;
    remaining = next.excludedChunks;
  }
  const budgetExcludedFiles = new Set(remaining.map((c) => c.relativePath));
  const chunksIncluded = analysedChunks;
  const chunksExcluded = remaining.length;
  if (remaining.length > 0) {
    logPortfolio('warn', 'ctx.budget.exhausted',
      `CTX: ${remaining.length} chunk(s) from ${budgetExcludedFiles.size} file(s) not analysed after ${batches} batch(es) (prompt budget).`,
      { context: { batches, chunks_excluded: remaining.length, files: [...budgetExcludedFiles] } },
    );
  }

  // C-10: Evidence file verification AFTER the LLM call (#0468).
  // Guard against path traversal (LLM output is untrusted): resolve each
  // evidence reference and confirm it stays within importsDir.
  // Known file extensions for evidence path normalisation.
  // Uses a suffix-anchored scan (no ^.* prefix) to avoid O(n^2) backtracking
  // on long LLM-generated strings (CodeQL js/polynomial-redos).
  const EXT_RE = /\.(md|txt|yaml|yml|json|csv|xlsx?|pdf|docx?)\b/i;
  const matchKnownExt = (s: string): string | null => {
    const m = EXT_RE.exec(s);
    return m ? s.slice(0, m.index + m[0].length) : null;
  };
  // Heuristic: references that describe ABSENCE of data (not file paths) start with
  // phrases like "no ", "not ", "absent", "missing" or contain no file extension.
  // They are valid CTX observations but not file-resolvable (#0998).
  const NEGATIVE_EVIDENCE_RE = /^(no |not |absent|missing|empty|none |zero |without |\[absent)/i;

  const resolvedImportsDir = resolve(importsDir);
  const WSP_INPUTS_PREFIX = 'wsp/inputs/';
  let targetCapabilityGaps = 0;
  // #3429: signals the LLM did not tag itself but the guard reclassified; the
  // LLM most likely counted them in contradictions_detected.
  let reclassifiedContradictions = 0;
  for (const signal of signals) {
    const unresolvable: string[] = [];
    // #3429: infrastructure roles of the files this signal cites.
    const evidenceRoles = new Set<InfraRole>();
    // #4401: an empty or structural value ('files: []', '[]', '') is no reference at all.
    if (signal.evidence) signal.evidence = signal.evidence.filter((r) => !isStructuralEvidenceValue(stripInfraRoleTag(r)));
    // #4445: a key-prefixed URL ('evidence_url: https://...') is kept as the bare link.
    if (signal.evidence) signal.evidence = signal.evidence.map((r) => externalEvidenceUrlOf(stripInfraRoleTag(r)) ?? r);
    for (const evidenceRef of signal.evidence ?? []) {
      // #4401: an external http(s) source stays a link; the local resolver does not apply.
      if (isExternalEvidenceUrl(stripInfraRoleTag(evidenceRef))) continue;
      // Evidence refs may include a row qualifier after ':' (e.g. 'cmdb/file.csv:row 3').
      // Strip the qualifier before resolving so the file-existence check uses only the path.
      // #3429: the LLM may echo the chunk-label role tag ('[TARGET-LZ] terraform/x.json').
      const colonStripped = stripInfraRoleTag(evidenceRef).split(':')[0].trim();
      // Negative-evidence observations describe absence of data, not a missing file (#0998).
      // Log at INFO and skip file resolution to avoid spurious WARN noise.
      if (NEGATIVE_EVIDENCE_RE.test(colonStripped) && !matchKnownExt(colonStripped)) {
        console.log(normalizeDashes(`[info] CTX ${signal.id}: negative-evidence observation (not a file path): '${evidenceRef}'`));
        continue;
      }
      // Also strip space-separated section descriptions after the file extension
      // (e.g. 'other/doc.md section 1 & 11' -> 'other/doc.md').
      const evidencePath = matchKnownExt(colonStripped) ?? colonStripped;
      // Multi-form resolution (#0997): LLM alternates between short form
      // ('architecture/file.md') and full form ('wsp/inputs/architecture/file.md').
      // Try direct join first; if not found and path starts with 'wsp/inputs/',
      // strip that prefix and retry within importsDir.
      let resolved = resolve(importsDir, evidencePath);
      if (!existsSync(resolved) && evidencePath.startsWith(WSP_INPUTS_PREFIX)) {
        const stripped = resolve(importsDir, evidencePath.slice(WSP_INPUTS_PREFIX.length));
        if (stripped.startsWith(resolvedImportsDir)) resolved = stripped;
      }
      // #2962: check budget-exclusion BEFORE existsSync. Budget-excluded files DO
      // exist on disk but were dropped from the context payload by the budget ceiling.
      const relEvidencePath = evidencePath.startsWith(WSP_INPUTS_PREFIX)
        ? evidencePath.slice(WSP_INPUTS_PREFIX.length)
        : evidencePath;
      const isBudgetExcluded = budgetExcludedFiles.has(relEvidencePath) || budgetExcludedFiles.has(evidencePath);
      if (resolved.startsWith(resolvedImportsDir)) {
        const role = resolveInfraRole(relEvidencePath, ctxConfig.infraRoles);
        if (role) evidenceRoles.add(role);
      }

      if (!resolved.startsWith(resolvedImportsDir)) {
        // Path traversal attempt -- flag without following
        signal.false_positive_flag = true;
        signal.false_positive_note = `Evidence reference escapes workspace: ${evidenceRef}`;
        console.warn(normalizeDashes(`[warn] CTX ${signal.id}: evidence '${evidenceRef}' escapes workspace bounds`));
      } else if (isBudgetExcluded) {
        // File exists but was excluded from the context prompt by budget ceiling.
        // Annotate as a context gap rather than a false positive.
        signal.context_gaps = [...(signal.context_gaps ?? []), evidenceRef];
        unresolvable.push(`[budget-excluded] ${evidenceRef}`);
      } else if (!existsSync(resolved) && isEvidenceNote(stripInfraRoleTag(evidenceRef))) {
        // #4455, #4445: a sentence or key=value observation, not a file
        // reference. It stays on the signal as a note and is not unresolved.
        console.log(normalizeDashes(`[info] CTX ${signal.id}: evidence note (not a file path): '${evidenceRef}'`));
      } else if (!existsSync(resolved)) {
        signal.false_positive_flag = true;
        signal.false_positive_note = `Evidence file not found: ${evidenceRef}`;
        unresolvable.push(evidenceRef);
      }
    }
    if (unresolvable.length > 0) {
      const budgetExcludedRefs = unresolvable.filter((r) => r.startsWith('[budget-excluded] '));
      const missingRefs = unresolvable.filter((r) => !r.startsWith('[budget-excluded] '));
      if (budgetExcludedRefs.length > 0) {
        console.warn(normalizeDashes(
          `[warn] CTX ${signal.id}: ${budgetExcludedRefs.length} evidence file(s) budget-excluded, cited but not verified: ` +
          budgetExcludedRefs.map((r) => `'${r.slice('[budget-excluded] '.length)}'`).join(', '),
        ));
      }
      if (missingRefs.length > 0) {
        // #4455: the references quote LLM text; CLAUDE.md section 5.1 dash rule.
        console.warn(normalizeDashes(`[warn] CTX ${signal.id}: ${missingRefs.length} evidence reference(s) could not be resolved: ${missingRefs.map((r) => `'${r}'`).join(', ')}`));
      }
    }
    const alreadyTagged = signal.implies?.includes(TARGET_CAPABILITY_GAP_TAG) === true;
    if (reclassifyTargetOnlySignal(signal, evidenceRoles) && !alreadyTagged) reclassifiedContradictions++;
    if (signal.implies?.includes(TARGET_CAPABILITY_GAP_TAG)) targetCapabilityGaps++;
  }

  // #3429: which infrastructure inputs were read, per role (report + Wave 4 #3430).
  const infraInputs: Record<InfraRole, string[]> = { current: [], target: [] };
  for (const c of chunks) {
    if (c.infraRole && !infraInputs[c.infraRole].includes(c.relativePath)) infraInputs[c.infraRole].push(c.relativePath);
  }

  const uniqueFiles = new Set(chunks.map((c) => c.relativePath)).size;
  const assessment: Record<string, unknown> = {
    ...parsed.assessment,
    context_inputs_found: uniqueFiles,
    chunks_included: chunksIncluded,
    chunks_excluded: chunksExcluded,
    // #2672: number of LLM prompts (1 when the inputs fit the budget).
    llm_batches: batches,
    ...(followUpFailures.length > 0 ? { follow_up_batches_unparsed: followUpFailures } : {}),
    files_excluded_by_pattern: filesExcluded,
    placeholder_inputs: placeholderFiles,
    // #3429: computed, not taken from the LLM.
    infra_inputs: infraInputs,
    target_capability_gaps: targetCapabilityGaps,
  };
  const llmContradictions = parsed.assessment?.['contradictions_detected'];
  if (typeof llmContradictions === 'number' && reclassifiedContradictions > 0) {
    assessment.contradictions_detected = Math.max(0, llmContradictions - reclassifiedContradictions);
  }

  if (parsed.context_overrides && parsed.context_overrides.length > 0) {
    assessment.context_overrides = parsed.context_overrides;
  }

  return {
    pass: {
      id: 4,
      name: 'context_ingestion',
      signal_prefix: 'CTX',
      status: 'complete',
      iter,
      assessed_at: assessedAt,
    },
    signals,
    assessment,
  };
}
