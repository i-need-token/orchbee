# Terminal controller takeover

## Authority and model

An explicitly requested takeover replaces the input-and-resize controller of one existing terminal.
It leaves both read-only Viewers attached and never starts, stops, or selects a terminal. Ordinary
Acquire still refuses an occupied terminal. OBCS `takeover` carries only the submitting Session's
`attachmentId`; Server selects the incumbent and allocates fresh operation/controller identities.
Clients cannot name another Session's controller or supply their own grant.

Server owns a reservation map keyed by Worker identity/generation and Host epoch/terminal, which
holds no more of one Worker's reservations than the protocol's `MAXIMUM_CONTROLLER_GRANTS`. A
reservation contains its Viewer, controller and Pending or Active phase.
Worker owns the corresponding Host attachment and serializes whole control operations; Host owns
the actual input capabilities and resize lease. Registry, Session and reservation locks are acquired
in that order and released before any transport wait.

| State       | Event and guard                                                  | Next state and effect                                                              |
| ----------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Vacant      | Acquire or Takeover, current unfenced target                     | Pending new grant; submit Worker Acquire                                           |
| Active old  | Ordinary Acquire                                                 | Refuse controller-busy; preserve old grant                                         |
| Active old  | Explicit Takeover                                                | Pending new grant; fence old Server effects; candidate owns old and new cleanup    |
| Active self | Explicit Takeover from the exact current Viewer                  | Ask Worker to confirm it; Acquired keeps it, refusal drops lease and reservation   |
| Pending     | Another Acquire or Takeover                                      | Refuse controller-busy; never steal incomplete work                                |
| Pending     | Worker proves new Host grant, target still current and unfenced  | Active new; publish Acquired                                                       |
| Pending     | Refusal, cancellation, delivery loss, or failed revalidation     | Clean exact old/new grants; remove only after proof, disposal or Worker retirement |
| Active      | Exact controller Input, Resize or Paste with increasing sequence | Submit effect under that grant                                                     |
| Active      | Stale controller effect or cleanup                               | Refuse effect; never release replacement grant                                     |

## Transfer and failure semantics

OBCN Takeover carries the expected previous controller. Worker first validates the new Viewer and
exact terminal, controller uniqueness, and the expected incumbent. An already-released incumbent
is allowed; a different live incumbent is refused. Within one serialized operation, Worker detaches
the old Host controller and waits for its exact acknowledgement before attaching the new one.
There is a possible unavailable interval, but never two valid controllers. Previously queued old
input can finish before this transfer; old input, paste or resize dispatched after the transfer is
rejected by Worker even if it passed Server admission earlier. No command is replayed.

Server transfers cleanup responsibility when reserving takeover, before transport submission.
Failed takeover can therefore revoke the incumbent even when no replacement is granted. It never
silently restores old authority. Until Worker confirms acquisition, the candidate owns both exact
cleanup requests, including pre-delivery rejection/backpressure. Lost cleanup proof retains the
Pending fence; it is not a vacant terminal. Late cleanup for the old grant cannot remove the new
reservation or its Host attachment. Known target disposal and Worker retirement settle ownership.
Existing typed Rejected, Unavailable and OutcomeUnknown outcomes remain distinct.

An old Session can explicitly take back control using its existing Viewer. Its cached lease
is checked against the exact current reservation under the same lock order. A revoked lease
is dropped outside those locks; its cleanup never touches the replacement. Worker can release a
grant without telling Server, so a still-current Active self grant is not returned from the
lease: after the locks are released, Server sends an OBCN Takeover naming that grant as both
incumbent and replacement. Worker's Acquired returns the same controller ID and leaves the lease,
its sequence and geometry, and the reservation unchanged. A refusal means Worker holds no such
grant: the lease is dropped as after an effect's `NotController`, its cleanup frees the
reservation unless another Viewer's Takeover has replaced it meanwhile, and the Client receives the
refusal; its next Acquire or Takeover asks Worker for a fresh grant. Unknown, backpressured or
undelivered confirmation keeps the lease, because confirmation never changes a grant. Ordinary
Acquire retains its controller-busy behavior.

## Published ownership and recent focus

