import { privateValue } from '../lib/privateValue';
import { readMetadata, routingContext, recordAttempt, type TaskMetadata, type RoutingContext, type ModelAttempt } from '../lib/taxonomyLifecycle';
import { parseRequestPolicy } from '../lib/request';
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { q, run } from '../lib/sql';
import { callModel } from '../lib/router';
import { buildPrompt, retrieveSkills } from '../lib/prompt';
import { logEvent } from '../lib/events';
import { parseFacts, summarize } from '../lib/facts';
import { reportOutcome } from '../lib/agentHealth';
import { extractReviewUrl, reviewUI, visionKeyMissing, wantsReview } from '../lib/review';
import { candidateSql, claimSql, reapSql } from '../lib/lease';
import type { Env } from '../types/env';
import type { FactRow, RunStatus, TaskRow } from '../types/control-plane';

type FinalRunStatus = Exclude<RunStatus, 'open'>;

export interface ControllerParams {
  run_id?: string;
}

interface TaskOutcome {
  run_id: string;
  ok: boolean;
  review_url: string | null;
}

// Only messages created here may cross into stored task evidence.
class PublicTaskError extends Error {}

const MAX_STEPS = 200;
const STEP_CONFIG = { retries: { limit: 3, delay: '10 seconds', backoff: 'exponential' } } as const;

export class ControllerWorkflow extends WorkflowEntrypoint<Env, ControllerParams> {
  async run(event: WorkflowEvent<ControllerParams>, step: WorkflowStep): Promise<void> {
    const db = this.env.CONTROL_DB;
    const instanceId = event.instanceId;

    // ---- lease -------------------------------------------------------------
    const leased = await step.do('lease', STEP_CONFIG, async () => {
      // Reap first: a task whose lease expired is a task whose worker died.
      await run(db, reapSql());

      const scopedRunId = event.payload?.run_id ?? null;
      const candidates = await q<{ task_id: string }>(
        db,
        candidateSql(scopedRunId !== null),
        scopedRunId !== null ? [scopedRunId, MAX_STEPS] : [MAX_STEPS],
      );

      const claimed: string[] = [];
      for (const c of candidates) {
        // Guarded by status='pending' so two instances cannot claim the same row.
        const res = await run(db, claimSql(), [instanceId, c.task_id]);
        if ((res.meta?.changes ?? 0) > 0) claimed.push(c.task_id);
      }
      return claimed;
    });

    if (leased.length === 0) return;

    // ---- one step per task -------------------------------------------------
    const runIds = new Set<string>();
    for (const taskId of leased.slice(0, MAX_STEPS)) {
      const outcome = await step.do(`task:${taskId}`, STEP_CONFIG, async () =>
        this.executeTask(taskId),
      );
      if (!outcome) continue;
      runIds.add(outcome.run_id);

      // Adjudication is its own step so a flaky browser or reviewer retries
      // independently of the build that already succeeded.
      if (outcome.ok && outcome.review_url) {
        await step.do(`review:${taskId}`, STEP_CONFIG, async () =>
          this.reviewTask(outcome.run_id, taskId, outcome.review_url!),
        );
      }
    }

    // ---- consolidate + report ---------------------------------------------
    for (const runId of runIds) {
      const status = await step.do(`consolidate:${runId}`, STEP_CONFIG, async () =>
        this.consolidate(runId),
      );
      if (status) {
        await step.do(`report:${runId}`, STEP_CONFIG, async () => this.report(runId, status));
      }
    }
  }

  private async reviewTask(runId: string, taskId: string, url: string): Promise<boolean> {
    const missing = await visionKeyMissing(this.env);
    if (missing) {
      await logEvent(this.env.CONTROL_DB, runId, 'review_skipped', missing);
      return false;
    }
    await reviewUI(this.env, url, runId, taskId);
    return true;
  }

