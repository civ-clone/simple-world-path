import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import Action from '@civ-clone/core-unit/Action';
import BasePathFinder from '../BasePathFinder';
import City from '@civ-clone/core-city/City';
import CityRegistry from '@civ-clone/core-city/CityRegistry';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import ExpectedMovementCost from '@civ-clone/core-world-path/Rules/ExpectedMovementCost';
import CanEnter from '@civ-clone/core-unit/Rules/CanEnter';
import Impassable from '@civ-clone/core-world-path/Rules/Impassable';
import MovementCost from '@civ-clone/core-unit/Rules/MovementCost';
import Path from '@civ-clone/core-world-path/Path';
import PathFinder from '@civ-clone/core-world-path/PathFinder';
import PathFinderRegistry from '@civ-clone/core-world-path/PathFinderRegistry';
import { Move } from '@civ-clone/library-unit/Actions';
import RouteStep from '../RouteStep';
import Player from '@civ-clone/core-player/Player';
import TileImprovementRegistry from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import TransportRegistry from '@civ-clone/core-unit-transport/TransportRegistry';
import UnitImprovementRegistry from '@civ-clone/core-unit-improvement/UnitImprovementRegistry';
import UnitRegistry from '@civ-clone/core-unit/UnitRegistry';
import { Railroad, Road } from '@civ-clone/library-world/TileImprovements';
import { Bomber, Tank, Warrior } from '@civ-clone/library-unit/Units';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import action from '@civ-clone/civ1-unit/Rules/Unit/action';
import created from '@civ-clone/civ1-unit/Rules/Unit/created';
import { expect } from 'chai';
import moved from '@civ-clone/civ1-unit/Rules/Unit/moved';
import movementCost from '@civ-clone/civ1-unit/Rules/Unit/movementCost';
import { Seen } from '@civ-clone/base-unit-seen/Rules/Seen';
import simpleRLELoader from '@civ-clone/simple-world-generator/tests/lib/simpleRLELoader';
import unitYield from '@civ-clone/civ1-unit/Rules/Unit/yield';
import validateMove from '@civ-clone/civ1-unit/Rules/Unit/validateMove';

