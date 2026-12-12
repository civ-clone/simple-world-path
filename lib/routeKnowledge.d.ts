import { ClientRegistry } from '@civ-clone/core-client/ClientRegistry';
import { PlayerWorldRegistry } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import RouteKnowledge from '../Rules/RouteKnowledge';
/**
 * A person's routes are planned from the squares they have discovered, and nothing else, so a route never gives away
 *  what is on a square they haven't seen (civ-clone/web-renderer#396). A discovered square counts in full, its units and
 *  city as they are now, as the player is shown it.
 *
 * A person's player is one with clients, none of them a computer player's (as `base-difficulty`'s `isHuman`). Computer
 *  players' routes know the whole map, as they always have.
 */
export declare const routeKnowledge: (
  clientRegistry: ClientRegistry,
  playerWorldRegistry: PlayerWorldRegistry
) => RouteKnowledge[];
export default routeKnowledge;
