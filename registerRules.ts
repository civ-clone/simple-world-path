import { Game, defaultGame } from '@civ-clone/core-game';
import routeKnowledge from './lib/routeKnowledge';

export const register = (game: Game): void =>
  game.rules.register(...routeKnowledge(game.clients, game.playerWorlds));

// The plugin loader imports each package for this side effect.
register(defaultGame);

export default register;
