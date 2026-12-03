import { describe, it, expect } from 'vitest';
import { personColorMap, PERSON_COLORS } from '../../../src/lib/util/person-color.js';

describe('personColorMap', () => {
  it('gives each person the color of their position in the people list', () => {
    const map = personColorMap([{ id: 'dad' }, { id: 'mom' }, { id: 'baby' }]);
    expect(map.get('dad')).toBe(0);
    expect(map.get('mom')).toBe(1);
    expect(map.get('baby')).toBe(2);
    expect(map.get('nobody')).toBeUndefined();
  });

  it('wraps around after the palette', () => {
    const people = Array.from({ length: PERSON_COLORS + 1 }, (_, i) => ({ id: `p${i}` }));
    expect(personColorMap(people).get(`p${PERSON_COLORS}`)).toBe(0);
  });
});
