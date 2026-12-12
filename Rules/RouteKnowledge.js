"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouteKnowledge = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
/**
 * Which squares a route for `unit` may be planned from: a path finder asks once for each search, and plans as though it
 *  knew nothing of a square the answer says `false` for (civ-clone/web-renderer#396). With no answer, it knows the whole
 *  map.
 */
class RouteKnowledge extends Rule_1.default {
}
exports.RouteKnowledge = RouteKnowledge;
exports.default = RouteKnowledge;
//# sourceMappingURL=RouteKnowledge.js.map