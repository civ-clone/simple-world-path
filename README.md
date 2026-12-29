# simple-world-path

A simple A* pathing mechanism to generate paths for `Unit`s between `Tile`s.

Each step a search considers is costed by asking the `MovementCost` rules about a `RouteStep` (`RouteStep.ts`): a
`Move` that no unit is making. A rule that treats a unit moved by hand differently from one following an order can tell
a search's steps by it (civ-clone/web-renderer#1627).

A route never steps onto a square that core-unit's `CanEnter` rules keep the unit off, its end included, so there is no
route to such a square. Unlike another player's unit or city, or a square an `Impassable` rule blocks, the end isn't
exempt. The start isn't asked about, so a unit already on such a square can still be routed off it.

After a search that finds no route, `explored()` gives every tile the unit could stand on along one. So whoever tries
one end after another needn't search again for those beside none of them (civ-clone/web-renderer#1133).
