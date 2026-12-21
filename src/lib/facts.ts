import type { FactRow, TaskRow } from '../types/control-plane';

/**
 * A fact is only 'tool'-grounded when the model cited a source_url it actually
 * fetched. Plain prose gets grounding='model' and one row, so that a run always
 * leaves a trace even when the agent ignored the contract.
 */
export function parseFacts(
  text: string,
  task: TaskRow,
  projectId: string | null = null,
): FactRow[] {
  const base = {
    run_id: task.run_id,
    task_id: task.task_id,
    project_id: projectId,
    agent_key: task.agent_key,
  };

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced?.[1] ?? text).trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return [proseFact(base, task, text)];
  }

  const rows = (Array.isArray(parsed) ? parsed : [parsed]).filter(
    (r): r is Record<string, unknown> => typeof r === 'object' && r !== null && !Array.isArray(r),
  );

  // Valid JSON that is not an object -- a bare string, number or null -- carries
  // no fact fields. Treat it as prose so the run still leaves a trace instead of
  // silently writing zero rows.
  if (rows.length === 0) return [proseFact(base, task, text)];

  return rows
    .map((r) => {
      const source_url = str(r.source_url);
      return {
        ...base,
        subject: str(r.subject) ?? task.agent_key,
        claim: str(r.claim) ?? JSON.stringify(r).slice(0, 4000),
        value_num: typeof r.value_num === 'number' ? r.value_num : null,
        unit: str(r.unit),
        as_of: str(r.as_of),
        confidence: str(r.confidence),
        source_url,
        source_quote: str(r.source_quote),
        grounding: source_url ? 'tool' : 'model',
      } satisfies FactRow;
    });
}

type FactBase = Pick<FactRow, 'run_id' | 'task_id' | 'project_id' | 'agent_key'>;

function proseFact(base: FactBase, task: TaskRow, text: string): FactRow {
  return {
    ...base,
    subject: task.agent_key,
    claim: text.trim().slice(0, 4000) || '(empty model output)',
    value_num: null, unit: null, as_of: null, confidence: null,
    source_url: null, source_quote: null,
    grounding: 'model',
  };
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export interface SummaryEntry {
  subject: string;
  confidence: 'confirmed' | 'single-source' | 'unverified';
  agents: string[];
  claims: string[];
}

/** >=2 distinct agents agreeing AND a source_url = confirmed; one sourced agent
 *  = single-source; anything unsourced = unverified. */
export function summarize(facts: FactRow[]): SummaryEntry[] {
  const bySubject = new Map<string, FactRow[]>();
  for (const f of facts) {
    const list = bySubject.get(f.subject) ?? [];
    list.push(f);
    bySubject.set(f.subject, list);
  }

  return [...bySubject.entries()].map(([subject, rows]) => {
    const sourced = rows.filter((r) => !!r.source_url);
    const agents = [...new Set(sourced.map((r) => r.agent_key).filter((a): a is string => !!a))];
    const confidence =
      agents.length >= 2 ? 'confirmed' : sourced.length >= 1 ? 'single-source' : 'unverified';
    return {
      subject,
      confidence,
      agents: [...new Set(rows.map((r) => r.agent_key).filter((a): a is string => !!a))],
      claims: rows.map((r) => r.claim),
    };
  });
}
