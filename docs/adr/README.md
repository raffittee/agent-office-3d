# Architecture decision records

Short records of decisions that are expensive to reverse: context, decision, consequences. Number them in order and
never renumber. Supersede an ADR with a new one instead of rewriting it.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-stack.md) | Stack and repository layout | accepted |
| [0002](0002-event-protocol.md) | Provider-neutral event protocol | accepted |
| [0003](0003-renderer-and-camera.md) | Renderer, camera and cutaway | accepted |
| [0004](0004-assets.md) | Asset sources and pipeline | accepted |
| [0005](0005-interim-character.md) | Interim character model and a model-agnostic rig | accepted; superseded in part by [0008](0008-human-characters.md) |
| [0006](0006-otlp.md) | No OTLP receiver in v1 | accepted |
| [0007](0007-desktop-app.md) | The desktop app is an Electron shell in its own package | accepted |
| [0008](0008-human-characters.md) | Human characters from the Quaternius packs | accepted |
| [0009](0009-rendering-tiers-and-light.md) | Rendering tiers, tone mapping and day/night light | accepted |
| [0010](0010-boss-actor-and-commands.md) | The Boss is a sim actor outside `sim.chars`, steered by commands | accepted |
| [0011](0011-interaction-layer.md) | The interaction layer: picking, one input router, the anchored card and walk mode | accepted |
| [0012](0012-visitors-non-goals.md) | Visitors: the seams v0.2 builds and the non-goals | accepted |
