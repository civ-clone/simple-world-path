import AIClient from '@civ-clone/core-ai-client/AIClient';
import BasePathFinder from '../BasePathFinder';
import CanEnter from '@civ-clone/core-unit/Rules/CanEnter';
import City from '@civ-clone/core-city/City';
import CityRegistry from '@civ-clone/core-city/CityRegistry';
import Client from '@civ-clone/core-client/Client';
import ClientRegistry from '@civ-clone/core-client/ClientRegistry';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import Impassable from '@civ-clone/core-world-path/Rules/Impassable';
import Path from '@civ-clone/core-world-path/Path';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import PlayerWorldRegistry from '@civ-clone/core-player-world/PlayerWorldRegistry';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import TileImprovementRegistry from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import TransportRegistry from '@civ-clone/core-unit-transport/TransportRegistry';
import UnitImprovementRegistry from '@civ-clone/core-unit-improvement/UnitImprovementRegistry';
import UnitRegistry from '@civ-clone/core-unit/UnitRegistry';
import { Road } from '@civ-clone/library-world/TileImprovements';
import { Warrior } from '@civ-clone/library-unit/Units';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import action from '@civ-clone/civ1-unit/Rules/Unit/action';
import created from '@civ-clone/civ1-unit/Rules/Unit/created';
import { expect } from 'chai';
import moved from '@civ-clone/civ1-unit/Rules/Unit/moved';
import movementCost from '@civ-clone/civ1-unit/Rules/Unit/movementCost';
import routeKnowledge from '../lib/routeKnowledge';
import simpleRLELoader from '@civ-clone/simple-world-generator/tests/lib/simpleRLELoader';
import unitYield from '@civ-clone/civ1-unit/Rules/Unit/yield';
import validateMove from '@civ-clone/civ1-unit/Rules/Unit/validateMove';

