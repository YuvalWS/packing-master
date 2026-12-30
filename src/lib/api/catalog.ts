import type { ZodTypeAny } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { TripCreateRequest, TripPatchRequest } from '$lib/schemas/api/trip.js';
import { TripCheckRequest, TripItemAddRequest, TripItemPatchRequest } from '$lib/schemas/api/trip-item.js';
import { TripTodoAddRequest, TripTodoCheckRequest, TripTodoPatchRequest } from '$lib/schemas/api/trip-todo.js';
import { RegenerateRequest } from '$lib/schemas/api/regenerate.js';
import { CreateBackupRequest } from '$lib/schemas/api/backup.js';
import {
  ItemCreateRequest,
  ItemPatchRequest,
  TodoCreateRequest,
  TodoPatchRequest,
  ParameterCreateRequest,
  PersonCreateRequest,
  PersonPatchRequest,
  ParameterPatchRequest,
  PreviewRequest,
  TemplateCreateRequest,
  TemplatePatchRequest
} from '$lib/schemas/api/catalog.js';

/*
 * One description of the HTTP API, rendered three ways for programs and AI agents:
 * GET /api (JSON index), GET /api/openapi.json (OpenAPI 3.1) and GET /llms.txt (a guide).
 * Request schemas come from the same Zod schemas the handlers validate with.
 */

export interface Endpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  notes?: string;
  body?: ZodTypeAny;
  bodyType?: string;
  example?: unknown;
  returns: string;
  tag: 'people' | 'catalog' | 'catalog editing' | 'trips' | 'trip items' | 'trip todos' | 'backups' | 'system';
}