OBCS Observe reads current controlling Viewer identity and recent focus order for an exact attached
physical terminal. Activate records one foreground activation without granting
control. Only the actual owning attachment receives its private controller ID, consumed sequence
and last acknowledged resize geometry. Public identities and focus order are readable by every
attached Client; observing a peer never discloses or grants its capability.

Focus entries live only as long as their Viewer and never cross Worker generation or Host identity.
On controller departure, confirmed release makes the reservation vacant, and the terminal keeps its
last size: no surviving Viewer is promoted, and only a Client's own Acquire or Takeover sizes it
again. Pending release or acquisition remains fenced.

Native focus activation reads this state first. An unchanged owner at unchanged geometry preserves
its frame and grant and shows no control-acquired notice. While a known owner's focus observation
is in flight at the accepted geometry, input remains in the ordinary ordered mailbox rather than
entering the takeover hold buffer. Server validation remains authoritative; a genuine transfer
still waits for its grant and compatible frame. Active native viewers continue reading
ownership, including revocation. The GUI counterpart is staged under ORC-309, owned
by Claude; parity requires its controller, focus and geometry projections to consume these facts.

## Sizing across Clients

Only the controller's surface sizes the terminal. A new grant resizes it to that controller's
content geometry, and afterwards its surface changes resize it; a terminal whose controller departs
keeps its size until a Client acquires it. A focus
activation may request a transfer. A routed key or a button press is foreground evidence: it
starts that activation before the emulator's delayed focus report, and for a Viewer whose focus
report was missed or repeated; ordinary input submission, selection and observation grant no
authority themselves.
A takeover leaves the old controller an ordinary Viewer. A Viewer keeps the controller's grid and adapts locally: a smaller
surface shows the cells around the visible cursor, or the bottom-left corner while the cursor is
hidden, and says the view is cropped; a larger surface draws the grid from its top-left corner. The
native Client implements this in its
[smaller live viewers](../../orchbee/docs/native-terminal-viewport.md#smaller-live-viewers), and
the GUI in the [projected terminal](../../../packages/terminal/README.md)'s live crop.

While a GUI Panel shows an Agent's conversation in the terminal's place, that Client has no surface
of the terminal. An Agent draws less in a small window, down to leaving out options of a question,
so where the Server's reading of its screen names a terminal smaller than 160 by 120 cells, the Client
acquires a terminal no one controls only to grow it to that size, and lets go of it at once. In the
same way it gives a terminal of that size 480 rows where its screen cannot be read, as under a
request higher than the window, and takes them back once the screen shows nothing that may need
them or the rows did not help. The Panel's own surface sizes it again as the person shows the
terminal. It does so too, for a moment and beneath the conversation, before the person has the Agent
exit: nothing draws the Agent's last screen again once the Agent is gone, so it has to be drawn for
the Panel by then.

An acknowledged projection pause abandons that Viewer's outstanding frame flight in Host,
Worker and Server. Relays release queued projection bytes, reject old feedback and keep the
monotonic sequence fence; history/lifecycle events and neighboring Viewers remain independent.
Reactivation requires a fresh full frame, even when the terminal revision is unchanged.

## Compatibility and evidence

The unpublished OBCS observation, activation and takeover shapes require one development cohort.
Older peers reject the action; there is no fallback that disconnects another Client or retries an
uncertain effect. No new Host protocol or dependency is needed. Native stream control and attach
consume this authority. The Windows native Client's explicit take-control integration is governed by
[native controller takeover](../../orchbee/docs/native-control-takeover.md); the old Client's
label follows subsequent ownership observations without waiting for rejected input/resize.

Protocol corpus checks cover strict action decoding and correlation. Reservation tests cover
pending exclusion, cleanup ownership and stale removal. Windows-capable Worker local-pipe checks cover acknowledged
detach-before-attach, refusal/failure and old-token input/resize fences. Same-author targeted tests
include repeated transfer with the same Viewers and a same-Viewer Takeover that Worker confirms or,
for a grant it already released, refuses. They do not establish
independent review, crash recovery or physical Windows Terminal acceptance. The native integration
adds controlled state/carrier and ConPTY evidence; final cohort acceptance remains required.