// civ-clone/web-renderer#396: a person's route is planned from what they know, so two games that differ only in what
//  is on squares they haven't discovered give them the same route.
describe('routes and what the player knows', () => {
  type Coordinates = [number, number];

  // Two ways from (1, 1) to (7, 1): straight along row 1, whose squares (2, 1) to (6, 1) are `row1`, or round by row 3.
  const twoRoutes = (row1: string) => `10OG${row1}G2OG5OG2O7G10O`,
    direct: Coordinates[] = [1, 2, 3, 4, 5, 6, 7].map((x) => [x, 1]),
    detour: Coordinates[] = [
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
    coordinatesOf = (path: Path | undefined): Coordinates[] | null =>
      path instanceof Path
        ? path.map((tile: Tile): Coordinates => [tile.x(), tile.y()])
        : null;

  type Game = {
    world: World;
    rules: RuleRegistry;
    cities: CityRegistry;
    units: UnitRegistry;
    tileImprovements: TileImprovementRegistry;
    clients: ClientRegistry;
    player: Player;
  };

  // A game with one player, whose client is a person's (`Client`) or a computer player's (`AIClient`), or who has none,
  //  and who has discovered every square but those `hidden`.
  const gameOf = async (
    map: string,
    hidden: Coordinates[],
    client: 'person' | 'computer' | 'none' = 'person'
  ): Promise<Game> => {
    const rules = new RuleRegistry(),
      cities = new CityRegistry(),
      units = new UnitRegistry(),
      tileImprovements = new TileImprovementRegistry(),
      transports = new TransportRegistry(),
      clients = new ClientRegistry(),
      playerWorlds = new PlayerWorldRegistry();

    rules.register(
      ...movementCost(tileImprovements, transports),
      ...action(undefined, cities, rules, tileImprovements, undefined, units),
      ...unitYield(new UnitImprovementRegistry(), rules),
      ...moved(transports, rules),
      ...validateMove(),
      ...created(units),
      ...routeKnowledge(clients, playerWorlds)
    );

    const world = await simpleRLELoader(rules)(map, 5, 9),
      player = new Player(rules),
      playerWorld = new PlayerWorld(player, world, rules);

    playerWorld.register(
      ...world
        .entries()
        .filter(
          (tile: Tile) =>
            !hidden.some(([x, y]) => tile.x() === x && tile.y() === y)
        )
    );
    playerWorlds.register(playerWorld);

    if (client === 'person') {
      clients.register(new Client(player));
    }

    if (client === 'computer') {
      clients.register(new AIClient(player));
    }

    return { world, rules, cities, units, tileImprovements, clients, player };
  };

  const routeIn = (
    { world, rules, cities, units, player }: Game,
    to: Coordinates = [7, 1]
  ): Coordinates[] | null => {
    const start = world.get(1, 1),
      unit = new Warrior(null, player, start, rules);

    units.register(unit);

    return coordinatesOf(
      new BasePathFinder(
        unit,
        start,
        world.get(...to),
        rules,
        cities,
        units
      ).generate()
    );
  };

  const rivalUnitAt = (game: Game, [x, y]: Coordinates): void =>
    game.units.register(
      new Warrior(
        null,
        new Player(game.rules),
        game.world.get(x, y),
        game.rules
      )
    );

  const rivalCityAt = (game: Game, [x, y]: Coordinates): void =>
    game.cities.register(
      new City(
        new Player(game.rules),
        game.world.get(x, y),
        'Rival',
        game.rules
      )
    );

  it('should plan through an undiscovered square another player’s unit is on, as if nobody were there', async () => {
    const empty = await gameOf(twoRoutes('5G'), [[4, 1]]),
      occupied = await gameOf(twoRoutes('5G'), [[4, 1]]);

    rivalUnitAt(occupied, [4, 1]);

    expect(routeIn(occupied)).to.deep.equal(routeIn(empty));
    expect(routeIn(occupied)).to.deep.equal(direct);
  });

  it('should plan through an undiscovered square another player’s city is on, as if nobody were there', async () => {
    const empty = await gameOf(twoRoutes('5G'), [[4, 1]]),
      occupied = await gameOf(twoRoutes('5G'), [[4, 1]]);

    rivalCityAt(occupied, [4, 1]);

    expect(routeIn(occupied)).to.deep.equal(routeIn(empty));
  });

  it('should still go round another player’s unit on a square the player has discovered', async () => {
    const game = await gameOf(twoRoutes('5G'), []);

    rivalUnitAt(game, [4, 1]);

    expect(routeIn(game)).to.deep.equal(detour);
  });

  it('should plan the same route whatever an undiscovered square’s terrain is', async () => {
    const grassland = await gameOf(twoRoutes('5G'), [[4, 1]]),
      ocean = await gameOf(twoRoutes('2GO2G'), [[4, 1]]),
      mountains = await gameOf(twoRoutes('2GM2G'), [[4, 1]]);

    expect(routeIn(ocean)).to.deep.equal(routeIn(grassland));
    expect(routeIn(mountains)).to.deep.equal(routeIn(grassland));
  });

  it('should plan the same route whether or not undiscovered squares have a road', async () => {
    // Row 1 is mountains, which are known, and row 3's way round is undiscovered: with a road along it, or without.
    const hidden = detour.slice(1, -1),
      plain = await gameOf(twoRoutes('5M'), hidden),
      road = await gameOf(twoRoutes('5M'), hidden);

    hidden.forEach(([x, y]) =>
      road.tileImprovements.register(new Road(road.world.get(x, y), road.rules))
    );

    expect(routeIn(road)).to.deep.equal(routeIn(plain));
  });

  it('should plan a route to an undiscovered square whatever it is', async () => {
    // (8, 1) is ocean, which a Warrior can't go to.
    expect(routeIn(await gameOf(twoRoutes('5G'), [[8, 1]]), [8, 1])).to.not
      .null;
    expect(routeIn(await gameOf(twoRoutes('5G'), []), [8, 1])).to.null;
  });

  it('should still plan from the whole map for a computer player', async () => {
    const game = await gameOf(twoRoutes('5G'), [[4, 1]], 'computer');

    rivalUnitAt(game, [4, 1]);

    expect(routeIn(game)).to.deep.equal(detour);
  });

  it('should plan from the whole map for a player nobody is playing yet', async () => {
    const game = await gameOf(twoRoutes('5G'), [[4, 1]], 'none');

    rivalUnitAt(game, [4, 1]);

    expect(routeIn(game)).to.deep.equal(detour);
  });
  it('should ask again for each search what the route may know', async () => {
    const game = await gameOf(twoRoutes('5G'), [[4, 1]], 'none'),
      start = game.world.get(1, 1),
      unit = new Warrior(null, game.player, start, game.rules);

    game.units.register(unit);
    rivalUnitAt(game, [4, 1]);

    const finder = new BasePathFinder(
      unit,
      start,
      game.world.get(7, 1),
      game.rules,
      game.cities,
      game.units
    );

    expect(coordinatesOf(finder.generate())).to.deep.equal(detour);

    game.clients.register(new Client(game.player));

    expect(coordinatesOf(finder.generate())).to.deep.equal(direct);
  });

  // A step from an undiscovered square onto a discovered one still asks everything about the discovered one.
  describe('stepping out of undiscovered squares', () => {
    const at =
      (...squares: Coordinates[]) =>
      (unit: Unit, to: Tile): boolean =>
        squares.some(([x, y]) => to.x() === x && to.y() === y);

    it('should not step onto discovered sea from an undiscovered square', async () => {
      expect(routeIn(await gameOf(twoRoutes('2GO2G'), [[3, 1]]))).to.deep.equal(
        detour
      );
    });

    it('should not step onto another player’s unit on a discovered square from an undiscovered one', async () => {
      const game = await gameOf(twoRoutes('5G'), [[3, 1]]);

      rivalUnitAt(game, [4, 1]);

      expect(routeIn(game)).to.deep.equal(detour);
    });

    it('should go round a discovered square an `Impassable` rule keeps routes off, from an undiscovered one', async () => {
      const game = await gameOf(twoRoutes('5G'), [[3, 1]]);

      game.rules.register(
        new Impassable(
          new Criterion(at([4, 1])),
          new Effect((): boolean => true)
        )
      );

      expect(routeIn(game)).to.deep.equal(detour);
    });

    it('should find no route to a discovered square no unit may enter, past undiscovered ones', async () => {
      const game = await gameOf(twoRoutes('5G'), [
        [6, 1],
        [7, 2],
      ]);

      game.rules.register(
        new CanEnter(
          new Criterion(at([7, 1])),
          new Effect((): boolean => false)
        )
      );

      expect(routeIn(game)).to.null;
    });
  });
});