export const ENDPOINTS: Endpoint[] = [
  {
    method: 'GET',
    path: '/api/people',
    tag: 'people',
    summary: 'The family: who can come on trips, with their kind (adult, kid, baby).',
    notes: 'Archived people are hidden unless ?include_archived=1.',
    returns: '{ people: [{ id, display_name, kind, sort_order, archived }] }'
  },
  {
    method: 'POST',
    path: '/api/people',
    tag: 'people',
    summary: 'Add a family member.',
    notes: 'id: a new snake_case ASCII id. display_name in Hebrew. kind: adult, kid or baby.',
    body: PersonCreateRequest,
    example: { id: 'baby', display_name: '<Hebrew name>', kind: 'baby', sort_order: 30 },
    returns: '201 { person }'
  },
  {
    method: 'GET',
    path: '/api/people/{id}',
    tag: 'people',
    summary: 'One person and what refers to them (items tied to them, trips they are on).',
    returns: '{ person, used_by: { items: string[], trips: number[] } }'
  },
  {
    method: 'PATCH',
    path: '/api/people/{id}',
    tag: 'people',
    summary: 'Rename a person, change their kind (the baby grew up), reorder, or archive / restore.',
    body: PersonPatchRequest,
    example: { kind: 'kid' },
    returns: '{ person }'
  },
  {
    method: 'DELETE',
    path: '/api/people/{id}',
    tag: 'people',
    summary: 'Remove a person: deleted if nothing refers to them, otherwise archived (past trips keep them).',
    returns: '{ deleted: true } or { archived: true, used_by }'
  },
  {
    method: 'GET',
    path: '/api/parameters',
    tag: 'catalog',
    summary: 'List trip parameters (the switches that decide which items a trip gets).',
    notes:
      'category is accommodation (pick exactly one), environment (any number) or day_plans (any number). is_derived parameters (derived_*) are computed from the dates; never send them.',
    returns: '{ parameters: [{ id, display_name, category, is_singleton, is_derived, sort_order }] }'
  },
  {
    method: 'GET',
    path: '/api/templates',
    tag: 'catalog',
    summary: 'List trip templates (named presets of parameters, e.g. a Shabbat-hosting weekend).',
    returns: '{ templates: [{ id, display_name, default_parameters: string[], default_extras, sort_order }] }'
  },
  {
    method: 'GET',
    path: '/api/templates/{id}',
    tag: 'catalog',
    summary: 'One template.',
    returns: '{ template }'
  },
  {
    method: 'GET',
    path: '/api/parameters/{id}',
    tag: 'catalog',
    summary: 'One parameter and what uses it (item rules, templates, trips).',
    returns: '{ parameter, used_by: { items: string[], templates: string[], trips: number[] } }'
  },
  {
    method: 'GET',
    path: '/api/catalog',
    tag: 'catalog',
    summary: 'The whole live catalog (parameters, items, todos, templates, people) in one response.',
    returns: '{ parameters, items, todos, templates, people }'
  },
  {
    method: 'GET',
    path: '/api/items',
    tag: 'catalog',
    summary: 'List the item catalog with each item\'s inclusion rule and quantity formula.',
    notes:
      'include_when, quantity and per / split / person_id use the rules language in /llms.txt. Archived items are hidden unless ?include_archived=1.',
    returns: '{ items: [{ id, display_name, category, default_bag, per, split, person_id, is_optional, is_kit, kit_contents, include_when, quantity, notes, archived }] }'
  },
  {
    method: 'GET',
    path: '/api/items/{id}',
    tag: 'catalog',
    summary: 'One catalog item.',
    returns: '{ item }'
  },
  {
    method: 'GET',
    path: '/api/todos',
    tag: 'catalog',
    summary: 'List the pre-departure to-do catalog with each to-do\'s inclusion rule.',
    notes:
      'Uses the exact same include_when condition DSL as items, plus item-existence conditions ({item}, {any_item}, {all_items}). Archived to-dos are hidden unless ?include_archived=1.',
    returns: '{ todos: [{ id, display_name, category, per, split, person_id, is_optional, include_when, notes, sort_order, archived }] }'
  },
  {
    method: 'GET',
    path: '/api/todos/{id}',
    tag: 'catalog',
    summary: 'One catalog pre-departure to-do.',
    returns: '{ todo }'
  },
  {
    method: 'POST',
    path: '/api/items',
    tag: 'catalog editing',
    summary: 'Add a catalog item with its rule and quantity formula.',
    notes:
      'id: a new snake_case ASCII id. display_name in Hebrew. Every parameter/item/person id in include_when must exist (400 unknown_parameter / unknown_item / unknown_person); circular item conditions return 400 circular_item_condition. Test the rule first with POST /api/catalog/preview. Existing trips change only via POST /api/trips/{id}/reapply.',
    body: ItemCreateRequest,
    example: {
      id: 'baby_wipes',
      display_name: '<Hebrew name>',
      category: 'baby',
      default_bag: 'main_bag',
      per: 'baby',
      include_when: true,
      quantity: { per_n_days: { n: 2, min: 1 } }
    },
    returns: '201 { item }'
  },
  {
    method: 'PATCH',
    path: '/api/items/{id}',
    tag: 'catalog editing',
    summary: 'Change an item: name, category, bag, rule, quantity, kit parts, notes, or archived.',
    notes:
      'Send only the fields to change; null clears an optional field. id cannot change. archived:false restores an archived item.',
    body: ItemPatchRequest,
    example: { person_id: null, per: 'person', split: true },
    returns: '{ item }'
  },
  {
    method: 'DELETE',
    path: '/api/items/{id}',
    tag: 'catalog editing',
    summary:
      'Remove an item from the catalog: deleted if no trip ever used it, otherwise archived (past trips keep it).',
    returns: '{ deleted: true } or { archived: true, used_by_trips: number[] }'
  },
  {
    method: 'POST',
    path: '/api/todos',
    tag: 'catalog editing',
    summary: 'Add a pre-departure to-do to the catalog with its inclusion rule.',
    notes:
      'id: a new snake_case ASCII id. display_name in Hebrew. include_when supports every condition operator including {item}, {any_item}, {all_items} to trigger when specific packing items are on the trip list.',
    body: TodoCreateRequest,
    example: {
      id: 'take_milk_from_fridge',
      display_name: '<Hebrew name>',
      category: 'last_minute',
      include_when: { item: 'milk' },
      sort_order: 10
    },
    returns: '201 { todo }'
  },
  {
    method: 'PATCH',
    path: '/api/todos/{id}',
    tag: 'catalog editing',
    summary: 'Change a pre-departure to-do: name, category, scope, rule, notes, sort_order, or archived.',
    notes:
      'Send only the fields to change; null clears an optional field. id cannot change. archived:false restores an archived to-do.',
    body: TodoPatchRequest,
    example: { include_when: { any_item: ['milk', 'cheese'] } },
    returns: '{ todo }'
  },
  {
    method: 'DELETE',
    path: '/api/todos/{id}',
    tag: 'catalog editing',
    summary:
      'Remove a pre-departure to-do from the catalog: deleted if no trip ever used it, otherwise archived (past trips keep it).',
    returns: '{ deleted: true } or { archived: true, used_by_trips: number[] }'
  },
  {
    method: 'POST',
    path: '/api/templates',
    tag: 'catalog editing',
    summary: 'Add a trip template (a named parameter preset).',
    notes: 'default_parameters: existing, non-derived parameter ids, normally exactly one accommodation.',
    body: TemplateCreateRequest,
    example: {
      id: 'tpl_family_weekend',
      display_name: '<Hebrew name>',
      default_parameters: ['accom_hosting', 'env_car', 'env_baby'],
      sort_order: 15
    },
    returns: '201 { template }'
  },
  {
    method: 'PATCH',
    path: '/api/templates/{id}',
    tag: 'catalog editing',
    summary: 'Change a template.',
    body: TemplatePatchRequest,
    example: { default_parameters: ['accom_hosting', 'env_car'] },
    returns: '{ template }'
  },
  {
    method: 'DELETE',
    path: '/api/templates/{id}',
    tag: 'catalog editing',
    summary: 'Delete a template (trips made from it keep their settings).',
    returns: '{ deleted: true }'
  },
  {
    method: 'POST',
    path: '/api/parameters',
    tag: 'catalog editing',
    summary: 'Add a parameter (a switch item rules can test), e.g. "travelling with a baby".',
    notes:
      'category: accommodation (a trip picks exactly one), environment or day_plans (any number). display_name in Hebrew.',
    body: ParameterCreateRequest,
    example: { id: 'env_baby', display_name: '<Hebrew name>', category: 'environment', sort_order: 80 },
    returns: '201 { parameter }'
  },
  {
    method: 'PATCH',
    path: '/api/parameters/{id}',
    tag: 'catalog editing',
    summary: 'Rename, re-categorise or reorder a parameter (derived_* parameters are read-only).',
    body: ParameterPatchRequest,
    example: { display_name: '<Hebrew name>' },
    returns: '{ parameter }'
  },
  {
    method: 'DELETE',
    path: '/api/parameters/{id}',
    tag: 'catalog editing',
    summary: 'Delete an unused parameter. 409 parameter_in_use (listing what uses it) otherwise.',
    returns: '{ deleted: true }'
  },
  {
    method: 'POST',
    path: '/api/catalog/preview',
    tag: 'catalog editing',
    summary: 'Dry-run a rule: would this item or to-do be on this trip, and how many? Writes nothing.',
    notes:
      'Give one of item_id, item, todo_id, or todo, plus trip_id or start_date + end_date + parameters (+ travelers, default everyone; optional present_items override). rows shows each row that would be generated.',
    body: PreviewRequest,
    example: {
      item: { id: 'draft', display_name: 'x', include_when: { any_param: ['env_baby'] }, quantity: { per_day: 6 } },
      start_date: '2026-11-20',
      end_date: '2026-11-22',
      parameters: ['accom_hosting', 'env_baby']
    },
    returns:
      '{ included, count, rows: [{ person_id, count }], travelers, active_parameters, derived: { days, weekdays, weekends, shabbat_count, has_shabbat, long_trip, short_trip } }'
  },
  {
    method: 'GET',
    path: '/api/trips',
    tag: 'trips',
    summary: 'List trips, newest first, with item and to-do counts.',
    returns: '{ trips: [{ id, name, template_id, start_date, end_date, destination, context, item_count, checked_count, todo_count, todo_checked_count, ... }] }'
  },
  {
    method: 'POST',
    path: '/api/trips',
    tag: 'trips',
    summary: 'Create a trip; its packing list and pre-departure to-dos are generated from the catalog rules.',
    notes:
      'parameters = the template\'s default_parameters plus any changes, exactly one accommodation parameter. travelers = person ids coming (omit for everyone). name is optional (the UI shows a default).',
    body: TripCreateRequest,
    example: {
      template_id: 'tpl_example',
      start_date: '2026-11-20',
      end_date: '2026-11-22',
      destination: 'Grandparents',
      parameters: ['accom_hosting', 'env_car'],
      travelers: ['owner', 'baby']
    },
    returns: '201 { trip, items: [trip item rows], todos: [trip todo rows], derived: { days, has_shabbat, ... } }'
  },
  {
    method: 'GET',
    path: '/api/trips/{id}',
    tag: 'trips',
    summary: 'A trip with its full packing list and pre-departure to-do list.',
    notes:
      'Each item has row_id, item_id (null for free-text items), person_id / person_name (null on shared rows), display_name, category, default_bag, count, is_checked, is_manual, notes, kit_contents. todos lists the before-leaving to-dos ({ row_id, todo_id, person_id, person_name, display_name, category, is_optional, is_checked, is_manual, notes, sort_order }). dismissed and dismissed_todos list catalog rows the user deleted from this trip; rule runs do not add them back.',
    returns: '{ trip, items: [...], todos: [...], kit_components: [...], dismissed: [...], dismissed_todos: [...] }'
  },
  {
    method: 'PATCH',
    path: '/api/trips/{id}',
    tag: 'trips',
    summary: 'Change trip settings (dates, parameters, travelers, name...) and re-run the rules.',
    notes:
      'New items and to-dos are added and counts updated right away. Items and to-dos that no longer apply are NOT deleted: they come back in diff.to_be_removed and todos_diff.to_be_removed. Confirm with the user, then commit via POST /api/trips/{id}/regenerate.',
    body: TripPatchRequest,
    example: { end_date: '2026-11-23', travelers: ['owner'] },
    returns: '{ trip, diff: { added, updated, to_be_removed, linked }, todos_diff: { added, to_be_removed, linked } }'
  },
  {
    method: 'DELETE',
    path: '/api/trips/{id}',
    tag: 'trips',
    summary: 'Delete a trip and its list. Irreversible: confirm with the user first.',
    returns: '{ deleted: true }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/reapply',
    tag: 'trips',
    summary: 'Apply catalog changes to an existing trip (same settings, current item & to-do rules).',
    notes:
      'Same contract as the settings PATCH: additions and count updates apply now; items and to-dos that no longer match come back in diff.to_be_removed and todos_diff.to_be_removed for confirmation.',
    returns: '{ trip, diff: { added, updated, to_be_removed, linked }, todos_diff: { added, to_be_removed, linked } }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/regenerate',
    tag: 'trips',
    summary: 'Decide what happens to orphaned items and to-dos left behind by settings PATCH or reapply: remove, keep, or mark packed/done.',
    notes: 'Prefer row_id (from to_be_removed). keep_item_keys / pack_item_keys and keep_todo_keys / done_todo_keys keep the rows as manual rows (pack/done also checks them). Removing manual rows is refused.',
    body: RegenerateRequest,
    example: { remove_item_keys: [{ row_id: 42 }], remove_todo_keys: [{ row_id: 7 }] },
    returns: '{ deleted, kept, packed, todos_deleted, todos_kept, todos_done }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/items',
    tag: 'trip items',
    summary: 'Add an item to a trip: a catalog item by item_id (optionally for one person_id on the trip), or free text by display_name.',
    notes: 'Added items are manual. Also auto-syncs item-conditioned pre-departure to-dos (e.g. adding milk adds "take milk from fridge") and returns added_todos / removed_todos.',
    body: TripItemAddRequest,
    example: { display_name: 'Baby carrier', count: 1, notes: 'in the car' },
    returns: '201 { item, added_todos, removed_todos }'
  },
  {
    method: 'PATCH',
    path: '/api/trips/{id}/items/{key}',
    tag: 'trip items',
    summary: 'Check/uncheck an item, change its count, notes or bag split.',
    notes:
      '{key} is the numeric row_id (always works), the catalog item_id when the item has a single row on the trip, or item_id:person_id. 409 ambiguous_item_key lists the row ids otherwise. Setting count marks it as user-edited, so later rule runs keep it.',
    body: TripItemPatchRequest,
    example: { is_checked: true },
    returns: '{ item }'
  },
  {
    method: 'DELETE',
    path: '/api/trips/{id}/items/{key}',
    tag: 'trip items',
    summary: 'Delete a row, manual or rule-generated. Ask the user first. Records catalog items in dismissed and removes unchecked rule-added to-dos that depended on the deleted item.',
    returns: '{ deleted: true, added_todos, removed_todos }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/check',
    tag: 'trip items',
    summary: 'Check or uncheck many rows at once (e.g. a whole category: read the trip, pick the rows, send their row ids).',
    notes: 'Row ids of other trips are ignored. updated is the number of rows matched.',
    body: TripCheckRequest,
    example: { row_ids: [41, 42, 43], is_checked: true },
    returns: '{ updated: number }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/items/{item_id}/components/{component_id}',
    tag: 'trip items',
    summary: 'Toggle the checked state of one part of a kit item ({item_id}:{person_id} for a per-person kit).',
    returns: '{ component: { kit_item_id, component_id, is_checked } }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/todos',
    tag: 'trip todos',
    summary: 'Add a manual pre-departure to-do to a trip: a catalog todo_id (optionally for one person_id) or free text by display_name.',
    notes: 'Added to-dos are manual and never touched by rules. Adding a dismissed catalog to-do clears its dismissed mark.',
    body: TripTodoAddRequest,
    example: { display_name: 'Turn off the boiler', notes: 'before locking up' },
    returns: '201 { todo }'
  },
  {
    method: 'PATCH',
    path: '/api/trips/{id}/todos/{key}',
    tag: 'trip todos',
    summary: 'Check/uncheck a trip to-do or update its note.',
    notes: '{key} is the numeric row_id, catalog todo_id (if single row), or todo_id:person_id.',
    body: TripTodoPatchRequest,
    example: { is_checked: true },
    returns: '{ todo }'
  },
  {
    method: 'DELETE',
    path: '/api/trips/{id}/todos/{key}',
    tag: 'trip todos',
    summary: 'Delete a trip to-do row. A catalog to-do deleted this way is recorded in dismissed_todos so rule runs do not add it back.',
    returns: '{ deleted: true }'
  },
  {
    method: 'POST',
    path: '/api/trips/{id}/todos/check',
    tag: 'trip todos',
    summary: 'Check or uncheck many trip to-do rows at once.',
    body: TripTodoCheckRequest,
    example: { row_ids: [1, 2, 3], is_checked: true },
    returns: '{ updated: number }'
  },
  {
    method: 'GET',
    path: '/api/backups',
    tag: 'backups',
    summary: 'List stored backups, newest first.',
    returns: '{ backups: [{ name, size, created_at, reason }], dir }'
  },
  {
    method: 'POST',
    path: '/api/backups',
    tag: 'backups',
    summary: 'Back up all data (catalog + trips) now. The body is optional.',
    body: CreateBackupRequest,
    example: { reason: 'manual' },
    returns: '201 { backup: { name, size, created_at, reason } }'
  },
  {
    method: 'GET',
    path: '/api/backups/{name}',
    tag: 'backups',
    summary: 'Download a backup (.json.gz).',
    returns: 'application/gzip'
  },
  {
    method: 'DELETE',
    path: '/api/backups/{name}',
    tag: 'backups',
    summary: 'Delete a stored backup.',
    returns: '{ deleted: true }'
  },
  {
    method: 'POST',
    path: '/api/backups/upload',
    tag: 'backups',
    summary: 'Store an uploaded backup file (raw .json.gz or .json body, not multipart). Does not restore it.',
    bodyType: 'application/gzip',
    returns: '201 { backup }'
  },
  {
    method: 'POST',
    path: '/api/backups/{name}/restore',
    tag: 'backups',
    summary: 'Replace ALL data with a backup. A pre-restore backup of the current data is made first. Confirm with the user.',
    returns: '{ restored: { table: rows }, safety_backup }'
  },
  {
    method: 'GET',
    path: '/api/system',
    tag: 'system',
    summary: 'Version, installed commit, newest available commit and the last update log.',
    returns: '{ version, installed, latest, update_available, can_update, update_requested, update_log }'
  },
  {
    method: 'POST',
    path: '/api/system/check',
    tag: 'system',
    summary: 'Ask the host to look for a newer version (result appears in GET /api/system after a few seconds).',
    returns: '202 { requested: true }'
  },
  {
    method: 'POST',
    path: '/api/system/update',
    tag: 'system',
    summary: 'Update to the newest version: backs up, pulls, rebuilds and restarts (the app is down ~2 minutes).',
    returns: '202 { requested: true }'
  },
  {
    method: 'GET',
    path: '/api/health',
    tag: 'system',
    summary: 'Liveness + database check.',
    returns: '{ ok, version, db }'
  }
];

