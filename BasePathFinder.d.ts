import { CityRegistry } from '@civ-clone/core-city/CityRegistry';
import { PathFinder, IPathFinder } from '@civ-clone/core-world-path/PathFinder';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { UnitRegistry } from '@civ-clone/core-unit/UnitRegistry';
import Path from '@civ-clone/core-world-path/Path';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
export type Node = {
  tile: Tile;
  parent: Node | null;
  cost: number;
  totalCost: number;
  costKey: number;
  steps: number;
};
interface IBasePathFinder extends IPathFinder {
  explored(): ReadonlySet<Tile> | null;
  createNode(tile: Tile, parent: Node | null, cost: number): Node;
  createPath(node: Node): Path;
}
export declare class BasePathFinder
  extends PathFinder
  implements IBasePathFinder
{
  private _cityRegistry;
  private _explored;
  private _knows;
  private _ruleRegistry;
  private _unitRegistry;
  constructor(
    unit: Unit,
    start: Tile,
    end: Tile,
    ruleRegistry?: RuleRegistry,
    cityRegistry?: CityRegistry,
    unitRegistry?: UnitRegistry
  );
  /**
   * Whether the route may not know `tile` (civ-clone/web-renderer#396): a `RouteKnowledge` rule says which squares it
   * may know, and `tile` isn't one. The start, where the unit is, is always known. Nothing on such a square may guide
   * the route, not its terrain, nor anything on it, nor any rule that would read it.
   */
  private isUnknown;
  /**
   * Whether another player's unit or city is on `tile`. A route can't pass
   * through one: there is no `Move` onto it, so a journey along the route
   * would stop there (an aircraft sent home past a rival city stopped short and
   * ran out of fuel, civ-clone/web-renderer#357). The destination is exempt,
   * so a route can still lead to something to attack, trade with or visit.
   */
  private isHeldByAnotherPlayer;
  /**
   * Whether an `Impassable` rule says a route can't pass through `tile` from
   * `from`. Like a tile held by another player, the destination is exempt.
   */
  private isImpassable;
  /**
   * Whether a route can step onto `tile` from `from`: the unit's domain allows it, then, unless `tile` is where the route
   * ends, no other player holds it and no `Impassable` rule blocks it, and then, wherever it is, every `CanEnter` rule
   * (core-unit) lets the unit onto it. A square no unit may enter can't be gone to either, so the end isn't exempt from
   * that: there is no route to it. The start is never asked about, so a unit on such a square can still leave it.
   */
  private canMoveTo;
  private inDomain;
  /**
   * Whether the unit can never step onto where the route ends, from any tile
   * beside it: its domain is wrong, or a `CanEnter` rule refuses it. Asked
   * before a search, which would otherwise look over everywhere the unit can
   * reach before finding that out (civ-clone/web-renderer#2292). It asks what
   * the search's last step would, so it never refuses an end the search could
   * reach: not one the route may not know, nor one another player holds or an
   * `Impassable` rule blocks. One tile that would do is enough, so it's
   * usually a single check.
   */
  private isEndClosed;
  createNode(tile: Tile, parent?: Node | null, cost?: number): Node;
  createPath(node: Node): Path;
  /**
   * What stepping from `from` to `to` costs in moves, as the `MovementCost`
   * rules say for a `RouteStep` (so one that costs a move by hand differently
   * can tell, civ-clone/web-renderer#1627), before `stepCost` weighs a step
   * dearer than a whole turn. A step to or from a tile the route may not know
   * costs a move: the rules read both tiles' terrain, roads and rivers
   * (civ-clone/web-renderer#396). So does a step no rule prices.
   *
   * Public so that what walks a route found here (an estimate of its turns,
   * civ-clone/web-renderer#2290) prices each step as the search did.
   */
  stepMovementCost(from: Tile, to: Tile): number;
  /**
   * What stepping from `from` to `to` is worth to a route. That's what
   * `stepMovementCost` says, unless it's more than `movement` (a whole turn's
   * moves). Then entering the tile can take more than one attempt, and the
   * `ExpectedMovementCost` rules say what it's worth on average. With no such
   * rule it costs a turn, because a unit short of the moves spends the rest of
   * its turn trying.
   *
   * A search asks this once for each step it considers: a tile's neighbours
   * are costed when the tile is expanded, and each tile is expanded once, so
   * caching step costs within a search would save nothing
   * (civ-clone/web-renderer#307).
   */
  private stepCost;
  /**
   * The cheapest route by movement cost (uniform-cost search), taking the
   * fewest steps among routes that cost the same, or `undefined` if there is
   * none. There is no distance heuristic: a railroad costs nothing, so no
   * distance can be said to cost at least anything.
   */
  generate(): Path;
  /**
   * After a search that found no route: every tile the unit can stand on along
   * any route from the start, the start included (civ-clone/web-renderer#1133).
   * With nothing moved since, there is no route either to a tile beside none
   * of them, so whoever tries one end after another needn't search for those.
   * `null` before a search, after one that found a route, and where the end
   * could never be stepped onto, which is known without a search.
   */
  explored(): ReadonlySet<Tile> | null;
}
export default BasePathFinder;
