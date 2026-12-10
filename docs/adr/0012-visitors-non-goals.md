# ADR 0012: Visitors, and what v0.2 deliberately does not build

- **Status:** accepted
- **Date:** 2026-12-09
- **Spec:** [virtual world v2 design](../superpowers/specs/2026-12-09-virtual-world-v2-design.md), Goal 7 and R9;
  [the overview](../overview/2026-12-09-virtual-world-v2-overview.md) ("Data")

## Context

Agent Office is an owner-only view of the owner's own machine. The server binds to `127.0.0.1`, the edge guard refuses
foreign hosts and origins, and every browser that connects is the owner's. So the snapshot is a firehose by design: it
carries project paths, session ids, account emails and plan usage, prompts' replies, commands and permission requests,
and nobody is filtered out.

v2 adds the owner as a character (the Boss), and the owner has asked where this goes next: someone else walking into
the office (a visitor, a teammate, a stream audience). That is a different product. It changes who the data is for.
It is not a feature of v0.2, but a few cheap decisions now keep the door open and cost almost nothing.

## Decision

v0.2 builds **only the seams**. None of them changes what the server sends or who may connect:

1. **An actor kind in the sim.** `sim.chars` holds agents; the Boss is a separate actor held outside it
   ([ADR 0010](0010-boss-actor-and-commands.md)), so a third kind (a visitor) has an obvious place that agent counts,
   lists, the widget and the snapshot never see.
2. **`PlayerCommand` and one `dispatch`.** Everything a person can ask of an actor (`go`, `visit`, `return`,
   `walk-mode`) is a plain command applied by a pure function. A visitor's input would be the same commands, from
   another source, subject to another trust level.
3. **`profile.json` on the server** (`<dataDir>/profile.json`, `GET`/`PUT /api/profile`). The owner's name and look
   live next to the data, not in a browser, and `ownerId` is a random UUID, never an email. A visitor would get a
   profile of their own the same way.
4. **A classification of every snapshot field** (`shared/classification.ts`, tested in
   `shared/classification.test.ts`). Each field of `OfficeSnapshot` and its nested interfaces has exactly one class:
   `structure`, `opt-in`, `sensitive-content`, `paths-identity` or `control`. A new field without a class fails the
   typecheck (`satisfies Record<keyof X, FieldClass>`), and a walk over a populated demo snapshot fails on any key a
   table does not list. The classes record the decision; nothing filters on them yet.
5. **Two privacy settings for the owner**, in Settings → Privacy: **Hide project names** (room names and paths are drawn
   as "Room N" everywhere a room is shown; display only, no sim behavior, key or id changes) and **Reset local data**
   (clears this browser's `agent-office*` localStorage keys; the server's `profile.json` is untouched). The room
   plaques of v2 put project names on screen in a way the sidebar never did, which is why the toggle ships with them.

## Non-goals

- **No non-loopback bind and no auth.** Binding wider than `127.0.0.1` stays unsupported. Nothing in v0.2 lets anyone
  but the owner connect, and there is no login, token or share link.
- **No visitor avatars.** No second human-looking actor, no presence, no chat.
- **No projection function.** There is no `project(snapshot, audience)`. The classes name what a projection would
  have to drop or keep; writing it, with the id remapping, is future work.
- **No seeded sim randomness.** A shared office would need every client to simulate the same wandering. The sim still
  uses its own random sources, and the clients are free to disagree about who walks to the coffee machine.
- **No networking.** No new endpoint, no websocket, no hosted relay, and no contact with any outside service.
- **No approval history.** Nothing is persisted about what the owner approved or denied.

## Consequences

- The classification is the checklist for the future: adding a field to the protocol now forces a decision about who
  may see it. Where a field was a judgment call (an id that embeds the account and session; a tool name that can name an
  integration; the room banner text that can name a repo), the table says so in a comment.
- The classes are coarse on purpose. A container key (for example `agents[].activity`) takes the class of what it
  mostly carries and the children are classified one by one; a projection has to descend into the children.
- Hide project names hides room names and paths, and replaces them in notices, tooltips and the file paths in a
  command's detail. It does not hide titles, prompts, activity text or task titles, so it is not a redaction tool for
  screen sharing. The Settings page says so.
- Room placeholders come from the room's `slot`, which the server assigns in arrival order and keeps while the room
  exists. After a server restart the order of arrival can differ, so "Room 2" may be another project than before.

## What a future visitor feature must decide first

1. **The trust model.** Who may connect (a share link, an invitation, an account), over what transport, and what the
   owner can revoke. Today the only defense is the loopback bind.
2. **The audience projection.** Which classes each audience sees (`structure` for everyone; `opt-in` by the owner's
   choice; `sensitive-content`, `paths-identity` and `control` never, by default), where the function lives (the server,
   so a hostile client cannot ask for more), and how it is tested (the classification test is the start: every field must
   come out of the projection either kept or dropped on purpose).
3. **Id remapping.** Agent, session, room and activity ids embed the account slug, the session id and the project path.
   A visitor view must replace every id with a stable opaque one, and map the visitor's commands back.
4. **Authority over the sim.** One simulation on the server or one per client; whether a visitor's actor can touch
   spots, machines and elevators the agents use (the Boss's honesty tests are the model to copy).
