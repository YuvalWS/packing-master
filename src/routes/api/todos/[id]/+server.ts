import type { RequestHandler } from './$types.js';
import { z } from 'zod';
import { ok, parseBody, parseRouteParam } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import { withDomainErrors } from '$lib/api/domain-errors.js';
import { TodoPatchRequest } from '$lib/schemas/api/catalog.js';
import * as todosQ from '$lib/db/queries/todos.js';
import { deleteTodo, updateTodo } from '$lib/server/catalog.js';

const Id = z.string().regex(/^[a-z][a-z0-9_]*$/);

export const GET: RequestHandler = async ({ locals, params }) => {
  const todo = await todosQ.getCatalogTodo(locals.pool, params.id ?? '');
  if (!todo) throwSvelteError(new ApiError(404, 'todo_not_found'));
  return ok({ todo });
};

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
  const id = parseRouteParam(params.id, Id, 'invalid_todo_id');
  const body = await parseBody(request, TodoPatchRequest);
  return ok({ todo: await withDomainErrors(() => updateTodo(locals.pool, id, body)) });
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const id = parseRouteParam(params.id, Id, 'invalid_todo_id');
  return ok(await withDomainErrors(() => deleteTodo(locals.pool, id)));
};
