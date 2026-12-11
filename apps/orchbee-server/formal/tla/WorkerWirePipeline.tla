------------------------------ MODULE WorkerWirePipeline ------------------------------
\* One Worker wire of a remote node, which the Server pipelines: the Server's wire owner writes up to
\* Window requests before their answers come, and the node's Worker reads and serves them one at a
\* time, in the order written, answering each once and writing pushed viewer records between its
\* answers (apps/orchbee-server/docs/worker-carrier-model.md#pipelined-node-wires).
\*
\* Claim: a requester told that the Worker declined its request, or that the request was never
\* delivered, is told the truth: the Worker never carries that request out, later included; a result
\* is the answer to its own request; Handoff and Shutdown are written only into an empty window, and
\* nothing behind them; the Worker never takes the Server's next request, written before it answered
\* the last, as the Server's loss, which would end every terminal on the node; a pushed record waits
\* for at most one request the Worker reads after it became ready; and once faults stop, every
\* request is answered or settled, every reply the Worker owes arrives, and every record reaches the
\* Server.
\*
\* Mapping to the implementation:
\* - Write: the wire owner takes the next request in dispatch order and writes it
\*   (worker_obcn_carrier.rs, WorkerWireOwner::write_next), while the window has room and no reply is
\*   owed. A pushed viewer's frame feedback takes no place in the window, so Window stands for its
\*   places and the feedback written beside them, which the Worker bounds. A Handoff or Shutdown
\*   waits for an empty window and nothing is written behind it.
\* - Read: the owner reads one whole frame from the Worker (WorkerWireOwner::settle_frame): a pushed
\*   record goes to its viewer; a reply that echoes a request that already failed is dropped, and
\*   settles that request's debt; any other answer while replies are owed stands in for the oldest
\*   one; otherwise it answers the oldest request written, by its echo, or by position for an
\*   unreadable answer, which echoes nothing.
\* - Timeout: the oldest request's response window passes with its answer unread
\*   (WorkerWireOwner::hold). It and every request written after it fail as outcome unknown, since
\*   the Worker answers in order and none of theirs can come first, and the Worker owes all their
\*   replies; nothing is written until every one has come.
\* - Expire: while a reply is owed, a queued request whose window passes fails before it is ever
\*   written (WorkerWireOwner::expire_unwritten).
\* - Take, Serve: the Worker reads the next request (server_transport::receive) and carries it out,
\*   or answers it as unreadable when it cannot decode it, then writes its answer
\*   (server_transport::send), whose frame the Server may find invalid. A request already readable
\*   while it writes the answer is the Server's next one.
\* - Round, IdleRound: between requests the Worker writes the record of every pushed viewer whose
\*   record is ready, then reads the next request (ServerRecord::send_ready_hints); an idle wait
\*   writes records as they become ready. Ready: a pushed viewer's Host record becomes ready.
\*
\* Bounds: N requests, at most MaxTimeouts missed windows, MaxInvalid invalid answer frames and
\* MaxPushes pushed records; one request may be Exclusive (a Handoff or Shutdown) and one Undecodable.
\* Assumptions: the transport is a reliable FIFO in each direction; a request written behind others
\* is small enough that its write never waits for the Worker to read, which the implementation
\* ensures by writing a request in a larger envelope only into an empty window; a correct Worker
\* answers every request it reads exactly once, in order; frames that are neither answers nor pushed
\* records (readiness hints and title notes) change no position and are left out; lanes, admission
\* and dispatch order are the carrier queue's, which this model takes as given.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
    N,
    Window,
    ExclusiveRequest,   \* the Handoff or Shutdown among the requests, 0 for none
    UndecodableRequest, \* the request the Worker cannot decode, 0 for none
    MaxTimeouts,
    MaxInvalid,
    MaxPushes,
    \* The rules the mutations drop, each TRUE in the checked protocol.
    OwesEveryReply,
    BehindUnknown,
    ExclusiveAlone,
    PushesEachBoundary,
    ToleratesEarly

Requests == 1..N
Exclusive == {ExclusiveRequest} \cap Requests
Undecodable == {UndecodableRequest} \cap Requests
None == 0
Range(s) == {s[i] : i \in DOMAIN s}
Last(s) == s[Len(s)]
Remove(s, i) == SubSeq(s, 1, i - 1) \o SubSeq(s, i + 1, Len(s))
\* The debts a late reply to r settles: r's, and every one owed before it.
Settle(debts, r) ==
    IF r \in Range(debts)
    THEN SubSeq(debts, (CHOOSE i \in DOMAIN debts : debts[i] = r) + 1, Len(debts))
    ELSE debts
Records(count) == [i \in 1..count |-> [kind |-> "push", req |-> None]]

Frames == [kind : {"reply", "unreadable", "invalid", "push"}, req : Requests \cup {None}]
Outcomes == {"none", "result", "declined", "unknown", "notdelivered"}

VARIABLES
    queue,     \* requests admitted and not yet written, in dispatch order
    written,   \* requests written whose answers the Server has not read, oldest first
    owed,      \* requests whose answers the Worker owes after one missed its window, oldest first
    abandoned, \* requests that failed while the wire kept serving; their late replies are dropped
    outcome,   \* what each requester was told
    toWorker,  \* requests on their way to the Worker, unread
    toServer,  \* answers and pushed records on their way to the Server, unread
    worker,    \* "idle", "serving", "boundary" after an answer, or "ended"
    serving,   \* the request the Worker serves, None when it serves none
    executed,  \* the requests the Worker carried out
    ready,     \* pushed viewers whose record is ready and not yet written
    age,       \* requests the Worker read while a ready record waited
    timeouts,
    invalid,
    pushes,
    delivered

vars == <<queue, written, owed, abandoned, outcome, toWorker, toServer, worker, serving, executed,
          ready, age, timeouts, invalid, pushes, delivered>>

Init ==
    /\ queue = [i \in Requests |-> i]
    /\ written = <<>>
    /\ owed = <<>>
    /\ abandoned = {}
    /\ outcome = [r \in Requests |-> "none"]
    /\ toWorker = <<>>
    /\ toServer = <<>>
    /\ worker = "idle"
    /\ serving = None
    /\ executed = {}
    /\ ready = 0
    /\ age = 0
    /\ timeouts = 0
    /\ invalid = 0
    /\ pushes = 0
    /\ delivered = 0

\* ---------------------------------------------------------------------------------------------
\* The Server's wire owner.
\* ---------------------------------------------------------------------------------------------

Write ==
    /\ queue # <<>>
    /\ owed = <<>>
    /\ Len(written) < Window
    /\ IF ExclusiveAlone /\ written # <<>>
       THEN Head(queue) \notin Exclusive /\ Last(written) \notin Exclusive
       ELSE TRUE
    /\ queue' = Tail(queue)
    /\ written' = Append(written, Head(queue))
    /\ toWorker' = Append(toWorker, Head(queue))
    /\ UNCHANGED <<owed, abandoned, outcome, toServer, worker, serving, executed, ready, age,
                   timeouts, invalid, pushes, delivered>>

Expire ==
    /\ owed # <<>>
    /\ \E i \in DOMAIN queue :
          /\ outcome' = [outcome EXCEPT ![queue[i]] = "notdelivered"]
          /\ queue' = Remove(queue, i)
    /\ UNCHANGED <<written, owed, abandoned, toWorker, toServer, worker, serving, executed, ready,
                   age, timeouts, invalid, pushes, delivered>>

Timeout ==
    /\ written # <<>>
    /\ timeouts < MaxTimeouts
    /\ timeouts' = timeouts + 1
    /\ outcome' = [r \in Requests |->
                      IF r = Head(written) THEN "unknown"
                      ELSE IF r \in Range(Tail(written))
                           THEN IF BehindUnknown THEN "unknown" ELSE "notdelivered"
                           ELSE outcome[r]]
    /\ abandoned' = abandoned \cup Range(written)
    /\ owed' = IF OwesEveryReply THEN written ELSE <<Head(written)>>
    /\ written' = <<>>
    /\ UNCHANGED <<queue, toWorker, toServer, worker, serving, executed, ready, age, invalid,
                   pushes, delivered>>

