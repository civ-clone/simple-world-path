import { Air, Land as LandUnit, Naval } from '@civ-clone/library-unit/Types';
import {
  CityRegistry,
  instance as cityRegistryInstance,
} from '@civ-clone/core-city/CityRegistry';
import { PathFinder, IPathFinder } from '@civ-clone/core-world-path/PathFinder';
import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import {
  UnitRegistry,
  instance as unitRegistryInstance,
} from '@civ-clone/core-unit/UnitRegistry';
import Action from '@civ-clone/core-unit/Action';
import { canEnter } from '@civ-clone/core-unit/Rules/CanEnter';
import ExpectedMovementCost from '@civ-clone/core-world-path/Rules/ExpectedMovementCost';
import Impassable from '@civ-clone/core-world-path/Rules/Impassable';
import MovementCost from '@civ-clone/core-unit/Rules/MovementCost';
import Path from '@civ-clone/core-world-path/Path';
import RouteKnowledge from './Rules/RouteKnowledge';
import RouteStep from './RouteStep';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';

export type Node = {
  tile: Tile;
  parent: Node | null;
  cost: number;
  // Totals from the start, so the open set can be ordered without walking
  // `parent` back each time. `costKey` is `totalCost` as `toCostKey` rounds it.
  totalCost: number;
  costKey: number;
  steps: number;
};

interface IBasePathFinder extends IPathFinder {
  explored(): ReadonlySet<Tile> | null;
  createNode(tile: Tile, parent: Node | null, cost: number): Node;
  createPath(node: Node): Path;
}

/**
 * A total cost as a whole number of millionths, which is what routes are
 * compared by. A road step costs 1/3, and six of them sum to
 * 1.9999999999999998 in floating point, which would otherwise beat two steps
 * costing 1 each for no reason but rounding. Rounding to an integer key, rather
 * than comparing with a tolerance, keeps the ordering transitive, which the
 * heap relies on.
 */
const toCostKey = (totalCost: number): number => Math.round(totalCost * 1e6);

/**
 * Cheaper first, then fewer steps: a railroad costs nothing, so without the
 * second key every route along one would tie and any of them could come out.
 */
const isBefore = (a: Node, b: Node): boolean =>
  a.costKey < b.costKey || (a.costKey === b.costKey && a.steps < b.steps);

/** A binary min-heap of nodes, ordered by `isBefore`. */
class OpenSet {
  private _nodes: Node[] = [];

  get length(): number {
    return this._nodes.length;
  }

  pop(): Node {
    const nodes = this._nodes,
      top = nodes[0],
      last = nodes.pop() as Node;

    if (nodes.length) {
      nodes[0] = last;

      let index = 0;

      for (;;) {
        const left = index * 2 + 1,
          right = left + 1;

        let smallest = index;

        if (left < nodes.length && isBefore(nodes[left], nodes[smallest])) {
          smallest = left;
        }

        if (right < nodes.length && isBefore(nodes[right], nodes[smallest])) {
          smallest = right;
        }

        if (smallest === index) {
          break;
        }

        [nodes[index], nodes[smallest]] = [nodes[smallest], nodes[index]];
        index = smallest;
      }
    }

    return top;
  }

  push(node: Node): void {
    const nodes = this._nodes;

    nodes.push(node);

    let index = nodes.length - 1;

    while (index > 0) {
      const parent = (index - 1) >> 1;

      if (!isBefore(nodes[index], nodes[parent])) {
        break;
      }

      [nodes[index], nodes[parent]] = [nodes[parent], nodes[index]];
      index = parent;
    }
  }
}

export class BasePathFinder extends PathFinder implements IBasePathFinder {
  private _cityRegistry: CityRegistry;
  private _explored: Set<Tile> | null = null;
  // Which squares this search may know, as `RouteKnowledge` says, or `null` for all of them. Asked once per search, and
  //  forgotten as the next begins.
  private _knows: ((tile: Tile) => boolean) | null | undefined = undefined;
  private _ruleRegistry: RuleRegistry;
  private _unitRegistry: UnitRegistry;

