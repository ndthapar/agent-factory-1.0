import { Agent } from 'agents';
import { logEvent } from '../lib/events';
import type { Env } from '../types/env';

export interface FactoryAgentState {
  agent_key: string | null;
  last_run_id: string | null;
  last_ok_at: string | null;
  consecutive_failures: number;
  self_check_scheduled: boolean;
}

const FAILURE_ALARM_THRESHOLD = 3;

/**
 * One durable instance per agent_key. v0 holds only the health counters the
 * controller needs to decide whether an agent has gone bad; the work itself
 * still runs in the Workflow, which is where retries and observability live.
 */
export class FactoryAgent extends Agent<Env, FactoryAgentState> {
  initialState: FactoryAgentState = {
    agent_key: null,
    last_run_id: null,
    last_ok_at: null,
    consecutive_failures: 0,
    self_check_scheduled: false,
  };

  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    await this.ensureSelfCheck();

    if (request.method === 'GET') {
      return Response.json(this.state);
    }

    if (request.method === 'POST' && url.pathname.endsWith('/outcome')) {
      const body = (await request.json()) as { ok?: boolean; run_id?: string; agent_key?: string };
      const ok = body.ok === true;
      this.setState({
        ...this.state,
        agent_key: body.agent_key ?? this.state.agent_key,
        last_run_id: body.run_id ?? this.state.last_run_id,
        last_ok_at: ok ? new Date().toISOString() : this.state.last_ok_at,
        consecutive_failures: ok ? 0 : this.state.consecutive_failures + 1,
      });
      return Response.json(this.state);
    }

    return new Response('not found', { status: 404 });
  }

  /** Scheduled once per instance rather than on every request, so a hot agent
   *  does not accumulate duplicate hourly alarms. */
  private async ensureSelfCheck(): Promise<void> {
    if (this.state.self_check_scheduled) return;
    await this.schedule('0 * * * *', 'selfCheck', {});
    this.setState({ ...this.state, self_check_scheduled: true });
  }

  async selfCheck(): Promise<void> {
    if (this.state.consecutive_failures >= FAILURE_ALARM_THRESHOLD) {
      await logEvent(
        this.env.CONTROL_DB,
        this.state.last_run_id,
        'agent_unhealthy',
        `agent_key=${this.state.agent_key ?? 'unknown'} consecutive_failures=${this.state.consecutive_failures}`,
      );
    }
  }
}