function jsonSchema(schema: ZodTypeAny): Record<string, unknown> {
  const out = zodToJsonSchema(schema, { target: 'openApi3', $refStrategy: 'none' }) as Record<
    string,
    unknown
  >;
  delete out.$schema;
  return out;
}

export function apiIndex(version: string) {
  return {
    name: 'packing-master',
    version,
    description:
      'Personal packing-list app. A trip gets a generated packing list from a catalog of items whose inclusion depends on trip parameters and dates. JSON over HTTP, no auth on the LAN.',
    guide: '/llms.txt',
    openapi: '/api/openapi.json',
    errors: '{ error: code, message, details?, issues? } with a 4xx/5xx status',
    endpoints: ENDPOINTS.map((e) => ({
      method: e.method,
      path: e.path,
      summary: e.summary,
      ...(e.notes ? { notes: e.notes } : {}),
      ...(e.body ? { body: jsonSchema(e.body) } : {}),
      ...(e.bodyType ? { body_type: e.bodyType } : {}),
      ...(e.example !== undefined ? { example: e.example } : {}),
      returns: e.returns
    }))
  };
}

export function openApiDocument(version: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of ENDPOINTS) {
    const params = [...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string' }
    }));
    const op: Record<string, unknown> = {
      tags: [e.tag],
      summary: e.summary,
      description: [e.notes, `Returns: ${e.returns}`].filter(Boolean).join('\n\n'),
      operationId: `${e.method.toLowerCase()}${e.path.replace(/[{}]/g, '').replace(/[^a-zA-Z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''))}`,
      responses: { default: { description: e.returns } }
    };
    if (params.length) op.parameters = params;
    if (e.body) {
      op.requestBody = {
        required: e.method !== 'POST' || e.path !== '/api/backups',
        content: {
          'application/json': {
            schema: jsonSchema(e.body),
            ...(e.example !== undefined ? { example: e.example } : {})
          }
        }
      };
    } else if (e.bodyType) {
      op.requestBody = {
        required: true,
        content: { [e.bodyType]: { schema: { type: 'string', format: 'binary' } } }
      };
    }
    (paths[e.path] ??= {})[e.method.toLowerCase()] = op;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'packing-master',
      version,
      description: 'See /llms.txt for concepts and workflows.'
    },
    paths
  };
}