  private async executeTask(taskId: string): Promise<TaskOutcome | null> {
    const db = this.env.CONTROL_DB;
    const task = (await q<TaskRow>(db, 'SELECT * FROM tasks WHERE task_id = ?', [taskId]))[0];
    if (!task) return null;
    let metadata: TaskMetadata | null = null;
    let routing: RoutingContext | null = null;
    const models: ModelAttempt[] = [];
    let projectId: string | null = null;

    try {
      // tasks.role is nullable in the schema, but a task with no role cannot be
      // routed -- model_routes is keyed by role. Fail it loudly rather than
      // silently picking a default model.
      if (!task.role) throw new PublicTaskError('task has no role; model_routes cannot be resolved');

      // facts and token_usage both carry project_id, but tasks does not; it
      // lives on the parent run.
      projectId =
        (await q<{ project_id: string }>(db, 'SELECT project_id FROM runs WHERE run_id = ?', [task.run_id]))[0]
          ?.project_id ?? null;

      metadata = readMetadata(task);
      if (!projectId) throw new PublicTaskError('Task project is missing');
      const policy = parseRequestPolicy(await privateValue(this.env.REQUEST_POLICY_JSON));
      if (!policy.ok || !policy.value.projects.includes(projectId) || !policy.value.roles.includes(task.role)) {
        throw new PublicTaskError('Task project or role is not currently allowed');
      }
      if (metadata) {
        routing = await routingContext(db, projectId, metadata);
        // This runtime makes model calls only. Labels never grant repository or tool access.
        if (metadata.required_tools.length) throw new PublicTaskError('Model-call runtime cannot supply required tools');
      }

      const skills = await retrieveSkills(db, task);
      const messages = buildPrompt({
        role: task.role,
        skills,
        scope_in: task.scope_in,
        scope_out: task.scope_out,
        call_budget: task.call_budget,
        output_contract: task.output_contract,
        brief: task.brief,
      });

      const res = await callModel(this.env, task.role, messages, {
        run_id: task.run_id,
        task_id: task.task_id,
        project_id: projectId,
        agent_key: task.agent_key,
        routing_context: routing ?? undefined,
        onAttempt: metadata ? attempt => { models.push(attempt); } : undefined,
      });

      // Raw output to R2, pointer row in D1. D1 stays small; the bytes live in R2.
      const key = `outputs/${task.run_id}/${task.task_id}.txt`;
      await this.env.ARTIFACTS.put(key, res.text, {
        httpMetadata: { contentType: 'text/plain; charset=utf-8' },
      });
      await run(
        db,
        `INSERT INTO artifacts (run_id, task_id, kind, uri, created_at)
         VALUES (?,?,'task_output',?,datetime('now'))`,
        [task.run_id, task.task_id, key],
      );

      for (const fact of parseFacts(res.text, task, projectId)) {
        await run(
          db,
          `INSERT INTO facts
             (run_id, task_id, project_id, agent_key, subject, claim, value_num, unit, as_of,
              confidence, source_url, source_quote, grounding, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`,
          [
            fact.run_id, fact.task_id, fact.project_id, fact.agent_key, fact.subject, fact.claim,
            fact.value_num, fact.unit, fact.as_of, fact.confidence,
            fact.source_url, fact.source_quote, fact.grounding,
          ],
        );
      }

      if (metadata && projectId) {
        await recordAttempt(db, task, projectId, metadata, routing, models, {
          status: 'succeeded', provider: res.provider, model: res.model, result_ref: key,
        });
      }

      await run(
        db,
        `UPDATE tasks SET status='done', ended_at=datetime('now'), result_ref=?,
                lease_owner=NULL, lease_expires_at=NULL WHERE task_id=?`,
        [key, taskId],
      );
      await reportOutcome(this.env, task.agent_key, task.run_id, true);

      return {
        run_id: task.run_id,
        ok: true,
        review_url: wantsReview(task.output_contract) ? extractReviewUrl(res.text) : null,
      };
    } catch (err) {
      const failure = err instanceof PublicTaskError ? err.message : 'Task execution failed';
      if (metadata && projectId) {
        await recordAttempt(db, task, projectId, metadata, routing, models, {
          status: 'failed', error: failure,
        });
      }
      await run(
        db,
        `UPDATE tasks SET status='failed', ended_at=datetime('now'), error=?,
                lease_owner=NULL, lease_expires_at=NULL WHERE task_id=?`,
        [failure, taskId],
      );
      await reportOutcome(this.env, task.agent_key, task.run_id, false);
      return { run_id: task.run_id, ok: false, review_url: null };
    }
  }

  private async consolidate(runId: string): Promise<FinalRunStatus | null> {
    const db = this.env.CONTROL_DB;
    const counts = await q<{ total: number; succeeded: number; failed: number }>(
      db,
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN status='done' THEN 1 ELSE 0 END),0) AS succeeded,
              COALESCE(SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END),0) AS failed
         FROM tasks WHERE run_id=?`,
      [runId],
    );
    const totals = counts[0];
    // A terminal task is not necessarily a successful task. Unknown states and
    // empty runs also cannot establish success.
    if (!totals || totals.total === 0 || totals.succeeded + totals.failed !== totals.total) return null;
    const status: FinalRunStatus = totals.failed > 0 ? 'failed' : 'done';

    const facts = await q<FactRow>(db, 'SELECT * FROM facts WHERE run_id=?', [runId]);
    const summary = summarize(facts);

    const key = `summaries/${runId}.json`;
    await this.env.ARTIFACTS.put(key, JSON.stringify(summary, null, 2), {
      httpMetadata: { contentType: 'application/json' },
    });
    await run(
      db,
      `INSERT INTO artifacts (run_id, task_id, kind, uri, created_at)
       VALUES (?,NULL,'summary',?,datetime('now'))`,
      [runId, key],
    );
    await run(
      db,
      "UPDATE runs SET status=?, ended_at=datetime('now'), summary_ref=? WHERE run_id=?",
      [status, key, runId],
    );
    return status;
  }

  private async report(runId: string, status: FinalRunStatus): Promise<void> {
    const db = this.env.CONTROL_DB;
    const [to, from, key] = await Promise.all([
      privateValue(this.env.REPORT_EMAIL),
      privateValue(this.env.REPORT_FROM),
      privateValue(this.env.RESEND_API_KEY),
    ]).catch(() => []);

    if (to && from && key) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({
            from,
            to: [to],
            subject: `agent-factory run ${runId} ${status}`,
            text: status === 'failed'
              ? `Run ${runId} failed. See failed tasks for error details and artifacts kind='summary' for available results.`
              : `Run ${runId} completed successfully. See artifacts kind='summary'.`,
          }),
        });
      } catch {
        await logEvent(db, runId, 'report_failed', 'Report request failed');
      }
    } else {
      await logEvent(db, runId, 'report_skipped', 'Private report settings unavailable');
    }

    await logEvent(db, runId, `run_${status}`, `run ${runId} finished with status ${status}`);
  }
}

export { logEvent } from '../lib/events';
export { parseFacts, summarize, type SummaryEntry } from '../lib/facts';
