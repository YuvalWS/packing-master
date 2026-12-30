import type { PageLoad } from './$types.js';
import { error } from '@sveltejs/kit';
import { makeApi, ClientApiError } from '$lib/client/api.js';

export const load: PageLoad = async ({ fetch, params }) => {
  const api = makeApi(fetch);
  try {
    const [{ todo }, { items }, { people }] = await Promise.all([
      api.getTodo(params.id),
      api.listItems(),
      api.listPeople(true)
    ]);
    return {
      todo,
      names: new Map(people.map((p) => [p.id, p.display_name])),
      itemNames: new Map(items.map((i) => [i.id, i.display_name]))
    };
  } catch (err) {
    if (err instanceof ClientApiError && err.status === 404) {
      throw error(404, { error: 'todo_not_found' });
    }
    throw err;
  }
};
