# simple-world-path

A simple A* pathing mechanism to generate paths for `Unit`s between `Tile`s.

Each step a search considers is costed by asking the `MovementCost` rules about a `RouteStep` (`RouteStep.ts`): a
`Move` that no unit is making. A rule that treats a unit moved by hand differently from one following an order can tell
a search's steps by it (civ-clone/web-renderer#1627).
