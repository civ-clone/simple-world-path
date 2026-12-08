"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouteStep = void 0;
const Actions_1 = require("@civ-clone/library-unit/Actions");
/**
 * A step of a route being searched for: the `Move` a path finder asks the `MovementCost` rules about, which no unit is
 * making. A rule that treats a unit moved by hand differently from one following an order (Civ1's railroad, which is
 * free only by hand, civ-clone/web-renderer#1627) can tell the two apart by it, as a route is only ever followed under
 * an order or by a unit left to itself (exploring, automated).
 */
class RouteStep extends Actions_1.Move {
}
exports.RouteStep = RouteStep;
// Numbered as the `Move`s a search made before there was this class, so its ids, and those of the moves made after
//  it, are what they were (`core-data-object` counts ids by this name).
RouteStep.type = 'Move';
exports.default = RouteStep;
//# sourceMappingURL=RouteStep.js.map