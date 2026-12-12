"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.routeKnowledge = void 0;
const AIClient_1 = require("@civ-clone/core-ai-client/AIClient");
const Criterion_1 = require("@civ-clone/core-rule/Criterion");
const Effect_1 = require("@civ-clone/core-rule/Effect");
const RouteKnowledge_1 = require("../Rules/RouteKnowledge");
/**
 * A person's routes are planned from the squares they have discovered, and nothing else, so a route never gives away
 *  what is on a square they haven't seen (civ-clone/web-renderer#396). A discovered square counts in full, its units and
 *  city as they are now, as the player is shown it.
 *
 * A person's player is one with clients, none of them a computer player's (as `base-difficulty`'s `isHuman`). Computer
 *  players' routes know the whole map, as they always have.
 */
const routeKnowledge = (clientRegistry, playerWorldRegistry) => [
    new RouteKnowledge_1.default('simple-world-path:route-knowledge/discovered', new Criterion_1.default((unit) => {
        const clients = clientRegistry.getBy('player', unit.player());
        return (clients.length > 0 &&
            clients.every((client) => !(client instanceof AIClient_1.default)));
    }), 
    // A player has one `PlayerWorld` from when the world is built or the player is added (the rule sets' `World/built`
    //  rules, `base-player`'s `addPlayer`); before then there is no route to plan.
    new Criterion_1.default((unit) => playerWorldRegistry.getBy('player', unit.player()).length === 1), new Effect_1.default((unit) => {
        const playerWorld = playerWorldRegistry.getByPlayer(unit.player());
        return (tile) => playerWorld.includes(tile);
    })),
];
exports.routeKnowledge = routeKnowledge;
exports.default = exports.routeKnowledge;
//# sourceMappingURL=routeKnowledge.js.map