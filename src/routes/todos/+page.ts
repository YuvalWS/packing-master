import type { PageLoad } from './$types.js';
import { makeApi } from '$lib/client/api.js';

export const load: PageLoad = async ({ fetch }) => {
  const api = makeApi(fetch);
  const [{ todos }, { items }, { parameters }, { people }] = await Promise.all([
    api.listTodos(),
    api.listItems(),
    api.listParameters(),
    api.listPeople(true)
  ]);
  return {
    todos,
    parameters,
    names: new Map(people.map((p) => [p.id, p.display_name])),
    itemNames: new Map(items.map((i) => [i.id, i.display_name]))
  };
};
