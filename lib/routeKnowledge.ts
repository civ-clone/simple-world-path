import AIClient from '@civ-clone/core-ai-client/AIClient';
import { ClientRegistry } from '@civ-clone/core-client/ClientRegistry';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import { PlayerWorldRegistry } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import RouteKnowledge from '../Rules/RouteKnowledge';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';

/**
 * A person's routes are planned from the squares they have discovered, and nothing else, so a route never gives away
 *  what is on a square they haven't seen (civ-clone/web-renderer#396). A discovered square counts in full, its units and
 *  city as they are now, as the player is shown it.
 *
 * A person's player is one with clients, none of them a computer player's (as `base-difficulty`'s `isHuman`). Computer
 *  players' routes know the whole map, as they always have.
 */
export const routeKnowledge = (
  clientRegistry: ClientRegistry,
  playerWorldRegistry: PlayerWorldRegistry
): RouteKnowledge[] => [
  new RouteKnowledge(
    'simple-world-path:route-knowledge/discovered',
    new Criterion((unit: Unit): boolean => {
      const clients = clientRegistry.getBy('player', unit.player());

      return (
        clients.length > 0 &&
        clients.every((client) => !(client instanceof AIClient))
      );
    }),
    // A player has one `PlayerWorld` from when the world is built or the player is added (the rule sets' `World/built`
    //  rules, `base-player`'s `addPlayer`); before then there is no route to plan.
    new Criterion(
      (unit: Unit): boolean =>
        playerWorldRegistry.getBy('player', unit.player()).length === 1
    ),
    new Effect((unit: Unit): ((tile: Tile) => boolean) => {
      const playerWorld = playerWorldRegistry.getByPlayer(unit.player());

      return (tile: Tile): boolean => playerWorld.includes(tile);
    })
  ),
];

export default routeKnowledge;
