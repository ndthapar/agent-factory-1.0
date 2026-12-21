import { privateValue } from './privateValue';
import { parseRequestPolicy } from './request';
import { readMetadata } from './taxonomyLifecycle';
import { q, run } from './sql';
import { callModel, findRoute, keyFor, loadRoutes, normalizeProvider } from './router';
import { getSkill, asData } from './prompt';
import type { Env } from '../types/env';
import type { TaskRow } from '../types/control-plane';

export const RUBRIC_SKILL_ID = 'ui-adjudicate-rubric-v1';
export const MAX_ROUNDS = 3;

export interface ReviewVerdict {
  score_total: number;
  blockers: string[];
  fixes: string[];
  verdict: 'pass' | 'fix' | 'reject';
}

/** Strict. A reviewer that cannot emit clean JSON does not get to have its prose
 *  guessed at — an unparseable review is a failed review. */
export function parseReview(raw: string): ReviewVerdict {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const text = (fenced?.[1] ?? raw).trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('review output was not JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('review output was not a JSON object');
  }

  const o = parsed as Record<string, unknown>;
  const verdict = o.verdict;
  if (verdict !== 'pass' && verdict !== 'fix' && verdict !== 'reject') {
    throw new Error(`review verdict was ${JSON.stringify(verdict)}`);
  }
  if (typeof o.score_total !== 'number' || !Number.isFinite(o.score_total)) {
    throw new Error('review score_total was not a number');
  }
  const arr = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x)) : v == null ? [] : [String(v)];

  return {
    score_total: o.score_total,
    blockers: arr(o.blockers),
    fixes: arr(o.fixes),
    verdict,
  };
}

export const VISION_ROLE = 'vision-review';

/** Opt-in marker. A task asks to be adjudicated by putting this in its
 *  output_contract; without it a text task is never screenshotted. */
export const REVIEW_MARKER = 'review:url';

export function wantsReview(outputContract: string | null | undefined): boolean {
  return (outputContract ?? '').toLowerCase().includes(REVIEW_MARKER);
}

/** First http(s) URL in the model's output. Trailing punctuation is stripped so
 *  a URL at the end of a sentence still resolves. */
export function extractReviewUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s"'<>)\]]+/);
  if (!m) return null;
  return m[0].replace(/[.,;:]+$/, '');
}

/**
 * Returns a reason string when neither the primary nor the fallback provider for
 * the vision-review role has a usable credential, else null.
 *
 * Callers check this BEFORE reviewUI: a screenshot plus two R2 writes are spent
 * before the model is ever contacted, so failing at the model call wastes real
 * work. workersai needs no key, so a route that falls back to it is always OK.
 */
export async function visionKeyMissing(env: Env): Promise<string | null> {
  const { routes } = await loadRoutes(env.CONTROL_DB);
  const route = findRoute(routes, VISION_ROLE);
  if (!route) return `no model_routes row for role ${VISION_ROLE}`;

  const usable = async (provider: string | null): Promise<boolean> => {
    if (!provider) return false;
    if (normalizeProvider(provider) === 'workersai') return true;
    return !!(await keyFor(env, provider));
  };

  if (await usable(route.provider_id) || await usable(route.fallback_provider_id)) return null;
  return `no API key for ${route.provider_id} or fallback ${route.fallback_provider_id ?? 'none'}; set one as a Worker secret`;
}

async function quickAction(env: Env, action: string, opts: Record<string, unknown>) {
  return env.BROWSER.quickAction(action, opts);
}

/**
 * Adjudicates a built UI from pixels alone. The reviewer is given the screenshot,
 * the rendered DOM text and the rubric -- and nothing else. No builder prompt, no
 * source, no prior review. A reviewer that can see the code grades the intent
 * instead of the artifact.
 */
