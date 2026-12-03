------------------------------ MODULE RemoteNodeLifecycle ------------------------------
\* One remote node, the Worker and the Terminal Host that a Session runs on a machine it borrows,
\* which its Server reaches through a `node` channel of the hub's link
\* (schemas/machine/README.md#node-channel), and the Session's side of losing that channel
\* (proposals/platform/sessions-and-machines.md#network-loss). The channel ends with a lost link,
\* with the Session's computer asleep, or with its Server; the Session may stop, start again or be
\* deleted; a person may remove the machine from the Session; the machine's person may reclaim the
\* node; the machine may restart.
\*
\* Claim: the node's terminals outlive every channel and every stop of the Session that the machine
\* could not carry out, and end only by a stop carried out there, a removal over an open channel, a
\* reclaim or a machine restart; the Host serves one Worker at a time; a stop made while the machine
\* is unreachable, a Session stop included, is carried out before the next channel serves anything
\* else, so no terminal runs twice when the Session restores it; input refused while unreachable
\* never reaches its terminal later; a send whose outcome is unknown is never sent again; the
\* Session reopens only the terminals that no longer run; a reclaim ends every terminal the Session
\* keeps there for good, those it would have started there again included; once a person removed the
\* machine, the Session serves nothing there again, a start under way included; and once faults stop
\* while the Session runs and keeps the machine, the channel opens, every recorded stop is carried
\* out, and every terminal the Session still has runs there and is attached. A deleted Session never
\* connects again, so its terminals run until a reclaim or a machine restart.
\*
\* Mapping to the contract the implementation follows:
\* - Open: the Server opens the hub `node` channel, which the hub relays to the link.
\* - HelperEnds, HelperStarts: the helper's Start rule. It ends a Worker of the node that serves an
\*   earlier channel, then starts the node's Worker and accepts the channel.
\* - Adopt, StartHost: that Worker adopts the running Host, or starts one after a machine restart.
\* - CarryOutStop, CarryOutEnd, Reattach, Reopen: the Server's steps on an open channel.
\*   CarryOutEnd ends a terminal that a Session stop left running there, which the Session then
\*   restores.
\* - Stop, Send, Reply, Refuse: the person's commands; Refuse is input typed while unreachable.
\* - SessionStops, SessionStarts, SessionDeletes: the person's Session commands. A stop ends the
\*   node's terminals at once while the channel is open, and is recorded otherwise.
\* - Remove: a person removes the machine from the Session, which a running Session releases
\*   first: over an open channel the node's Worker ends every terminal of the Session there and the
\*   channel ends; otherwise they keep running there until a reclaim or a machine restart, as they
\*   do when that Worker cannot end them in time. The Session shows each terminal it keeps there,
\*   and each it would have started there again, as stopped by the removal and reaches the machine
\*   no more. A stopped Session learns of it at its next start, whose channel the hub refuses for a
\*   machine the Session no longer saves, which the model folds into Open.
\* - StartRefused: a start the removal finds under way serves nothing. The implementation ends the
\*   terminals it adopted when the removal came after its adoption, which the model leaves running.
\* - Reclaim: the machine's person stops the node's terminals; the Session shows them, and each
\*   terminal it would have started there again, as stopped by the machine and reopens none of
\*   them. The implementation also ends the node's Worker and Host, which the model leaves to Drop
\*   and to the next channel's adoption of a Host that runs nothing. The machine refuses the node's
\*   starts until one says that the Session's checkpoint holds those stops, which is how the next
\*   connection tells a reclaim apart from a machine restart.
\* - Drop: the channel ends. WorkerLeaves: a Worker whose channel ended exits. Restart: the machine
\*   restarts, which ends its Host, its Workers and the channel.
\* - Flush and Resend are faults the rules forbid; each is reachable only in its mutation, as are
\*   a Reopen of a terminal that still runs and an Adopt or StartHost after a removal.
\*
\* Bounds: two terminals, MaxDrops channel ends, MaxRestarts machine restarts, MaxSessionStops
\* Session stops, and one Worker start for the first channel and for each fault or Session stop
\* after it. Assumptions: the hub closes the Server's channel when it loses the link, so the Server
\* holds one node channel per machine; a Worker of an earlier channel may still run when the next
\* one opens, since a half-open link reaches its helper late; a stop is carried out and answered in
\* one step, since stopping an ended terminal changes nothing; the Session keeps its stops,
\* recorded stops and the terminals it reopens in its checkpoint across a Server end; and the next
\* connection tells a reclaim apart from a machine restart.
EXTENDS Naturals, FiniteSets

CONSTANTS
    Terminals,
    MaxDrops,
    MaxRestarts,
    MaxSessionStops,
    \* The rules the mutations drop, each TRUE in the checked protocol.
    EndsEarlier,
    StopsFirst,
    RefusesInput,
    KeepsTerminals,
    NoRetry,
    ReopensOnlyLost,
    RecordsSessionStop,
    ReclaimsLost,
    ServesOnlySaved

MaxWorkers == 1 + MaxDrops + MaxRestarts + MaxSessionStops
Workers == 1..MaxWorkers
None == 0

VARIABLES
    session,    \* the Session: "run", "stopped" or "deleted"
    chan,       \* the Server's node channel: "none", "opening", "accepted" or "open"
    chanWorker, \* the Worker the channel relays, or None
    worker,     \* each Worker: "unborn", "run" or "gone"
    hostConn,   \* the Workers connected to the Host
    host,       \* the Host: "run" or "none"
    running,    \* the terminals running in the Host
    attached,   \* the terminals the Session shows live through the channel
    stopped,    \* the terminals the person stopped
    recorded,   \* stops made while the machine was unreachable, not yet carried out
    pending,    \* terminals a Session stop left running there, not yet ended
    lost,       \* terminals that no longer run there and that the Session reopens
    reclaimed,  \* terminals the machine's person stopped
    saved,      \* whether the Session still saves the machine, which a person may remove
    removed,    \* terminals the Session shows stopped by the machine's removal
    queued,     \* input kept while unreachable, which the rules never keep
    late,       \* input refused while unreachable reached its terminal later
    early,      \* the channel served something while a recorded stop waited
    twice,      \* the Session reopened a terminal the Host still ran
    issued,     \* the terminals one send was issued for
    inflight,   \* sends without a reply
    unknown,    \* sends whose outcome is unknown
    delivered,  \* how often each terminal's send reached it
    drops,
    restarts,
    sessionStops,
    started

vars == <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped, recorded,
          pending, lost, reclaimed, queued, late, early, twice, issued, inflight, unknown,
          delivered, drops, restarts, sessionStops, started, saved, removed>>

Init ==
    /\ session = "run"
    /\ chan = "open"
    /\ chanWorker = 1
    /\ worker = [w \in Workers |-> IF w = 1 THEN "run" ELSE "unborn"]
    /\ hostConn = {1}
    /\ host = "run"
    /\ running = Terminals
    /\ attached = Terminals
    /\ stopped = {}
    /\ recorded = {}
    /\ pending = {}
    /\ lost = {}
    /\ reclaimed = {}
    /\ queued = {}
    /\ late = FALSE
    /\ early = FALSE
    /\ twice = FALSE
    /\ issued = {}
    /\ inflight = {}
    /\ unknown = {}
    /\ delivered = [t \in Terminals |-> 0]
    /\ drops = 0
    /\ restarts = 0
    /\ sessionStops = 0
    /\ started = 1
    /\ saved = TRUE
    /\ removed = {}

\* What an ended channel does to the sends without a reply: each reached its terminal or did not,
\* and the Session reports its outcome unknown.
LoseReplies ==
    /\ \E done \in SUBSET inflight:
         delivered' = [t \in Terminals |-> IF t \in done THEN delivered[t] + 1 ELSE delivered[t]]
    /\ unknown' = unknown \cup inflight
    /\ inflight' = {}

\* Whether the Server may serve anything on the channel but a recorded stop.
Serves == StopsFirst => recorded = {} /\ pending = {}

\* Whether serving now serves something while a recorded stop waits.
Early == early \/ recorded # {} \/ pending # {}

Open ==
    /\ session = "run"
    /\ chan = "none"
    /\ saved
    /\ chan' = "opening"
    /\ UNCHANGED <<session, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, queued, late, early, twice, issued,
                   inflight, unknown, delivered, drops, restarts, sessionStops, started,
                   saved, removed>>

HelperEnds(w) ==
    /\ chan = "opening"
    /\ worker[w] = "run"
    /\ worker' = [worker EXCEPT ![w] = "gone"]
    /\ hostConn' = hostConn \ {w}
    /\ UNCHANGED <<session, chan, chanWorker, host, running, attached, stopped, recorded, pending,
                   lost, reclaimed, queued, late, early, twice, issued, inflight, unknown,
                   delivered, drops, restarts, sessionStops, started, saved, removed>>

HelperStarts ==
    /\ chan = "opening"
    /\ started < MaxWorkers
    /\ EndsEarlier => \A w \in Workers : worker[w] # "run"
    /\ started' = started + 1
    /\ worker' = [worker EXCEPT ![started + 1] = "run"]
    /\ chanWorker' = started + 1
    /\ chan' = "accepted"
    /\ UNCHANGED <<session, hostConn, host, running, attached, stopped, recorded, pending, lost,
                   reclaimed, queued, late, early, twice, issued, inflight, unknown, delivered,
                   drops, restarts, sessionStops, saved, removed>>

Adopt ==
    /\ chan = "accepted"
    /\ host = "run"
    /\ ServesOnlySaved => saved
    /\ hostConn' = hostConn \cup {chanWorker}
    /\ chan' = "open"
    /\ UNCHANGED <<session, chanWorker, worker, host, running, attached, stopped, recorded,
                   pending, lost, reclaimed, queued, late, early, twice, issued, inflight,
                   unknown, delivered, drops, restarts, sessionStops, started, saved, removed>>

StartHost ==
    /\ chan = "accepted"
    /\ host = "none"
    /\ ServesOnlySaved => saved
    /\ host' = "run"
    /\ hostConn' = {chanWorker}
    /\ chan' = "open"
    /\ UNCHANGED <<session, chanWorker, worker, running, attached, stopped, recorded, pending,
                   lost, reclaimed, queued, late, early, twice, issued, inflight, unknown,
                   delivered, drops, restarts, sessionStops, started, saved, removed>>

CarryOutStop(t) ==
    /\ chan = "open"
    /\ t \in recorded
    /\ recorded' = recorded \ {t}
    /\ running' = running \ {t}
    /\ pending' = pending \ {t}
    /\ lost' = lost \ {t}
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, attached, stopped,
                   reclaimed, queued, late, early, twice, issued, inflight, unknown, delivered,
                   drops, restarts, sessionStops, started, saved, removed>>

CarryOutEnd(t) ==
    /\ chan = "open"
    /\ t \in pending
    /\ pending' = pending \ {t}
    /\ running' = running \ {t}
    /\ attached' = attached \ {t}
    /\ lost' = IF t \in stopped THEN lost ELSE lost \cup {t}
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, stopped, recorded,
                   reclaimed, queued, late, early, twice, issued, inflight, unknown, delivered,
                   drops, restarts, sessionStops, started, saved, removed>>

Reattach(t) ==
    /\ chan = "open"
    /\ Serves
    /\ t \in running \ (attached \cup stopped)
    /\ attached' = attached \cup {t}
    /\ early' = Early
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, stopped, recorded,
                   pending, lost, reclaimed, queued, late, twice, issued, inflight, unknown,
                   delivered, drops, restarts, sessionStops, started, saved, removed>>

Reopen(t) ==
    /\ chan = "open"
    /\ Serves
    /\ t \in IF ReopensOnlyLost
               THEN lost \ stopped
               ELSE (lost \cup running) \ (stopped \cup attached)
    /\ twice' = (twice \/ t \in running)
    /\ lost' = lost \ {t}
    /\ running' = running \cup {t}
    /\ attached' = attached \cup {t}
    /\ early' = Early
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, stopped, recorded, pending,
                   reclaimed, queued, late, issued, inflight, unknown, delivered, drops, restarts,
                   sessionStops, started, saved, removed>>

Stop(t) ==
    /\ session = "run"
    /\ t \in (running \cup lost) \ (stopped \cup removed)
    /\ stopped' = stopped \cup {t}
    /\ attached' = attached \ {t}
    /\ IF chan = "open"
         THEN /\ running' = running \ {t}
              /\ pending' = pending \ {t}
              /\ lost' = lost \ {t}
              /\ UNCHANGED recorded
         ELSE /\ recorded' = recorded \cup {t}
              /\ UNCHANGED <<running, pending, lost>>
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, reclaimed, queued, late,
                   early, twice, issued, inflight, unknown, delivered, drops, restarts,
                   sessionStops, started, saved, removed>>

Send(t) ==
    /\ chan = "open"
    /\ Serves
    /\ t \in attached \ issued
    /\ issued' = issued \cup {t}
    /\ inflight' = inflight \cup {t}
    /\ early' = Early
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, queued, late, twice, unknown, delivered,
                   drops, restarts, sessionStops, started, saved, removed>>

Reply(t) ==
    /\ chan = "open"
    /\ t \in inflight
    /\ inflight' = inflight \ {t}
    /\ delivered' = [delivered EXCEPT ![t] = @ + 1]
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, queued, late, early, twice, issued,
                   unknown, drops, restarts, sessionStops, started, saved, removed>>

Refuse(t) ==
    /\ session = "run"
    /\ chan # "open"
    /\ t \in (running \cup lost) \ (stopped \cup queued)
    /\ ~RefusesInput
    /\ queued' = queued \cup {t}
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, late, early, twice, issued, inflight,
                   unknown, delivered, drops, restarts, sessionStops, started, saved, removed>>

Flush(t) ==
    /\ chan = "open"
    /\ t \in queued
    /\ queued' = queued \ {t}
    /\ late' = TRUE
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, early, twice, issued, inflight, unknown,
                   delivered, drops, restarts, sessionStops, started, saved, removed>>

Resend(t) ==
    /\ chan = "open"
    /\ ~NoRetry
    /\ t \in unknown
    /\ unknown' = unknown \ {t}
    /\ delivered' = [delivered EXCEPT ![t] = @ + 1]
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, running, attached, stopped,
                   recorded, pending, lost, reclaimed, queued, late, early, twice, issued,
                   inflight, drops, restarts, sessionStops, started, saved, removed>>

\* The Session stops: it ends the node's terminals at once over an open channel, and otherwise
\* records that each still runs there, to end it before it restores it. Either way its Server
\* closes the channel and the Session connects to the machine again only once it starts.
SessionStops ==
    /\ session = "run"
    /\ sessionStops < MaxSessionStops
    /\ session' = "stopped"
    /\ sessionStops' = sessionStops + 1
    /\ chan' = "none"
    /\ chanWorker' = None
    /\ attached' = {}
    /\ LoseReplies
    /\ IF chan = "open"
         THEN /\ running' = {}
              /\ recorded' = {}
              /\ pending' = {}
              /\ lost' = (lost \cup running) \ stopped
         ELSE /\ UNCHANGED <<running, recorded>>
              /\ IF RecordsSessionStop
                   THEN /\ pending' = pending \cup (running \ (stopped \cup removed))
                        /\ UNCHANGED lost
                   ELSE /\ lost' = lost \cup (running \ (stopped \cup removed))
                        /\ UNCHANGED pending
    /\ UNCHANGED <<worker, hostConn, host, stopped, reclaimed, queued, late, early, twice, issued,
                   drops, restarts, started, saved, removed>>

SessionStarts ==
    /\ session = "stopped"
    /\ session' = "run"
    /\ UNCHANGED <<chan, chanWorker, worker, hostConn, host, running, attached, stopped, recorded,
                   pending, lost, reclaimed, queued, late, early, twice, issued, inflight,
                   unknown, delivered, drops, restarts, sessionStops, started, saved, removed>>

SessionDeletes ==
    /\ session = "stopped"
    /\ session' = "deleted"
    /\ UNCHANGED <<chan, chanWorker, worker, hostConn, host, running, attached, stopped, recorded,
                   pending, lost, reclaimed, queued, late, early, twice, issued, inflight,
                   unknown, delivered, drops, restarts, sessionStops, started, saved, removed>>

\* A terminal lost earlier, which the Session would have started there again, stops with the
\* running ones; one the person stopped keeps its recorded stop, and one the Session shows stopped
\* by a removal stays so.
Reclaim ==
    /\ running # {}
    /\ reclaimed' = reclaimed \cup (running \ removed)
                     \cup (IF ReclaimsLost THEN lost \ stopped ELSE {})
    /\ running' = {}
    /\ pending' = {}
    /\ lost' = IF ReclaimsLost THEN lost \cap stopped ELSE lost
    /\ attached' = {}
    /\ UNCHANGED <<session, chan, chanWorker, worker, hostConn, host, stopped, recorded, queued,
                   late, early, twice, issued, inflight, unknown, delivered, drops, restarts,
                   sessionStops, started, saved, removed>>

\* A person removes the machine from the Session. Over an open channel the node's Worker ends every
\* terminal of the Session there and the channel ends; a start under way serves nothing. The
\* Session stops reopening anything there and drops what it would carry out there.
Remove ==
    /\ saved
    /\ session # "deleted"
    /\ saved' = FALSE
    /\ removed' = (running \cup lost) \ stopped
    /\ lost' = {}
    /\ pending' = {}
    /\ attached' = {}
    /\ IF chan = "open"
         THEN /\ running' = {}
              /\ recorded' = {}
              /\ chan' = "none"
              /\ chanWorker' = None
              /\ LoseReplies
         ELSE UNCHANGED <<running, recorded, chan, chanWorker, inflight, unknown, delivered>>
    /\ UNCHANGED <<session, worker, hostConn, host, stopped, reclaimed, queued, late, early, twice,
                   issued, drops, restarts, sessionStops, started>>

StartRefused ==
    /\ chan \in {"opening", "accepted"}
    /\ ~saved
    /\ chan' = "none"
    /\ chanWorker' = None
    /\ UNCHANGED <<session, worker, hostConn, host, running, attached, stopped, recorded, pending,
                   lost, reclaimed, queued, late, early, twice, issued, inflight, unknown,
                   delivered, drops, restarts, sessionStops, started, saved, removed>>

Drop ==
    /\ drops < MaxDrops
    /\ chan # "none"
    /\ chan' = "none"
    /\ chanWorker' = None
    /\ attached' = {}
    /\ LoseReplies
    /\ drops' = drops + 1
    /\ UNCHANGED <<session, worker, hostConn, host, running, stopped, recorded, pending, lost,
                   reclaimed, queued, late, early, twice, issued, restarts, sessionStops,
                   started, saved, removed>>

WorkerLeaves(w) ==
    /\ worker[w] = "run"
    /\ w # chanWorker
    /\ worker' = [worker EXCEPT ![w] = "gone"]
    /\ hostConn' = hostConn \ {w}
    /\ IF KeepsTerminals
         THEN UNCHANGED <<running, pending>>
         ELSE running' = {} /\ pending' = {}
    /\ UNCHANGED <<session, chan, chanWorker, host, attached, stopped, recorded, lost, reclaimed,
                   queued, late, early, twice, issued, inflight, unknown, delivered, drops,
                   restarts, sessionStops, started, saved, removed>>

Restart ==
    /\ restarts < MaxRestarts
    /\ restarts' = restarts + 1
    /\ host' = "none"
    /\ lost' = lost \cup (running \ (stopped \cup removed))
    /\ running' = {}
    /\ pending' = {}
    /\ worker' = [w \in Workers |-> IF worker[w] = "run" THEN "gone" ELSE worker[w]]
    /\ hostConn' = {}
    /\ chan' = "none"
    /\ chanWorker' = None
    /\ attached' = {}
    /\ LoseReplies
    /\ UNCHANGED <<session, stopped, recorded, reclaimed, queued, late, early, twice, issued,
                   drops, sessionStops, started, saved, removed>>

Next ==
    \/ Open
    \/ HelperStarts
    \/ Adopt
    \/ StartHost
    \/ SessionStops
    \/ SessionStarts
    \/ SessionDeletes
    \/ Reclaim
    \/ Remove
    \/ StartRefused
    \/ Drop
    \/ Restart
    \/ \E w \in Workers : HelperEnds(w) \/ WorkerLeaves(w)
    \/ \E t \in Terminals :
         \/ CarryOutStop(t)
         \/ CarryOutEnd(t)
         \/ Reattach(t)
         \/ Reopen(t)
         \/ Stop(t)
         \/ Send(t)
         \/ Reply(t)
         \/ Refuse(t)
         \/ Flush(t)
         \/ Resend(t)

\* The protocol's own steps are fair; the people's commands and the faults are not.
Fairness ==
    /\ WF_vars(Open)
    /\ WF_vars(HelperStarts)
    /\ WF_vars(Adopt)
    /\ WF_vars(StartHost)
    /\ WF_vars(StartRefused)
    /\ \A w \in Workers : WF_vars(HelperEnds(w)) /\ WF_vars(WorkerLeaves(w))
    /\ \A t \in Terminals :
         /\ WF_vars(CarryOutStop(t))
         /\ WF_vars(CarryOutEnd(t))
         /\ WF_vars(Reattach(t))
         /\ WF_vars(Reopen(t))
         /\ WF_vars(Reply(t))

Spec == Init /\ [][Next]_vars /\ Fairness

TypeOK ==
    /\ session \in {"run", "stopped", "deleted"}
    /\ chan \in {"none", "opening", "accepted", "open"}
    /\ chanWorker \in Workers \cup {None}
    /\ worker \in [Workers -> {"unborn", "run", "gone"}]
    /\ hostConn \subseteq Workers
    /\ host \in {"run", "none"}
    /\ running \subseteq Terminals
    /\ attached \subseteq Terminals
    /\ stopped \subseteq Terminals
    /\ recorded \subseteq stopped
    /\ pending \subseteq running
    /\ lost \subseteq Terminals
    /\ reclaimed \subseteq Terminals
    /\ saved \in BOOLEAN
    /\ removed \subseteq Terminals
    /\ queued \subseteq Terminals
    /\ late \in BOOLEAN
    /\ early \in BOOLEAN
    /\ twice \in BOOLEAN
    /\ issued \subseteq Terminals
    /\ inflight \subseteq issued
    /\ unknown \subseteq issued
    /\ delivered \in [Terminals -> 0..2]
    /\ drops \in 0..MaxDrops
    /\ restarts \in 0..MaxRestarts
    /\ sessionStops \in 0..MaxSessionStops
    /\ started \in Workers

\* The Host serves one Worker at a time, and only a running one.
SingleOwner ==
    /\ Cardinality(hostConn) <= 1
    /\ \A w \in hostConn : worker[w] = "run"

\* A terminal ends only by a stop carried out there, a removal, a reclaim or a machine restart:
\* never with the channel, and never with a Session stop the machine could not carry out.
NoLossByLink ==
    \A t \in Terminals : t \notin running => t \in stopped \cup lost \cup reclaimed \cup removed

\* A stopped or deleted Session holds no channel to the machine.
NoChannelUnlessRunning == session # "run" => chan = "none" /\ attached = {}

\* The Session shows live only what runs, and never a terminal the person stopped.
AttachedRuns == attached \subseteq running \ stopped

\* Nothing but recorded stops is served while one waits.
StopsBeforeAnything == ~early

\* Input refused while unreachable never reaches its terminal later.
NoLateInput == ~late

\* A send reaches its terminal at most once, its outcome known or not.
SentOnce == \A t \in Terminals : delivered[t] <= 1

\* A terminal runs once: the Session reopens only what no longer runs there.
RunsOnce == ~twice /\ lost \cap running = {}

\* Nothing of the Session runs there again after a reclaim.
ReclaimIsFinal == reclaimed # {} => running = {}

\* Once a person removed the machine, the Session serves nothing there again: no channel opens and
\* no terminal shows live.
RemovalIsFinal == ~saved => chan # "open" /\ attached = {}

Settled ==
    /\ chan = "open"
    /\ recorded = {}
    /\ pending = {}
    /\ lost = {}
    /\ running = Terminals \ (stopped \cup reclaimed)
    /\ attached = running

\* Once faults stop while the Session runs and keeps the machine, the node serves every terminal the
\* Session still has.
Converges == <>[](session = "run" /\ saved) => <>[]Settled
=======================================================================================