export function llmsTxt(version: string): string {
  const lines: string[] = [
    '# packing-master',
    '',
    `> Personal packing-list app (v${version}). JSON HTTP API; no authentication on the LAN. ` +
      'Machine-readable: GET /api (index with JSON schemas), GET /api/openapi.json.',
    '',
    'User-facing text (item and parameter names) is Hebrew; ids are ASCII snake_case.',
    '',
    '## Concepts',
    '',
    '- **Parameters** describe a trip: one `accommodation` (e.g. hosting, hotel, camping), any number of `environment` (abroad, cold, car...) and `day_plans` (hiking, swimming...). `derived_*` ones (has Shabbat, long/short trip) come from the dates automatically.',
    '- **Templates** are named parameter presets. Start a trip from the closest template.',
    '- **People** are the family (adult, kid or baby). Each trip lists its `travelers`; a new trip takes everyone unless told otherwise.',
    '- **Catalog items** carry a rule (`include_when`) and a quantity formula; a trip\'s list is generated from them. The catalog is editable through the API; the live database is its source of truth.',
    '- **Pre-departure to-dos** (`/api/todos`) are tasks to do before leaving the house (e.g. take milk from the fridge, lock windows). They use the exact same `include_when` rules as items — including item-existence conditions (`{"item": "milk"}`) — without quantities or bags.',
    '- **Trip items & to-dos** are the rows of one trip\'s lists (`items` and `todos`). A per-person item or to-do has one row per traveler (`person_id`, `person_name`). Address rows by numeric `row_id`; `item_id`/`todo_id` works only for a single row.',
    '- **Manual items & to-dos** (`is_manual: true`) were added by hand; rules never touch them. Manually adding or deleting a packing item automatically syncs unchecked item-conditioned to-dos.',
    '',
    '## Common tasks',
    '',
    '1. Plan a trip: `GET /api/templates`, `GET /api/parameters` and `GET /api/people`, then `POST /api/trips` with dates (YYYY-MM-DD), `parameters` (the template\'s `default_parameters` adjusted) and `travelers` (who is coming). Read the list back with `GET /api/trips/{id}`.',
    '2. What is left to pack: `GET /api/trips/{id}` and filter `items` (and `todos`) where `is_checked` is false; group items by `category` or `default_bag`.',
    '3. Mark packed / done: `PATCH /api/trips/{id}/items/{row_id}` or `PATCH /api/trips/{id}/todos/{row_id}` with `{"is_checked": true}`.',
    '4. Something missing: `POST /api/trips/{id}/items` with `{"item_id": "..."}` for a catalog item or `{"display_name": "...", "count": 1}` for anything else; `POST /api/trips/{id}/todos` for a before-leaving to-do.',
    '5. Plans changed: `PATCH /api/trips/{id}` with the new dates/parameters. Additions apply at once; `diff.to_be_removed` and `todos_diff.to_be_removed` list rows that no longer fit. Ask the user, then `POST /api/trips/{id}/regenerate` with `remove_item_keys` / `remove_todo_keys`.',
    '6. Before anything risky or a batch of catalog edits: `POST /api/backups`.',
    '7. Teach the catalog something new (e.g. baby gear or a before-leaving task): read `GET /api/parameters`, `GET /api/items`, and `GET /api/todos` first to reuse ids; test rules with `POST /api/catalog/preview`; then `POST /api/items` or `POST /api/todos`.',
    '8. Push catalog changes into an existing trip: `POST /api/trips/{id}/reapply`, then handle `to_be_removed` as in task 5.',
    '',
    '## Rules language',
    '',
    'An item or to-do is on a trip when its `include_when` condition is true; an item\'s count comes from `quantity`.',
    '',
    'Conditions (`include_when`):',
    '',
    '- `true`: every trip.',
    '- `"env_cold"`: that parameter is active (a bare parameter id).',
    '- `{"any_param": ["a", "b"]}` / `{"all_params": ["a", "b"]}`: any / all of them active.',
    '- `{"and": [c1, c2]}`, `{"or": [c1, c2]}`, `{"not": c}`: combine conditions.',
    '- `{"includes_shabbat": true}`: the dates include a Shabbat **or Yom Tov** (same as `"derived_has_shabbat"`; Yom Tov counts as Shabbat, Israel schedule).',
    '- `{"yom_tov": true}`: the dates include a Yom Tov day (Rosh Hashana, Yom Kippur, Sukkot I, Shmini Atzeret, Pesach I and VII, Shavuot).',
    '- `{"holiday": "<id>"}`: the dates overlap that holiday: `rosh_hashana`, `yom_kippur`, `sukkot` (with Chol HaMoed), `shmini_atzeret`, `chanukah`, `tu_bishvat`, `purim`, `pesach` (with Chol HaMoed), `lag_baomer`, `shavuot`, `tisha_bav`, `yom_hazikaron`, `yom_haatzmaut`, `yom_yerushalayim`. A holiday that starts at night counts when the trip includes that evening (e.g. a chanukiah for Chanukah: `{"holiday": "chanukah"}`).',
    '- `{"gte": ["days", 4]}`: a trip number is at least N. Numbers: `days`, `weekdays` (Sun-Thu), `weekends` (Fri and Sat days), `shabbatCount` (Shabbat and Yom Tov days), `yomTovCount`.',
    '- `{"eq": ["path", value]}`: a value in the trip `extras` (or one of the numbers above) equals `value`.',
    '- Derived parameters, set from the dates: `derived_has_shabbat`, `derived_long_trip` (14+ days), `derived_short_trip` (2 days or fewer).',
    '- `{"person": "<id>"}`: that person is coming. `{"kind": "baby"}`: at least one traveler of that kind (adult, kid, baby).',
    '- `{"item": "<item_id>"}`, `{"any_item": ["a", "b"]}`, `{"all_items": ["a", "b"]}`: true when that packing item (or any/all of them) is on the trip\'s packing list. Great for before-leaving to-dos (e.g. `{"item": "milk"}` → take milk from fridge) without duplicating the item\'s condition.',
    '',
    'Who an item is for (rows and multiplication):',
    '',
    '- `per`: `family` (default: once per trip, one shared row), `person` (every traveler), `adult`, `kid` or `baby` (every traveler of that kind). No matching traveler: the item is left out.',
    '- `split` (default true): one row per matching traveler, each with the quantity (socks: 4 for each person). `split: false` sums into one shared row (food: 2 per person per day, one row for everyone).',
    '- `person_id`: the item belongs to that one person (the baby\'s bottle, someone\'s glasses): one row with their name, only when they come. It overrides `per`.',
    '',
    'Quantities (`quantity`, per row before `split: false` sums them); `days` counts both the first and the last day:',
    '',
    '- `{"fixed": 2}`: always 2.',
    '- `{"per_day": 6}`: 6 per day (3-day trip: 18).',
    '- `{"per_n_days": {"n": 2, "min": 1}}`: one per 2 days, rounded up, at least `min`.',
    '- `{"per_weekday": 1}`, `{"per_shabbat": 1}`: per Sun-Thu day / per Shabbat or Yom Tov day in the dates (a Shabbat that is also Yom Tov counts once).',
    '- `{"days_plus": {"add": 1, "min": 2}}`: days + add (one spare), at least `min`.',
    '',
    'Item fields: `category` and `default_bag` are free ids; reuse existing ones from `GET /api/items` (bags: `main_bag`, `small_bag`, `suitcase`, `carry_on`). `is_optional: true` marks a maybe-item. A kit (`is_kit: true`) lists its parts in `kit_contents: [{"id", "display_name", "default_count"}]`. Everything the user reads (`display_name`) is Hebrew.',
    '',
    '## Rules for agents',
    '',
    '- Never delete a trip, restore a backup or start an update without the user\'s explicit go-ahead.',
    '- Catalog edits affect every future trip: say what you will add or change before a batch, and preview rules on a real or sample trip.',
    '- Never remove items from `to_be_removed` without asking; checked items in it were already packed. Offer remove / keep / mark packed per item.',
    '- Items in the `dismissed` list of a trip were deleted by the user: never add them back unless asked. To add something the user already has on the list by hand, do nothing: the rules treat it as there.',
    '- Prefer `item_id` keys for catalog items; use `row_id` for free-text items.',
    '- Errors are `{ "error": "<code>", ... }` with a 4xx status; `invalid_request` includes Zod `issues`.',
    '- Behind Cloudflare Access, send the service-token headers `CF-Access-Client-Id` and `CF-Access-Client-Secret`.',
    '',
    '## Endpoints',
    ''
  ];
  let tag = '';
  for (const e of ENDPOINTS) {
    if (e.tag !== tag) {
      tag = e.tag;
      lines.push(`### ${tag}`, '');
    }
    lines.push(`- \`${e.method} ${e.path}\` — ${e.summary}`);
    if (e.notes) lines.push(`  ${e.notes}`);
    if (e.example !== undefined) lines.push(`  Example body: \`${JSON.stringify(e.example)}\``);
    lines.push(`  Returns: ${e.returns}`);
  }
  lines.push('', 'Full request schemas: GET /api or GET /api/openapi.json.', '');
  return lines.join('\n');
}
