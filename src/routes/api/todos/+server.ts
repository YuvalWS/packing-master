import type { RequestHandler } from './$types.js';
import { ok, parseBody } from '$lib/api/json.js';
import { withDomainErrors } from '$lib/api/domain-errors.js';
import { TodoCreateRequest } from '$lib/schemas/api/catalog.js';
import * as todosQ from '$lib/db/queries/todos.js';
import { createTodo } from '$lib/server/catalog.js';

export const GET: RequestHandler = async ({ locals, url }) => {
  const includeArchived = ['1', 'true'].includes(url.searchParams.get('include_archived') ?? '');
  return ok({ todos: await todosQ.listCatalog(locals.pool, includeArchived) });
};

export const POST: RequestHandler = async ({ locals, request }) => {
  const body = await parseBody(request, TodoCreateRequest);
  const todo = await withDomainErrors(() => createTodo(locals.pool, body));
  return ok({ todo }, { status: 201 });
};
