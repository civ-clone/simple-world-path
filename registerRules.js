"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = void 0;
const core_game_1 = require("@civ-clone/core-game");
const routeKnowledge_1 = require("./lib/routeKnowledge");
const register = (game) => game.rules.register(...(0, routeKnowledge_1.default)(game.clients, game.playerWorlds));
exports.register = register;
// The plugin loader imports each package for this side effect.
(0, exports.register)(core_game_1.defaultGame);
exports.default = exports.register;
//# sourceMappingURL=registerRules.js.map