\* The answer the oldest written request receives from frame f.
Answer(f, h) ==
    CASE f.kind = "reply" /\ f.req = h -> "result"
      [] f.kind = "unreadable" -> "declined"
      [] OTHER -> "unknown"

Read ==
    /\ toServer # <<>>
    /\ toServer' = Tail(toServer)
    /\ LET f == Head(toServer) IN
       CASE f.kind = "push" ->
               /\ delivered' = delivered + 1
               /\ UNCHANGED <<written, owed, abandoned, outcome>>
         [] f.kind = "reply" /\ f.req \in abandoned ->
               /\ abandoned' = abandoned \ {f.req}
               /\ owed' = Settle(owed, f.req)
               /\ UNCHANGED <<written, outcome, delivered>>
         [] owed # <<>> ->
               /\ abandoned' = abandoned \ {Head(owed)}
               /\ owed' = Tail(owed)
               /\ UNCHANGED <<written, outcome, delivered>>
         [] written # <<>> ->
               LET h == Head(written) IN
               /\ written' = Tail(written)
               /\ outcome' = [outcome EXCEPT ![h] = Answer(f, h)]
               /\ abandoned' = IF Answer(f, h) = "unknown" THEN abandoned \cup {h} ELSE abandoned
               /\ UNCHANGED <<owed, delivered>>
         [] OTHER ->
               UNCHANGED <<written, owed, abandoned, outcome, delivered>>
    /\ UNCHANGED <<queue, toWorker, worker, serving, executed, ready, age, timeouts, invalid,
                   pushes>>

\* ---------------------------------------------------------------------------------------------
\* The node's Worker.
\* ---------------------------------------------------------------------------------------------