  constructor(
    unit: Unit,
    start: Tile,
    end: Tile,
    ruleRegistry: RuleRegistry = ruleRegistryInstance,
    cityRegistry: CityRegistry = cityRegistryInstance,
    unitRegistry: UnitRegistry = unitRegistryInstance
  ) {
    super(unit, start, end);

    this._cityRegistry = cityRegistry;
    this._ruleRegistry = ruleRegistry;
    this._unitRegistry = unitRegistry;
  }

  /**
   * Whether the route may not know `tile` (civ-clone/web-renderer#396): a `RouteKnowledge` rule says which squares it
   * may know, and `tile` isn't one. The start, where the unit is, is always known. Nothing on such a square may guide
   * the route, not its terrain, nor anything on it, nor any rule that would read it.
   */
  private isUnknown(tile: Tile): boolean {
    if (this._knows === undefined) {
      // A square is known only where every rule that answers says so.
      const answers = this._ruleRegistry.process(RouteKnowledge, this.unit());

      this._knows =
        answers.length === 0
          ? null
          : (tile: Tile): boolean =>
              answers.every((knows: (tile: Tile) => boolean): boolean =>
                knows(tile)
              );
    }

    return this._knows !== null && tile !== this.start() && !this._knows(tile);
  }

  /**
   * Whether another player's unit or city is on `tile`. A route can't pass
   * through one: there is no `Move` onto it, so a journey along the route
   * would stop there (an aircraft sent home past a rival city stopped short and
   * ran out of fuel, civ-clone/web-renderer#357). The destination is exempt,
   * so a route can still lead to something to attack, trade with or visit.
   */
  private isHeldByAnotherPlayer(tile: Tile): boolean {
    const player = this.unit().player(),
      city = this._cityRegistry.getByTile(tile);

    if (city !== null && city.player() !== player) {
      return true;
    }

    return this._unitRegistry
      .getByTile(tile)
      .some((tileUnit: Unit): boolean => tileUnit.player() !== player);
  }

  /**
   * Whether an `Impassable` rule says a route can't pass through `tile` from
   * `from`. Like a tile held by another player, the destination is exempt.
   */
  private isImpassable(tile: Tile, from: Tile): boolean {
    return this._ruleRegistry
      .process(Impassable, this.unit(), tile, from)
      .some((impassable: boolean): boolean => impassable);
  }

  /**
   * Whether a route can step onto `tile` from `from`: the unit's domain allows it, then, unless `tile` is where the route
   * ends, no other player holds it and no `Impassable` rule blocks it, and then, wherever it is, every `CanEnter` rule
   * (core-unit) lets the unit onto it. A square no unit may enter can't be gone to either, so the end isn't exempt from
   * that: there is no route to it. The start is never asked about, so a unit on such a square can still leave it.
   */
  private canMoveTo(tile: Tile, from: Tile): boolean {
    // A square the route may not know is taken to be one it can step onto: what is there isn't known (#396).
    if (this.isUnknown(tile)) {
      return true;
    }

    if (!this.inDomain(tile)) {
      return false;
    }

    if (tile !== this.end() && this.isHeldByAnotherPlayer(tile)) {
      return false;
    }

    // An `Impassable` rule reads the square being left as well (whether it is land, say), so for a step from one the
    //  route may not know it's asked as though the step began on `tile` itself, which is what the route takes that
    //  square to be: land for a land unit, as `inDomain` has just found `tile` is.
    const known = this.isUnknown(from) ? tile : from;

    if (tile !== this.end() && this.isImpassable(tile, known)) {
      return false;
    }

    // `CanEnter` judges only the square entered (core-unit), so it's asked wherever the step begins.
    return canEnter(this.unit(), tile, known, this._ruleRegistry);
  }

