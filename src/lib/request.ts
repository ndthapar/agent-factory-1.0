import taxonomySource from '../data/taxonomy.json';

export const CONTRACT_VERSION = '1' as const;
export const TAXONOMY_VERSION = 'swe-qa-pro-2603.16124v1' as const;
// Keep the full definitions and provenance available to request preparation clients.
export const TAXONOMY = taxonomySource;
const categoryIds = new Set(taxonomySource.categories.map(category => category.id));

export interface TaskTaxonomy {
  version: typeof TAXONOMY_VERSION;
  status: 'labeled' | 'unmapped';
  category_ids: string[];
}

export interface TaskSpec {
  agent_key: string;
  role: string;
  brief: string;
  scope_in?: string | null;
  scope_out?: string | null;
  output_contract?: string | null;
  call_budget?: number | null;
  taxonomy: TaskTaxonomy;
  // Descriptive metadata only, independent of taxonomy and authorization.
  complexity?: string;
  risk?: string;
  uncertainty?: string;
  required_tools?: string[];
}

export interface RunRequest {
  contract_version: typeof CONTRACT_VERSION;
  project_id: string;
  goal: string;
  tasks: TaskSpec[];
}

export interface RequestPolicy {
  projects: string[];
  roles: string[];
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 403 | 503; error: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(nonblank);
}

function validPolicy(value: unknown): value is RequestPolicy {
  return record(value) && strings(value.projects) && strings(value.roles);
}

/** Parse trusted server configuration only. Empty allowlists deny every request. */
export function parseRequestPolicy(json: unknown): ValidationResult<RequestPolicy> {
  if (typeof json === 'string') {
    try {
      const value: unknown = JSON.parse(json);
      if (validPolicy(value)) {
        return { ok: true, value: { projects: [...value.projects], roles: [...value.roles] } };
      }
    } catch { /* Invalid configuration fails closed below. */ }
  }
  return { ok: false, status: 503, error: 'REQUEST_POLICY_JSON is missing or malformed' };
}

function validateTaxonomy(value: unknown, legacy: boolean): ValidationResult<TaskTaxonomy> {
  if (value === undefined && legacy) {
    return { ok: true, value: { version: TAXONOMY_VERSION, status: 'unmapped', category_ids: [] } };
  }
  if (!record(value) || value.version !== TAXONOMY_VERSION ||
      (value.status !== 'labeled' && value.status !== 'unmapped') ||
      !strings(value.category_ids) ||
      value.category_ids.some(id => !categoryIds.has(id)) ||
      new Set(value.category_ids).size !== value.category_ids.length ||
      (value.status === 'labeled' ? value.category_ids.length === 0 : value.category_ids.length !== 0)) {
    return { ok: false, status: 400, error: 'Invalid task taxonomy' };
  }
  return {
    ok: true,
    value: { version: TAXONOMY_VERSION, status: value.status, category_ids: [...value.category_ids] },
  };
}

/** Pure validation and normalization for server and client preparation reuse.
 * The server must supply its own trusted policy, never one from the request.
 * This does not plan tasks, authorize tools, or persist metadata.
 */
export function validateRunRequest(input: unknown, policy: unknown): ValidationResult<RunRequest> {
  if (!validPolicy(policy)) {
    return { ok: false, status: 503, error: 'Request policy is missing or malformed' };
  }
  const invalid = (error: string): ValidationResult<RunRequest> => ({ ok: false, status: 400, error });
  if (!record(input)) return invalid('Request body must be an object');
  if (input.contract_version !== undefined && input.contract_version !== CONTRACT_VERSION) {
    return invalid('Unsupported contract_version');
  }
  if (!nonblank(input.project_id) || !nonblank(input.goal) ||
      !Array.isArray(input.tasks) || input.tasks.length === 0) {
    return invalid('project_id, goal and a non-empty tasks[] are required');
  }

  const tasks: TaskSpec[] = [];
  for (const [index, task] of input.tasks.entries()) {
    if (!record(task) || !nonblank(task.agent_key) || !nonblank(task.role) || !nonblank(task.brief)) {
      return invalid(`tasks[${index}] requires nonblank agent_key, role and brief strings`);
    }
    const taxonomy = validateTaxonomy(task.taxonomy, input.contract_version === undefined);
    if (!taxonomy.ok) return invalid(`tasks[${index}]: ${taxonomy.error}`);
    const normalized: TaskSpec = {
      agent_key: task.agent_key, role: task.role, brief: task.brief, taxonomy: taxonomy.value,
    };
    for (const key of ['scope_in', 'scope_out', 'output_contract'] as const) {
      const value = task[key];
      if (value !== undefined) {
        if (value !== null && !nonblank(value)) return invalid(`tasks[${index}].${key} must be a nonblank string or null`);
        normalized[key] = value;
      }
    }
    if (task.call_budget !== undefined) {
      if (task.call_budget !== null &&
          (typeof task.call_budget !== 'number' || !Number.isSafeInteger(task.call_budget) || task.call_budget <= 0)) {
        return invalid(`tasks[${index}].call_budget must be a positive integer or null`);
      }
      normalized.call_budget = task.call_budget;
    }
    // No vocabulary or scale is inferred from category IDs.
    for (const key of ['complexity', 'risk', 'uncertainty'] as const) {
      const value = task[key];
      if (value !== undefined) {
        if (!nonblank(value)) return invalid(`tasks[${index}].${key} must be a nonblank string`);
        normalized[key] = value;
      }
    }
    if (task.required_tools !== undefined) {
      if (!strings(task.required_tools)) return invalid(`tasks[${index}].required_tools must be an array of nonblank strings`);
      normalized.required_tools = [...task.required_tools];
    }
    tasks.push(normalized);
  }

  if (!policy.projects.includes(input.project_id) || tasks.some(task => !policy.roles.includes(task.role))) {
    return { ok: false, status: 403, error: 'Project or role is not allowed by request policy' };
  }
  return {
    ok: true,
    value: { contract_version: CONTRACT_VERSION, project_id: input.project_id, goal: input.goal, tasks },
  };
}