Take ==
    /\ worker = "idle"
    /\ toWorker # <<>>
    /\ worker' = "serving"
    /\ serving' = Head(toWorker)
    /\ toWorker' = Tail(toWorker)
    /\ age' = IF ready > 0 THEN age + 1 ELSE age
    /\ UNCHANGED <<queue, written, owed, abandoned, outcome, toServer, executed, ready, timeouts,
                   invalid, pushes, delivered>>

Serve ==
    /\ worker = "serving"
    /\ \E kind \in {"reply", "unreadable", "invalid"} :
          /\ (kind = "unreadable") = (serving \in Undecodable)
          /\ kind = "invalid" => invalid < MaxInvalid
          /\ invalid' = IF kind = "invalid" THEN invalid + 1 ELSE invalid
          /\ executed' = IF kind = "unreadable" THEN executed ELSE executed \cup {serving}
          /\ toServer' = Append(toServer,
                               [kind |-> kind, req |-> IF kind = "reply" THEN serving ELSE None])
    \* A Worker that took a request written before its answer as the Server's loss would end here.
    /\ worker' = IF ~ToleratesEarly /\ toWorker # <<>> THEN "ended" ELSE "boundary"
    /\ serving' = None
    /\ UNCHANGED <<queue, written, owed, abandoned, outcome, toWorker, ready, age, timeouts,
                   pushes, delivered>>

Round ==
    /\ worker = "boundary"
    /\ worker' = "idle"
    /\ IF ready > 0 /\ (PushesEachBoundary \/ toWorker = <<>>)
       THEN /\ toServer' = toServer \o Records(ready)
            /\ ready' = 0
            /\ age' = 0
       ELSE UNCHANGED <<toServer, ready, age>>
    /\ UNCHANGED <<queue, written, owed, abandoned, outcome, toWorker, serving, executed, timeouts,
                   invalid, pushes, delivered>>

IdleRound ==
    /\ worker = "idle"
    /\ toWorker = <<>>
    /\ ready > 0
    /\ toServer' = toServer \o Records(ready)
    /\ ready' = 0
    /\ age' = 0
    /\ UNCHANGED <<queue, written, owed, abandoned, outcome, toWorker, worker, serving, executed,
                   timeouts, invalid, pushes, delivered>>

Ready ==
    /\ pushes < MaxPushes
    /\ worker # "ended"
    /\ pushes' = pushes + 1
    /\ ready' = ready + 1
    /\ UNCHANGED <<queue, written, owed, abandoned, outcome, toWorker, toServer, worker, serving,
                   executed, age, timeouts, invalid, delivered>>

Next ==
    \/ Write
    \/ Expire
    \/ Timeout
    \/ Read
    \/ Take
    \/ Serve
    \/ Round
    \/ IdleRound
    \/ Ready

\* The wire owner and the Worker each keep serving; missed windows, expiry and records are faults
\* or the environment, owed no progress.
Fairness ==
    /\ WF_vars(Write)
    /\ WF_vars(Read)
    /\ WF_vars(Take)
    /\ WF_vars(Serve)
    /\ WF_vars(Round)
    /\ WF_vars(IdleRound)

Spec == Init /\ [][Next]_vars /\ Fairness

\* ---------------------------------------------------------------------------------------------
\* Claims.
\* ---------------------------------------------------------------------------------------------

TypeOK ==
    /\ queue \in Seq(Requests)
    /\ written \in Seq(Requests)
    /\ owed \in Seq(Requests)
    /\ abandoned \subseteq Requests
    /\ outcome \in [Requests -> Outcomes]
    /\ toWorker \in Seq(Requests)
    /\ toServer \in Seq(Frames)
    /\ worker \in {"idle", "serving", "boundary", "ended"}
    /\ serving \in Requests \cup {None}
    /\ (worker = "serving") = (serving # None)
    /\ executed \subseteq Requests
    /\ ready \in 0..MaxPushes
    /\ timeouts \in 0..MaxTimeouts
    /\ invalid \in 0..MaxInvalid
    /\ pushes \in 0..MaxPushes
    /\ delivered \in 0..MaxPushes

\* A request the Worker declined, or that was never delivered, is never carried out.
DeclinedNeverRuns == \A r \in Requests : outcome[r] = "declined" => r \notin executed
NotDeliveredNeverRuns == \A r \in Requests : outcome[r] = "notdelivered" => r \notin executed

\* A result is the answer to its own request.
ResultRan == \A r \in Requests : outcome[r] = "result" => r \in executed

\* The window holds a Handoff or Shutdown alone.
FenceAlone == \A r \in Exclusive : r \in Range(written) => written = <<r>>

WindowBound == Len(written) <= Window /\ Len(owed) <= Window

\* The Worker serves on whatever the Server writes ahead.
WorkerServes == worker # "ended"

\* A ready record waits for at most one request.
RecordWaitsOneRequest == age <= 1

Settled ==
    /\ \A r \in Requests : outcome[r] # "none"
    /\ owed = <<>>
    /\ toServer = <<>>
    /\ ready = 0

Converges == <>[]Settled
================================================================================================