describe('BasePathFinder', () => {
  const ruleRegistry = new RuleRegistry(),
    cityRegistry = new CityRegistry(),
    unitRegistry = new UnitRegistry(),
    tileImprovementRegistry = new TileImprovementRegistry(),
    transportRegistry = new TransportRegistry(),
    unitImprovementRegistry = new UnitImprovementRegistry(),
    simpleWorldLoader = simpleRLELoader(ruleRegistry);

  ruleRegistry.register(
    ...movementCost(tileImprovementRegistry, transportRegistry),
    ...action(
      undefined,
      cityRegistry,
      ruleRegistry,
      tileImprovementRegistry,
      undefined,
      unitRegistry
    ),
    ...unitYield(unitImprovementRegistry, ruleRegistry),
    ...moved(transportRegistry, ruleRegistry),
    ...validateMove(),
    ...created(unitRegistry)
  );

  it('should return the shortest path length for neighbouring tiles', async () => {
    const world = await simpleWorldLoader('100Gd', 10, 10),
      player = new Player(ruleRegistry),
      startTile = world.get(3, 3),
      targetTile = world.get(4, 4),
      unit = new Warrior(null, player, startTile, ruleRegistry);

    const pathFinder = new BasePathFinder(unit, startTile, targetTile),
      path = pathFinder.generate();

    expect(path instanceof Path).to.true;
    expect(path.length).to.equal(2);
  });

  // civ-clone/web-renderer#1627: a rule that costs a move by hand differently has to be able to tell a search's steps.
  it('should ask what each step costs as a `RouteStep`, a `Move` nobody is making', async () => {
    const rules = new RuleRegistry(),
      asked: Action[] = [];

    rules.register(
      new MovementCost(
        new Effect((unit: Unit, action: Action): number => {
          asked.push(action);

          return 1;
        })
      )
    );

    const world = await simpleRLELoader(rules)('100Gd', 10, 10),
      unit = new Warrior(null, new Player(rules), world.get(3, 3), rules),
      path = new BasePathFinder(
        unit,
        world.get(3, 3),
        world.get(5, 3),
        rules,
        new CityRegistry(),
        new UnitRegistry()
      ).generate();

    expect(path.length).to.equal(3);
    expect(asked.length).to.be.greaterThan(0);
    expect(asked.every((action) => action instanceof RouteStep)).to.true;
    expect(asked.every((action) => action instanceof Move)).to.true;
    expect(asked.some((action) => action.from() === unit.tile())).to.true;
    // Numbered as a `Move`, as a search's steps were before, so a game's ids are what they were.
    expect(asked.every((action) => /^Move-/.test(action.id()))).to.true;
  });

  it('should find a valid path avoiding water', async () => {
    const world = await simpleWorldLoader(
        '11O8G10OG2O5G2OGOG5OGOGOG2OG2OGOGOGOGOGOGOGOGOG3OGOGOG2O3G2OGOG7OG2O7GO',
        11,
        10
      ),
      player = new Player(ruleRegistry),
      startTile = world.get(1, 1),
      targetTile = world.get(5, 6),
      unit = new Warrior(null, player, startTile, ruleRegistry);

    const pathFinder = new BasePathFinder(unit, startTile, targetTile),
      path = pathFinder.generate();

    expect(path instanceof Path).to.true;
    expect(path.length).to.equal(45);
  });

  it('should correctly yield no path when applicable', async () => {
    const world = await simpleWorldLoader('5OG9OG', 4, 4),
      player = new Player(ruleRegistry),
      startTile = world.get(1, 1),
      targetTile = world.get(3, 3),
      unit = new Warrior(null, player, startTile, ruleRegistry);

    const pathFinder = new BasePathFinder(unit, startTile, targetTile),
      path = pathFinder.generate();

    expect(path).to.undefined;
  });

  // Two routes from (1, 1) to (7, 1), with ocean around and between them:
  //
  //   OOOOOOOOO
  //   OG?????GO   the direct route: six steps across `row1`
  //   OGOOOOOGO
  //   OGGGGGGGO   the detour: eight steps, (1, 2) and (7, 2) join it on
  //   OOOOOOOOO
  const twoRoutes = (row1: string): Promise<World> =>
      simpleWorldLoader(`10OG${row1}G2OG5OG2O7G10O`, 5, 9),
    detour: [number, number][] = [
      [1, 1],
      [1, 2],
      [2, 3],
      [3, 3],
      [4, 3],
      [5, 3],
      [6, 3],
      [7, 2],
      [7, 1],
    ],
    direct: [number, number][] = [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
      [6, 1],
      [7, 1],
    ],
    build = (
      world: World,
      Improvement: typeof Road | typeof Railroad,
      coordinates: [number, number][]
    ): void =>
      coordinates.forEach(([x, y]) =>
        tileImprovementRegistry.register(
          new Improvement(world.get(x, y), ruleRegistry)
        )
      ),
    route = (
      world: World,
      UnitType: typeof Warrior | typeof Tank = Warrior
    ): Path => {
      const player = new Player(ruleRegistry),
        start = world.get(1, 1),
        unit = new UnitType(null, player, start, ruleRegistry);

      return new BasePathFinder(
        unit,
        start,
        world.get(7, 1),
        ruleRegistry
      ).generate();
    },
    coordinatesOf = (path: Path): [number, number][] =>
      path.map((tile: Tile): [number, number] => [tile.x(), tile.y()]);

  it('should take a longer road over a shorter route across mountains', async () => {
    const world = await twoRoutes('5M');

    build(world, Road, detour);

    const path = route(world, Tank);

    expect(coordinatesOf(path)).to.deep.equal(detour);
    expect(path.movementCost()).to.be.closeTo(8 / 3, 1e-9);
  });

  it('should take a longer railroad over a shorter road', async () => {
    const world = await twoRoutes('5G');

    build(world, Road, direct);
    // A Railroad is laid over a Road, and runs only where both are (civ-clone/web-renderer#1029).
    build(world, Road, detour);
    build(world, Railroad, detour);

    const path = route(world, Tank);

    expect(coordinatesOf(path)).to.deep.equal(detour);
    expect(path.movementCost()).to.equal(0);
  });

  // civ-clone/web-renderer#2290: what walks a route found here prices its steps the same way.
  it('should say what each step of a route costs in moves', async () => {
    const world = await twoRoutes('5M');

    build(world, Road, detour);

    const unit = new Tank(
        null,
        new Player(ruleRegistry),
        world.get(1, 1),
        ruleRegistry
      ),
      pathFinder = new BasePathFinder(
        unit,
        world.get(1, 1),
        world.get(7, 1),
        ruleRegistry
      ),
      path = pathFinder.generate(),
      tiles = path.entries(),
      costs = tiles
        .slice(1)
        .map((tile: Tile, index: number): number =>
          pathFinder.stepMovementCost(tiles[index], tile)
        );

    expect(costs.reduce((total, cost) => total + cost, 0)).to.be.closeTo(
      path.movementCost(),
      1e-9
    );
    expect(
      pathFinder.stepMovementCost(world.get(1, 1), world.get(2, 1))
    ).to.equal(3);
  });

  it('should take the fewest steps when routes cost the same', async () => {
    const world = await twoRoutes('5G');

    build(world, Road, [...direct, ...detour]);
    build(world, Railroad, [...direct, ...detour]);

    expect(coordinatesOf(route(world, Tank))).to.deep.equal(direct);
  });

  describe('Impassable', () => {
    // Blocks the tiles at `blocked`, for as long as `test` runs.
    const withImpassable = async (
      blocked: [number, number][],
      test: () => Promise<void>
    ): Promise<void> => {
      const rule = new Impassable(
        new Criterion((unit: Unit, to: Tile): boolean =>
          blocked.some(([x, y]) => to.x() === x && to.y() === y)
        ),
        new Effect((): boolean => true)
      );

      ruleRegistry.register(rule);

      try {
        await test();
      } finally {
        ruleRegistry.unregister(rule);
      }
    };

    it('should go round a tile an `Impassable` rule blocks', () =>
      withImpassable([[4, 1]], async () => {
        const world = await twoRoutes('5G');

        expect(coordinatesOf(route(world))).to.deep.equal(detour);
      }));

    it('should still end on a blocked tile', () =>
      withImpassable([[7, 1]], async () => {
        const world = await twoRoutes('5G');

        expect(coordinatesOf(route(world))).to.deep.equal(direct);
      }));
  });

  describe('CanEnter', () => {
    // Keeps every unit off the tiles at `blocked`, for as long as `test` runs.
    const withCanEnter = async (
      blocked: [number, number][],
      test: () => Promise<void>
    ): Promise<void> => {
      const rule = new CanEnter(
        new Criterion((unit: Unit, to: Tile): boolean =>
          blocked.some(([x, y]) => to.x() === x && to.y() === y)
        ),
        new Effect((): boolean => false)
      );

      ruleRegistry.register(rule);

      try {
        await test();
      } finally {
        ruleRegistry.unregister(rule);
      }
    };

    it('should go round a tile a `CanEnter` rule refuses', () =>
      withCanEnter([[4, 1]], async () => {
        const world = await twoRoutes('5G');

        expect(coordinatesOf(route(world))).to.deep.equal(detour);
      }));

    it('should find no route to a tile a `CanEnter` rule refuses', () =>
      withCanEnter([[7, 1]], async () => {
        const world = await twoRoutes('5G');

        expect(route(world)).to.undefined;
      }));

    it('should still lead a unit off a tile a `CanEnter` rule refuses', () =>
      withCanEnter([[1, 1]], async () => {
        const world = await twoRoutes('5G');

        expect(coordinatesOf(route(world))).to.deep.equal(direct);
      }));
  });

  it('should take the fewest steps when road costs add up to the same total', async () => {
    // From (1, 1) to (3, 1): two steps across grassland (cost 2), or six steps
    // round a loop of road (6 × 1/3, also 2). In floating point those six
    // thirds sum to 1.9999999999999998, which must not win on that alone.
    //
    //   OOOOO
    //   OGGGO
    //   OGOGO
    //   OGOGO
    //   OGGGO
    //   OOOOO
    const world = await simpleWorldLoader('6O3G2OGOG2OGOG2O3G6O', 6, 5),
      loop: [number, number][] = [
        [1, 1],
        [1, 2],
        [1, 3],
        [2, 4],
        [3, 3],
        [3, 2],
        [3, 1],
      ];

    build(world, Road, loop);

    const player = new Player(ruleRegistry),
      start = world.get(1, 1),
      unit = new Tank(null, player, start, ruleRegistry),
      path = new BasePathFinder(
        unit,
        start,
        world.get(3, 1),
        ruleRegistry
      ).generate();

    expect(coordinatesOf(path)).to.deep.equal([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
    expect(path.movementCost()).to.equal(2);
  });

  it('should cross hills directly with a unit that has one move per turn', async () => {
    // Entering hills takes a one-move unit's whole turn, just as grassland does.
    const world = await twoRoutes('5H'),
      path = route(world, Warrior);

    expect(coordinatesOf(path)).to.deep.equal(direct);
    expect(path.movementCost()).to.equal(6);
  });

  it('should go around hills with a unit that has three moves per turn', async () => {
    const world = await twoRoutes('5H'),
      path = route(world, Tank);

    expect(coordinatesOf(path)).to.deep.equal(detour);
    expect(path.movementCost()).to.equal(8);
  });
  it('should ask what a step the unit cannot afford is worth, and route by the answer', async () => {
    // Priced as civ1-unit does: a Warrior gets into mountains 2 times in 3, so
    // each is worth 1.5, and five of them cost more than the eight-step detour.
    const asked: [number, number][] = [],
      rule = new ExpectedMovementCost(
        new Criterion((): boolean => true),
        new Effect(
          (unit: Unit, movementCost: number, movement: number): number => {
            asked.push([movementCost, movement]);

            return Math.max(movement, movementCost * 0.5);
          }
        )
      );

    ruleRegistry.register(rule);

    try {
      const world = await twoRoutes('5M'),
        path = route(world, Warrior);

      expect(coordinatesOf(path)).to.deep.equal(detour);
      expect(path.movementCost()).to.equal(8);
      // Only for the mountains: grassland is within a Warrior's turn.
      expect(asked.length).to.be.greaterThan(0);
      asked.forEach((call) => expect(call).to.deep.equal([3, 1]));
    } finally {
      ruleRegistry.unregister(rule);
    }
  });

  it('should count a step the unit cannot afford as one turn when no rule prices it', async () => {
    const world = await twoRoutes('5M'),
      path = route(world, Warrior);

    expect(coordinatesOf(path)).to.deep.equal(direct);
    expect(path.movementCost()).to.equal(6);
  });

  it('should run the MovementCost rules once for each step it considers', async () => {
    // A tile's neighbours are costed when it is expanded, and it is expanded once, so a step is never costed twice in
    // one search and there is nothing for a cache of step costs to save (civ-clone/web-renderer#307).
    const costed = new Map<string, number>(),
      rule = new MovementCost(
        new Criterion((unit: Unit, action: Action): boolean => {
          const step = `${action.from().x()},${action.from().y()}>${action
            .to()
            .x()},${action.to().y()}`;

          costed.set(step, (costed.get(step) ?? 0) + 1);

          return false;
        })
      );

    ruleRegistry.register(rule);

    try {
      const world = await simpleWorldLoader('100G', 10, 10),
        start = world.get(2, 2),
        path = new BasePathFinder(
          new Warrior(null, new Player(ruleRegistry), start, ruleRegistry),
          start,
          world.get(6, 6),
          ruleRegistry
        ).generate();

      expect(path.length).to.equal(5);
      expect(costed.size).to.be.greaterThan(path.length);
      costed.forEach((times: number, step: string) =>
        expect([step, times]).to.deep.equal([step, 1])
      );
    } finally {
      ruleRegistry.unregister(rule);
    }
  });

  // civ-clone/web-renderer#2292
  it('should give up at once on a tile the unit can never enter', async () => {
    let costed = 0;

    const cost = new MovementCost(
        new Criterion((): boolean => {
          costed++;

          return false;
        })
      ),
      refused = new CanEnter(
        new Criterion((unit: Unit, to: Tile): boolean => to.x() === 7),
        new Effect((): boolean => false)
      ),
      world = await twoRoutes('5G'),
      start = world.get(1, 1),
      unit = new Warrior(null, new Player(ruleRegistry), start, ruleRegistry),
      routeTo = (end: Tile): Path =>
        new BasePathFinder(unit, start, end, ruleRegistry).generate();

    ruleRegistry.register(cost, refused);

    try {
      // The sea.
      expect(routeTo(world.get(4, 2))).to.undefined;
      expect(costed).to.equal(0);

      // Land a `CanEnter` rule keeps every unit off.
      expect(routeTo(world.get(7, 1))).to.undefined;
      expect(costed).to.equal(0);

      // Where it is already, whatever it is.
      ruleRegistry.unregister(refused);
      ruleRegistry.register(new CanEnter(new Effect((): boolean => false)));

      expect(coordinatesOf(routeTo(start))).to.deep.equal([[1, 1]]);
    } finally {
      ruleRegistry.unregister(cost, ...ruleRegistry.get(CanEnter));
    }
  });

  describe('another player on the way', () => {
    // A route through another player's unit or city stops there, because there is no `Move` onto it, so it goes around
    // them (civ-clone/web-renderer#357).
    const routeWith = async (
      place: (world: World, units: UnitRegistry, cities: CityRegistry) => void
    ): Promise<[number, number][]> => {
      const world = await twoRoutes('5G'),
        cities = new CityRegistry(),
        units = new UnitRegistry(),
        start = world.get(1, 1),
        unit = new Warrior(null, new Player(ruleRegistry), start, ruleRegistry);

      units.register(unit);

      place(world, units, cities);

      return coordinatesOf(
        new BasePathFinder(
          unit,
          start,
          world.get(7, 1),
          ruleRegistry,
          cities,
          units
        ).generate()
      );
    };

    it('should go around another player’s unit', async () => {
      const path = await routeWith((world, units) =>
        units.register(
          new Warrior(
            null,
            new Player(ruleRegistry),
            world.get(4, 1),
            ruleRegistry
          )
        )
      );

      expect(path).to.deep.equal(detour);
    });

    it('should go past one the rules hide from the player, which a detour would give away', async () => {
      const owner = new Player(ruleRegistry),
        // Only to somebody who has found it.
        hidden = (found: boolean) =>
          new Seen(
            new Criterion((unit: Unit) => unit.player() === owner),
            new Effect(() => found)
          ),
        routeWhen = async (found: boolean) => {
          const rule = hidden(found);

          ruleRegistry.register(rule);

          try {
            return await routeWith((world, units) =>
              units.register(
                new Warrior(null, owner, world.get(4, 1), ruleRegistry)
              )
            );
          } finally {
            ruleRegistry.unregister(rule);
          }
        };

      expect(await routeWhen(true)).to.deep.equal(detour);
      expect(await routeWhen(false)).to.not.deep.equal(detour);
    });

    it('should go around another player’s city', async () => {
      const path = await routeWith((world, units, cities) =>
        cities.register(
          new City(
            new Player(ruleRegistry),
            world.get(4, 1),
            'Rival',
            ruleRegistry
          )
        )
      );

      expect(path).to.deep.equal(detour);
    });

    // Aircraft can fly over any terrain, so they skip the terrain check: the check for other players has to apply to
    // them too, as it was a Bomber that crashed. From (2, 1) to (6, 1) the straight line, through (4, 1), is the
    // shortest way (the world wraps, but the other way round is longer).
    it('should fly an aircraft around another player’s city', async () => {
      const world = await twoRoutes('5G'),
        cities = new CityRegistry(),
        start = world.get(2, 1),
        bomber = new Bomber(
          null,
          new Player(ruleRegistry),
          start,
          ruleRegistry
        ),
        route = (): [number, number][] =>
          coordinatesOf(
            new BasePathFinder(
              bomber,
              start,
              world.get(6, 1),
              ruleRegistry,
              cities,
              new UnitRegistry()
            ).generate()
          );

      expect(route()).to.deep.include([4, 1]);

      cities.register(
        new City(
          new Player(ruleRegistry),
          world.get(4, 1),
          'Rival',
          ruleRegistry
        )
      );

      const path = route();

      expect(path).to.not.deep.include([4, 1]);
      expect(path[path.length - 1]).to.deep.equal([6, 1]);
    });

    it('should go through its own player’s units', async () => {
      const path = await routeWith((world, units) => {
        const [unit] = units.entries();

        units.register(
          new Warrior(null, unit.player(), world.get(4, 1), ruleRegistry)
        );
      });

      expect(path).to.deep.equal(direct);
    });

    it('should still lead to another player’s unit or city at the destination', async () => {
      const path = await routeWith((world, units, cities) => {
        const rival = new Player(ruleRegistry);

        cities.register(
          new City(rival, world.get(7, 1), 'Rival', ruleRegistry)
        );
        units.register(new Warrior(null, rival, world.get(7, 1), ruleRegistry));
      });

      expect(path).to.deep.equal(direct);
    });
  });

  // What a failed search covered, so that whoever is choosing between destinations needn't search for each.
  describe('explored', () => {
    // Grass and sea, some of it held by a rival and some impassable, drawn afresh for each seed.
    const drawn = async (seed: number) => {
      let state = seed;

      const random = (): number => {
          state = (state * 48271) % 2147483647;

          return state / 2147483647;
        },
        rules = new RuleRegistry(),
        rle = Array.from({ length: 100 }, () =>
          random() < 0.25 ? '1O' : '1G'
        ).join(''),
        world = await simpleRLELoader(rules)(rle, 10, 10),
        units = new UnitRegistry(),
        player = new Player(rules),
        rival = new Player(rules),
        closed = new Set<Tile>(),
        start = world.entries().find((tile) => tile.isLand())!,
        unit = new Warrior(null, player, start, rules);

      world.entries().forEach((tile: Tile): void => {
        if (tile === start || !tile.isLand()) {
          return;
        }

        const roll = random();

        if (roll < 0.25) {
          units.register(new Warrior(null, rival, tile, rules));
        } else if (roll < 0.35) {
          closed.add(tile);
        }
      });

      rules.register(
        new Impassable(
          new Criterion((unit: Unit, tile: Tile): boolean => closed.has(tile)),
          new Effect((): boolean => true)
        )
      );

      return {
        world,
        search: (end: Tile): [Path, ReadonlySet<Tile> | null] => {
          const finder = new BasePathFinder(
            unit,
            start,
            end,
            rules,
            new CityRegistry(),
            units
          );

          return [finder.generate(), finder.explored()];
        },
      };
    };

    it('should say after a search that failed exactly where another could end: on one of its tiles, or beside one', async () => {
      let failed = 0,
        found = 0;

      for (let seed = 1; seed <= 100; seed++) {
        const { search, world } = await drawn(seed),
          land = world.entries().filter((tile) => tile.isLand()),
          searches = land.map((tile) => search(tile)),
          explored = searches.find(([, explored]) => explored !== null)?.[1];

        if (!explored) {
          continue;
        }

        land.forEach((tile: Tile, i: number): void => {
          const near =
            explored.has(tile) ||
            tile.getNeighbours().some((from) => explored.has(from));

          near ? found++ : failed++;

          expect(
            searches[i][0] !== undefined,
            `${seed}: ${tile.id()}`
          ).to.equal(near);
        });
      }

      expect(failed).to.be.greaterThan(100);
      expect(found).to.be.greaterThan(100);
    });

    it('should be passed on by `Path.search` when every path finder says, all of it together', async () => {
      const world = await simpleWorldLoader('2G2O2G2O2G', 1, 10),
        unit = new Warrior(
          null,
          new Player(ruleRegistry),
          world.get(0, 0),
          ruleRegistry
        ),
        far = world.get(5, 0),
        search = (...finders: (typeof PathFinder)[]) => {
          const registry = new PathFinderRegistry();

          registry.register(...finders);

          return Path.search(unit, unit.tile(), far, registry);
        };

      // Says one tile more than `BasePathFinder` does.
      class Further extends BasePathFinder {
        explored(): ReadonlySet<Tile> | null {
          return new Set([world.get(4, 0)]);
        }
      }

      class Silent extends BasePathFinder {
        explored(): null {
          return null;
        }
      }

      const { path, explored } = search(BasePathFinder);

      expect(path).to.equal(undefined);
      expect(explored!.has(world.get(1, 0))).to.equal(true);
      expect(explored!.has(world.get(4, 0))).to.equal(false);

      const both = search(BasePathFinder, Further).explored!;

      expect(both.has(world.get(1, 0)) && both.has(world.get(4, 0))).to.equal(
        true
      );
      expect(search(BasePathFinder, Silent).explored).to.equal(null);
      expect(search().explored).to.equal(null);
    });

    it('should say nothing after a search that found a route', async () => {
      const { search, world } = await drawn(1),
        start = world.entries().find((tile) => tile.isLand())!;

      expect(search(start)[0]).to.be.instanceof(Path);
      expect(search(start)[1]).to.equal(null);
    });
  });
});