  private inDomain(tile: Tile): boolean {
    if (this.unit() instanceof Air) {
      return true;
    }

    if (this.unit() instanceof LandUnit) {
      return tile.isLand();
    }

    if (this.unit() instanceof Naval) {
      return tile.isWater();
    }

    return false;
  }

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
  private isEndClosed(): boolean {
    const end = this.end();

    return (
      end !== this.start() &&
      !end
        .getNeighbours()
        .some((from: Tile): boolean => this.canMoveTo(end, from))
    );
  }

  createNode(tile: Tile, parent: Node | null = null, cost: number = 0): Node {
    const totalCost = (parent?.totalCost ?? 0) + cost;

    return {
      tile,
      parent,
      cost,
      totalCost,
      costKey: toCostKey(totalCost),
      steps: parent === null ? 0 : parent.steps + 1,
    };
  }

  createPath(node: Node): Path {
    const tiles: Tile[] = [];

    let movementCost = 0;

    while (node.parent) {
      tiles.unshift(node.tile);
      movementCost += node.cost;

      node = node.parent;
    }

    tiles.unshift(node.tile);

    const path = new Path(...tiles);

    path.setMovementCost(movementCost);

    return path;
  }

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
  stepMovementCost(from: Tile, to: Tile): number {
    if (this.isUnknown(from) || this.isUnknown(to)) {
      return 1;
    }

    const [cost] = this._ruleRegistry
      .process(
        MovementCost,
        this.unit(),
        new RouteStep(from, to, this.unit(), this._ruleRegistry) as Action
      )
      .sort((costA: number, costB: number): number => costA - costB);

    return cost ?? 1;
  }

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
  private stepCost(from: Tile, to: Tile, movement: number): number {
    const cost = this.stepMovementCost(from, to);

    if (movement <= 0 || cost <= movement) {
      return cost;
    }

    const [expected] = this._ruleRegistry.process(
      ExpectedMovementCost,
      this.unit(),
      cost,
      movement
    );

    return expected ?? movement;
  }

  /**
   * The cheapest route by movement cost (uniform-cost search), taking the
   * fewest steps among routes that cost the same, or `undefined` if there is
   * none. There is no distance heuristic: a railroad costs nothing, so no
   * distance can be said to cost at least anything.
   */
  generate(): Path {
    // What the route may know is asked again for each search: the player's clients can change between two (#396).
    this._knows = undefined;
    this._explored = null;

    if (this.isEndClosed()) {
      return undefined as unknown as Path;
    }

    const end = this.end(),
      movement = this.unit().movement().value(),
      open = new OpenSet(),
      best = new Map<Tile, Node>(),
      done = new Set<Tile>(),
      startNode = this.createNode(this.start());

    open.push(startNode);
    best.set(startNode.tile, startNode);

    while (open.length) {
      const current = open.pop();

      // A tile can be queued again when a cheaper way to it is found; only the
      // first of its entries to come out counts.
      if (done.has(current.tile)) {
        continue;
      }

      if (current.tile === end) {
        return this.createPath(current);
      }

      done.add(current.tile);

      current.tile.getNeighbours().forEach((target: Tile): void => {
        if (done.has(target) || !this.canMoveTo(target, current.tile)) {
          return;
        }

        const candidate = this.createNode(
            target,
            current,
            this.stepCost(current.tile, target, movement)
          ),
          known = best.get(target);

        if (known === undefined || isBefore(candidate, known)) {
          best.set(target, candidate);
          open.push(candidate);
        }
      });
    }

    this._explored = done;

    return undefined as unknown as Path;
  }

  /**
   * After a search that found no route: every tile the unit can stand on along
   * any route from the start, the start included (civ-clone/web-renderer#1133).
   * With nothing moved since, there is no route either to a tile beside none
   * of them, so whoever tries one end after another needn't search for those.
   * `null` before a search, after one that found a route, and where the end
   * could never be stepped onto, which is known without a search.
   */
  explored(): ReadonlySet<Tile> | null {
    return this._explored;
  }
}

export default BasePathFinder;