export async function reviewUI(
  env: Env,
  url: string,
  runId: string,
  taskId: string,
): Promise<ReviewVerdict> {
  const task = (await q<TaskRow>(env.CONTROL_DB, 'SELECT * FROM tasks WHERE task_id = ?', [taskId]))[0];
  if (!task || task.run_id !== runId) throw new Error(`no task ${taskId} in run ${runId}`);
  const projectId = (await q<{ project_id: string }>(env.CONTROL_DB, 'SELECT project_id FROM runs WHERE run_id=?', [runId]))[0]?.project_id;
  const policy = parseRequestPolicy(await privateValue(env.REQUEST_POLICY_JSON));
  if (!projectId || !task.role || !policy.ok || !policy.value.projects.includes(projectId) ||
      !policy.value.roles.includes(task.role) || !policy.value.roles.includes(VISION_ROLE)) {
    throw new Error('Review project or role is not currently allowed');
  }
  const metadata = readMetadata(task);

  const shot = await quickAction(env, 'screenshot', {
    url,
    viewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
    gotoOptions: { waitUntil: 'networkidle0', timeout: 30_000 },
    screenshotOptions: { fullPage: true, type: 'png' },
  });
  if (!shot.ok) throw new Error(`screenshot failed ${shot.status}`);
  const png = await shot.arrayBuffer();

  const snapRes = await quickAction(env, 'snapshot', { url, gotoOptions: { waitUntil: 'networkidle0' } });
  const snap = snapRes.ok ? ((await snapRes.json()) as Record<string, unknown>) : {};
  const html = typeof snap.html === 'string' ? snap.html : '';
  const markdown = typeof snap.markdown === 'string' ? snap.markdown : '';

  const pngKey = `reviews/${runId}/${taskId}.png`;
  const htmlKey = `reviews/${runId}/${taskId}.html`;
  await env.ARTIFACTS.put(pngKey, png, { httpMetadata: { contentType: 'image/png' } });
  await env.ARTIFACTS.put(htmlKey, html, { httpMetadata: { contentType: 'text/html' } });
  await run(
    env.CONTROL_DB,
    `INSERT INTO artifacts (run_id, task_id, kind, uri, created_at)
     VALUES (?,?,'review_screenshot',?,datetime('now'))`,
    [runId, taskId, pngKey],
  );
  await run(
    env.CONTROL_DB,
    `INSERT INTO artifacts (run_id, task_id, kind, uri, created_at)
     VALUES (?,?,'review_dom',?,datetime('now'))`,
    [runId, taskId, htmlKey],
  );

  const rubric = await getSkill(env.CONTROL_DB, RUBRIC_SKILL_ID);
  if (!rubric) throw new Error(`missing rubric skill ${RUBRIC_SKILL_ID}`);

  const imageBase64 = arrayBufferToBase64(png);

  const res = await callModel(
    env,
    VISION_ROLE,
    [
      { role: 'system', content: 'You grade a rendered UI against the rubric. Output JSON only.' },
      {
        role: 'user',
        content: [
          `# Rubric\n${rubric.body ?? rubric.description}`,
          asData('rendered_dom_text', markdown || html.slice(0, 20_000)),
          '# Output contract\n{"score_total": number, "blockers": string[], "fixes": string[], "verdict": "pass"|"fix"|"reject"}',
        ].join('\n\n'),
      },
    ],
    { run_id: runId, task_id: taskId, project_id: projectId, agent_key: 'reviewer', imageBase64 },
  );

  const verdict = parseReview(res.text);

  const priorRounds = await q<{ n: number }>(
    env.CONTROL_DB,
    'SELECT COUNT(*) AS n FROM reviews WHERE task_id = ?',
    [taskId],
  );
  const round = (priorRounds[0]?.n ?? 0) + 1;

  const builder = await q<{ provider_id: string }>(
    env.CONTROL_DB,
    'SELECT provider_id FROM token_usage WHERE task_id = ? ORDER BY usage_id DESC LIMIT 1',
    [taskId],
  );

  // Bounded repair loop: three swings, then it stands as-is for a human.
  // The fix task is created first so its id can be stored on the review row.
  let fixTaskId: string | null = null;
  if (verdict.verdict === 'fix' && round < MAX_ROUNDS) {
    fixTaskId = crypto.randomUUID();
    await run(
      env.CONTROL_DB,
      `INSERT INTO tasks
         (task_id, run_id, agent_key, role, brief, scope_in, scope_out,
          output_contract, call_budget, metadata_json, status, attempts)
       VALUES (?,?,?,?,?,?,?,?,?,?, 'pending', 0)`,
      [
        fixTaskId, runId, task.agent_key, task.role,
        `Apply these review fixes to the reviewed artifact:\n- ${verdict.fixes.join('\n- ')}`,
        task.scope_in, task.scope_out, task.output_contract, task.call_budget, JSON.stringify(metadata),
      ],
    );
  }

  // reviews has no blockers/fixes/round columns: both lists go into findings as
  // JSON, and the round is recoverable by counting rows for this task_id.
  await run(
    env.CONTROL_DB,
    `INSERT INTO reviews
       (run_id, task_id, project_id, artifact_uri, builder_family, reviewer_family, reviewer_model,
        rubric_id, verdict, score, findings, fix_task_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
    [
      runId, taskId, projectId, pngKey,
      builder[0]?.provider_id ?? null,
      res.provider,
      res.model,
      RUBRIC_SKILL_ID,
      verdict.verdict,
      verdict.score_total,
      JSON.stringify({ round, blockers: verdict.blockers, fixes: verdict.fixes }),
      fixTaskId,
    ],
  );

  return verdict;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}
