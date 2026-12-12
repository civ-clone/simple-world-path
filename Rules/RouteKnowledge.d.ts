import Rule from '@civ-clone/core-rule/Rule';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
/**
 * Which squares a route for `unit` may be planned from: a path finder asks once for each search, and plans as though it
 *  knew nothing of a square any answer says `false` for (civ-clone/web-renderer#396). With no answer, it knows the
 *  whole map.
 */
export declare class RouteKnowledge extends Rule<
  [Unit],
  (tile: Tile) => boolean
> {}
export default RouteKnowledge;
