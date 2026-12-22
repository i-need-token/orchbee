------------------------ MODULE TerminalHostHandover ------------------------
EXTENDS Naturals, Sequences

\* Checks the move of one terminal from an old Terminal Host to a new one under
\* the H1 design of the Host handover proposal
\* (proposals/platform/host-handover.md: "How a terminal moves", "The Keeper
\* protocol", "The Host's side", and "The move's model"), and its recovery
\* into the new Host after the old Host ended under the H2 design ("H2
\* design"). It covers that section's invariants: one reader, no loss or
\* repeat with records that end only at ground, each held key once, an abort
\* that restores the old Host, only a claim committing, holdings that name
\* only Hosts that may read, and a reader that remains while both Hosts run.
\* It also covers that a Keeper that answers settles every quiesce, since the
\* old Host exports one terminal at a time and an unsettled one holds back
\* every other.
\* A recovered terminal starts with an empty screen: it loses what the ended
\* Host had read and repeats nothing.
\*
\* Transition vocabulary: Quiesce is the Worker's hold and QuiesceTerminal;
\* Park and Withdraw are the reader parking at ground and a quiesce refused as
\* passing; Mark is the export followed by `mark`; Resume is `resume` at the
\* mark's deadline or on the Worker's ResumeTerminal; Restore is
\* RestoreTerminal with `inspect`; Assign is the Worker's `assign` of the
\* orphaned holding to the new Host under a mark the Worker mints; Recover is
\* RecoverTerminal with `inspect`; Claim and Decline are `claim` and `decline`,
\* the latter on DiscardImport or at the import's deadline; OldReply and
\* NewReply read a Keeper answer; Hold is `hold` after AttachKeeper or a
\* resume; End is the program's end on the new Host, with the `release` that
\* goes before it; Drop is DropTerminal, from the Worker or from a
\* replacement that adopted the Hosts; ResumeWithoutKeeper is ResumeTerminal
\* made without the Keeper; Release sends the Worker's held input.
\*
\* The old Host's `exit` and both teardowns settle a quiesced terminal by the
\* same `resume`: after `resumed` they end it as its owner, which is the
\* terminal's own end, and after any other answer or none they drop it; then
\* the Host ends. Resume and OldReply followed by OldCrash stand for them, as
\* Resume alone stands for the deadline and ResumeTerminal. The new Host's
\* teardown discards an import and then ends that Host, which NewCrash
\* stands for.
\*
\* The Keeper applies one request at a time, so each request is applied in the
\* step that sends it. Its answer travels separately: it arrives, it is lost
\* with its connection, which fails that link, or it cannot be decoded, which
\* leaves the link up. A request may also be lost before the Keeper applies
\* it. Both deadlines are members of the Worker's requests and may pass at any
\* moment, and the new Host may claim or decline whenever it holds an import,
\* which covers every order in which the Worker's requests and the deadlines
\* arrive. The Worker acts on facts the Hosts publish, so a lost
\* Worker request only delays it.
\*
\* The pipe holds the program's whole output from the start. No reader has to
\* read, so this covers every moment at which the program writes it.
\*
\* Bounds: one terminal whose output is two bytes forming one sequence, so a
\* reader stops before, inside, or after it; two quiesces, each holding one
\* key; one assignment; one undecodable answer; each Host, Keeper, and the
\* first Worker crash at most once, and the second Keeper may start at any
\* moment. The Worker assigns only once the Keeper has seen the old Host end,
\* which for a hung Host follows the Worker ending it, and sends
\* RecoverTerminal after the assignment. Left out: a
\* lost `inspect`, which fails the restore like a missing mark; lost `hold`
\* and `release` answers; the program's end anywhere but on the new Host: one
\* that ends during a quiesce ends for the Host that reads it next, and an
\* end on the old Host outside a quiesce leaves no move to settle;
\* DetachKeeper and the Keeper change's status comparison, so a Keeper leaves
\* only by ending, though a Host that detaches one releases its holding there
\* as End does; the writer and signal waits and the size limits, which
\* refuse a quiesce like a withdrawn pause; a third Keeper; moves started by
\* a replacement Worker or back to the old Host; lost Worker requests; an
\* AttachKeeper that fails, which leaves that Host without the second Keeper;
\* and settled terminals, which move as a record with no mark, Keeper, or
\* claim.
\*
\* Claims: the proposal's TH-028 to TH-034 join the runtime model with the
\* behavior they state; until then this model maps to no runtime claim.
\*
\* The eleven design flags are TRUE in the checked configuration; each mutant
\* configuration sets one to FALSE.

CONSTANTS
  MaxBytes,                 \* output bytes in the pipe
  SequenceStart,            \* the first byte of the one two-byte sequence
  MaxQuiesces,              \* QuiesceTerminal requests; each mints one mark id
  MaxUnreadable,            \* Keeper answers a Host cannot decode
  ClaimNeedsMark,           \* a claim needs a mark for the claimant
  ClaimNeedsCurrentMark,    \* a claim needs the holding's current mark
  ResumeRefusedAfterClaim,  \* a resume after a claim is answered claimed
  MarkAfterPark,            \* the old Host marks only after its reader parked
  ParkAtGround,             \* the reader parks only at ground
  ReadAfterClaimed,         \* the new Host reads only after seeing claimed
  ResumeNeedsAnswer,        \* the old Host reads again only on resumed
  HoldOnlyRead,             \* a Host holds only a terminal it reads
  DropAfterNewClaimed,      \* the drop follows the new Host's claimed
  AssignNeedsOrphan,        \* the Keeper assigns only a holding whose owner ended
  GoneIsClaimed             \* a resume that finds the holding gone reads as claimed

Hosts == {"old", "new"}
Keepers == {"k1", "k2"}
Marks == 1..MaxQuiesces
\* The mark the Worker mints for its one assignment.
Assigned == MaxQuiesces + 1
Other(h) == IF h = "old" THEN "new" ELSE "old"

\* A Keeper's process state and its one holding. `consumed` is the mark a
\* claim from the old Host consumed, which the holding remembers until the old
\* Host ends. A holding whose owner has ended is orphaned.
KeeperStates ==
  [state: {"off", "live", "ended"}, owner: {"none", "old", "new"},
   mark: 0..Assigned, consumed: 0..Assigned]

Empty(state) == [state |-> state, owner |-> "none", mark |-> 0, consumed |-> 0]

VARIABLES
  taken,         \* bytes the readers have taken from the pipe
  applied,       \* each Host's applied bytes, a restored record included
  alive,         \* each Host process runs
  oReader,       \* old Host reader: "on", "pause", "parked", "off"
  oStep,         \* old Host quiesce step
  oMark,         \* the mark id of the old Host's current quiesce
  oKeeper,       \* the Keeper that holds that mark
  nStep,         \* new Host import step
  nImport,       \* the mark id its import names
  nKeeper,       \* the Keeper it inspected
  nSaw,          \* the new Host has seen claimed
  nBase,         \* the bytes taken before the new Host's terminal starts
  nEnded,        \* the program ended while the new Host read it
  keeper,        \* each Keeper
  link,          \* each Host's connection to each Keeper
  answer,        \* the Keeper answer in flight to each Host
  unreadable,    \* answers spent on the undecodable budget
  records,       \* each mark's exported record, empty until exported
  relay,         \* records the Worker relays for RestoreTerminal
  assigned,      \* the Keeper the Worker assigned the orphan in, or "none"
  recovering,    \* the Worker sent RecoverTerminal
  worker,        \* "first", or "second" after a crash and replacement
  holding,       \* the first Worker holds the terminal's input
  quiesces,      \* QuiesceTerminal requests made
  typed,         \* keys the first Worker accepted while holding
  delivered,     \* keys the Worker sent on to a Host
  misdelivered   \* a key reached a Host while the other read

oldVars == <<oReader, oStep, oMark, oKeeper>>
newVars == <<nStep, nImport, nKeeper, nSaw, nBase, nEnded>>
netVars == <<keeper, link, answer, unreadable>>
moveVars == <<records, relay, assigned, recovering>>
workerVars == <<worker, holding, quiesces, typed, delivered, misdelivered>>
vars == <<taken, applied, alive, oldVars, newVars, netVars, moveVars, workerVars>>

Taken == [i \in 1..taken |-> i]
\* The bytes taken after the first `base` of them.
TakenAfter(base) == [i \in 1..(taken - base) |-> base + i]
AtGround(bytes) == IF bytes = <<>> THEN TRUE ELSE bytes[Len(bytes)] # SequenceStart

\* A Host's reader runs: it takes the next output from the pipe.
Reads(h) ==
  /\ alive[h]
  /\ IF h = "old" THEN oReader \in {"on", "pause"} ELSE nStep = "reading"

\* A Host serves the terminal outside any move: it reads and takes input.
Serving(h) ==
  /\ alive[h]
  /\ IF h = "old" THEN oReader = "on" /\ oStep = "none" ELSE nStep = "reading"

QuiesceSteps == {"pausing", "marking", "quiesced", "resuming", "stopped"}
Attached(h) == {k \in Keepers : link[h][k] # "none"}
Orphaned(k) == keeper[k].owner \in Hosts /\ ~alive[keeper[k].owner]

MarkTakes(h) == h.owner = "old" /\ h.mark = 0
ResumeTakes(h, m) == h.owner = "old" /\ h.mark \in {0, m}
ClaimedUnder(h, m) == h.owner = "new" /\ h.consumed = m
ClaimTakes(h, m) ==
  /\ h.owner = "old"
  /\ IF h.mark = 0 THEN ~ClaimNeedsMark ELSE h.mark = m \/ ~ClaimNeedsCurrentMark
Inspectable(k, m) ==
  link["new"][k] = "ok" /\ keeper[k].owner = "old" /\ keeper[k].mark = m

Init ==
  /\ taken = 0
  /\ applied = [h \in Hosts |-> <<>>]
  /\ alive = [h \in Hosts |-> TRUE]
  /\ oReader = "on"
  /\ oStep = "none"
  /\ oMark = 0
  /\ oKeeper = "k1"
  /\ nStep = "none"
  /\ nImport = 0
  /\ nKeeper = "k1"
  /\ nSaw = FALSE
  /\ nBase = 0
  /\ nEnded = FALSE
  /\ keeper = [k \in Keepers |->
       IF k = "k1" THEN [Empty("live") EXCEPT !.owner = "old"] ELSE Empty("off")]
  /\ link = [h \in Hosts |-> [k \in Keepers |-> IF k = "k1" THEN "ok" ELSE "none"]]
  /\ answer = [h \in Hosts |-> "none"]
  /\ unreadable = 0
  /\ records = [m \in Marks |-> <<>>]
  /\ relay = {}
  /\ assigned = "none"
  /\ recovering = FALSE
  /\ worker = "first"
  /\ holding = FALSE
  /\ quiesces = 0
  /\ typed = 0
  /\ delivered = 0
  /\ misdelivered = FALSE

\* The old Host reads again outside any move.
Serve ==
  /\ oReader' = "on"
  /\ oStep' = "none"
  /\ oMark' = 0
  /\ oKeeper' = "k1"

\* The connection breaks: the request or its answer is lost.
Lost(h, k) ==
  /\ link' = [link EXCEPT ![h][k] = IF @ = "ok" THEN "failed" ELSE @]
  /\ UNCHANGED <<keeper, unreadable>>

\* The answer arrives but the Host cannot decode it.
Unreadable ==
  /\ unreadable < MaxUnreadable
  /\ unreadable' = unreadable + 1
  /\ UNCHANGED <<keeper, link>>

NoAnswer(h, k) == Lost(h, k) \/ Unreadable

Discard ==
  /\ nStep' = "discarded"
  /\ nImport' = 0
  /\ applied' = [applied EXCEPT !["new"] = <<>>]

Open ==
  /\ nStep' = "reading"
  /\ nSaw' = TRUE
  /\ UNCHANGED <<nImport, applied>>

-----------------------------------------------------------------------------
\* The reader.

Read(h) ==
  /\ Reads(h)
  /\ taken < MaxBytes
  /\ taken' = taken + 1
  /\ applied' = [applied EXCEPT ![h] = Append(@, taken + 1)]
  /\ UNCHANGED <<alive, oldVars, newVars, netVars, moveVars, workerVars>>

-----------------------------------------------------------------------------
\* The old Host's quiesce.

\* The Worker holds input, accepts a key, and asks an eligible old Host to
\* quiesce: it serves the terminal, holds it in its one Keeper, and has no
\* second attachment.
Quiesce ==
  /\ worker = "first"
  /\ ~holding
  /\ quiesces < MaxQuiesces
  /\ Serving("old")
  /\ \E k \in Keepers:
       /\ Attached("old") = {k}
       /\ link["old"][k] = "ok"
       /\ keeper[k].owner = "old"
       /\ oKeeper' = k
  /\ oReader' = "pause"
  /\ oStep' = "pausing"
  /\ quiesces' = quiesces + 1
  /\ holding' = TRUE
  /\ typed' = typed + 1
  /\ UNCHANGED <<taken, applied, alive, oMark, newVars, netVars, moveVars,
                 worker, delivered, misdelivered>>

Park ==
  /\ alive["old"]
  /\ oReader = "pause"
  /\ ParkAtGround => AtGround(applied["old"])
  /\ oReader' = "parked"
  /\ UNCHANGED <<taken, applied, alive, oStep, oMark, oKeeper, newVars, netVars,
                 moveVars, workerVars>>

\* A quiesce refused as passing, or an export that failed: the reader reads on.
Withdraw ==
  /\ alive["old"]
  /\ oStep = "pausing"
  /\ Serve
  /\ UNCHANGED <<taken, applied, alive, newVars, netVars, moveVars, workerVars>>

\* Export the record, then mark the holding for the new Host. A mark that
\* cannot be sent is a refused one; a mark left unanswered counts as made.
Mark ==
  /\ alive["old"]
  /\ oStep = "pausing"
  /\ answer["old"] = "none"
  /\ oReader = "parked" \/ (~MarkAfterPark /\ oReader = "pause")
  /\ records' = [records EXCEPT ![quiesces] = applied["old"]]
  /\ IF link["old"][oKeeper] = "ok"
       THEN LET h == keeper[oKeeper] IN
            \/ /\ keeper' = [keeper EXCEPT ![oKeeper] =
                    IF MarkTakes(h) THEN [h EXCEPT !.mark = quiesces] ELSE h]
               /\ answer' = [answer EXCEPT !["old"] =
                    IF MarkTakes(h) THEN "ok" ELSE "refused"]
               /\ oStep' = "marking"
               /\ oMark' = quiesces
               /\ UNCHANGED <<link, unreadable, oReader, oKeeper>>
            \/ /\ Lost("old", oKeeper)
               /\ oStep' = "stopped"
               /\ oMark' = quiesces
               /\ UNCHANGED <<answer, oReader, oKeeper>>
       ELSE /\ Serve
            /\ UNCHANGED netVars
  /\ UNCHANGED <<taken, applied, alive, newVars, relay, assigned, recovering, workerVars>>

\* `resume` to the Keeper that holds the mark, at the mark's deadline or on the
\* Worker's ResumeTerminal. A holding released since, or another Host's under
\* a later claim, is refused as gone.
Resume ==
  /\ alive["old"]
  /\ oStep \in {"quiesced", "stopped"}
  /\ answer["old"] = "none"
  /\ link["old"][oKeeper] = "ok"
  /\ LET h == keeper[oKeeper] IN
     \/ /\ keeper' = [keeper EXCEPT ![oKeeper] =
             IF ResumeTakes(h, oMark) THEN [h EXCEPT !.mark = 0]
             ELSE IF ClaimedUnder(h, oMark) /\ ~ResumeRefusedAfterClaim
               THEN [h EXCEPT !.owner = "old", !.consumed = 0]
             ELSE h]
        /\ answer' = [answer EXCEPT !["old"] =
             IF ResumeTakes(h, oMark) THEN "resumed"
             ELSE IF ClaimedUnder(h, oMark)
               THEN IF ResumeRefusedAfterClaim THEN "claimed" ELSE "resumed"
             ELSE IF h.owner # "old" THEN "gone"
             ELSE "refused"]
        /\ oStep' = "resuming"
        /\ UNCHANGED <<link, unreadable>>
     \/ /\ Lost("old", oKeeper)
        /\ oStep' = "stopped"
        /\ UNCHANGED answer
  /\ UNCHANGED <<taken, applied, alive, oReader, oMark, oKeeper, newVars,
                 moveVars, workerVars>>

\* `resumed` reads again, and `claimed` or a holding that is gone reports the
\* terminal as moved; any other answer, or none, leaves the terminal stopped.
OldReply ==
  /\ answer["old"] # "none"
  /\ answer' = [answer EXCEPT !["old"] = "none"]
  /\ \/ /\ UNCHANGED <<keeper, link, unreadable>>
        /\ IF oStep = "marking" /\ answer["old"] = "ok"
             THEN /\ oStep' = "quiesced"
                  /\ relay' = relay \cup {oMark}
                  /\ UNCHANGED <<oReader, oMark, oKeeper>>
           ELSE IF oStep = "marking" \/ answer["old"] = "resumed"
             THEN /\ Serve
                  /\ UNCHANGED relay
           ELSE /\ oStep' = IF answer["old"] = "claimed" \/ (GoneIsClaimed /\ answer["old"] = "gone")
                             THEN "moved" ELSE "stopped"
                /\ UNCHANGED <<relay, oReader, oMark, oKeeper>>
     \/ /\ NoAnswer("old", oKeeper)
        /\ oStep' = "stopped"
        /\ UNCHANGED <<relay, oReader, oMark, oKeeper>>
  /\ UNCHANGED <<taken, applied, alive, newVars, records, assigned, recovering,
                 workerVars>>

\* Present only in the mutant that resumes at the deadline without an answer.
DeadlineResume ==
  /\ ~ResumeNeedsAnswer
  /\ alive["old"]
  /\ oStep \in {"quiesced", "stopped"}
  /\ answer["old"] = "none"
  /\ Serve
  /\ UNCHANGED <<taken, applied, alive, newVars, netVars, moveVars, workerVars>>

-----------------------------------------------------------------------------
\* The new Host's import.

\* RestoreTerminal: validate, `inspect` the current mark, pull, check, pack,
\* and create the gated threads. A failed inspect fails the restore, and a
\* second import of the holding is refused as moving.
Restore(m) ==
  /\ m \in relay
  /\ relay' = relay \ {m}
  /\ IF nStep \in {"none", "discarded"} /\ \E k \in Keepers: Inspectable(k, m)
       THEN \E k \in Keepers:
              /\ Inspectable(k, m)
              /\ nStep' = "restored"
              /\ nImport' = m
              /\ nKeeper' = k
              /\ nBase' = 0
              /\ applied' = [applied EXCEPT !["new"] = records[m]]
       ELSE UNCHANGED <<nStep, nImport, nKeeper, nBase, applied>>
  /\ UNCHANGED <<taken, alive, oldVars, nSaw, nEnded, netVars, records, assigned,
                 recovering, workerVars>>

\* The Worker's `assign`: the Keeper names the new Host as the claimant of the
\* orphaned holding under the mark the Worker minted, while no live Host may
\* claim it. The Worker assigns only in a Keeper that no other running Keeper
\* shares a holding with: a Host lost during a Keeper change fails the change,
\* which ends the second Keeper first.
Assign ==
  /\ assigned = "none"
  /\ alive["new"]
  /\ \E k \in Keepers:
       /\ keeper[k].state = "live"
       /\ keeper[k].owner = "old"
       /\ AssignNeedsOrphan => ~alive["old"]
       /\ keeper[k].mark = 0
       /\ \A j \in Keepers \ {k}: keeper[j].state = "live" => keeper[j].owner = "none"
       /\ keeper' = [keeper EXCEPT ![k].mark = Assigned]
       /\ assigned' = k
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, link, answer, unreadable,
                 records, relay, recovering, workerVars>>

\* RecoverTerminal: `inspect` the assigned mark, pull, check, pack, and create
\* the gated threads with an empty screen. A failed inspect fails the
\* recovery.
Recover ==
  /\ assigned # "none"
  /\ ~recovering
  /\ recovering' = TRUE
  /\ IF nStep \in {"none", "discarded"} /\ Inspectable(assigned, Assigned)
       THEN /\ nStep' = "restored"
            /\ nImport' = Assigned
            /\ nKeeper' = assigned
            /\ nBase' = taken
            /\ applied' = [applied EXCEPT !["new"] = <<>>]
       ELSE UNCHANGED <<nStep, nImport, nKeeper, nBase, applied>>
  /\ UNCHANGED <<taken, alive, oldVars, nSaw, nEnded, netVars, records, relay,
                 assigned, workerVars>>

\* `claim`, the commit.
Claim ==
  /\ alive["new"]
  /\ nStep = "restored"
  /\ answer["new"] = "none"
  /\ link["new"][nKeeper] = "ok"
  /\ LET h == keeper[nKeeper] IN
     \/ /\ keeper' = [keeper EXCEPT ![nKeeper] =
             IF ClaimTakes(h, nImport)
               THEN [h EXCEPT !.owner = "new", !.mark = 0, !.consumed = nImport]
               ELSE h]
        /\ answer' = [answer EXCEPT !["new"] =
             IF ClaimTakes(h, nImport) \/ ClaimedUnder(h, nImport)
               THEN "claimed" ELSE "refused"]
        /\ nStep' = "claiming"
        /\ UNCHANGED <<link, unreadable>>
     \/ /\ Lost("new", nKeeper)
        /\ UNCHANGED <<answer, nStep>>
  /\ UNCHANGED <<taken, applied, alive, oldVars, nImport, nKeeper, nSaw, nBase, nEnded,
                 moveVars, workerVars>>

\* `decline` before discarding, on DiscardImport or at the import's deadline.
Decline ==
  /\ alive["new"]
  /\ nStep \in {"restored", "refused"}
  /\ answer["new"] = "none"
  /\ IF link["new"][nKeeper] = "ok"
       THEN LET h == keeper[nKeeper] IN
            \/ /\ keeper' = [keeper EXCEPT ![nKeeper] =
                    IF h.owner = "old" /\ h.mark = nImport THEN [h EXCEPT !.mark = 0] ELSE h]
               /\ answer' = [answer EXCEPT !["new"] =
                    IF ClaimedUnder(h, nImport) THEN "claimed" ELSE "declined"]
               /\ nStep' = "declining"
               /\ UNCHANGED <<link, unreadable, nImport, applied>>
            \/ /\ Lost("new", nKeeper)
               /\ Discard
               /\ UNCHANGED answer
       ELSE /\ Discard
            /\ UNCHANGED netVars
  /\ UNCHANGED <<taken, alive, oldVars, nKeeper, nSaw, nBase, nEnded, moveVars,
                 workerVars>>

\* Whichever answer first shows claimed completes the claim.
NewReply ==
  /\ answer["new"] # "none"
  /\ answer' = [answer EXCEPT !["new"] = "none"]
  /\ \/ /\ UNCHANGED <<keeper, link, unreadable>>
        /\ IF answer["new"] = "claimed"
             THEN Open
           ELSE IF nStep = "claiming"
             THEN /\ nStep' = "refused"
                  /\ UNCHANGED <<nImport, nSaw, applied>>
           ELSE /\ Discard
                /\ UNCHANGED nSaw
     \/ /\ NoAnswer("new", nKeeper)
        /\ IF nStep = "claiming"
             THEN /\ nStep' = IF ReadAfterClaimed THEN "restored" ELSE "reading"
                  /\ UNCHANGED <<nImport, nSaw, applied>>
           ELSE /\ Discard
                /\ UNCHANGED nSaw
  /\ UNCHANGED <<taken, alive, oldVars, nKeeper, nBase, nEnded, moveVars, workerVars>>

-----------------------------------------------------------------------------
\* Keepers.

Holdable(h) ==
  \/ (Serving(h) /\ (h = "new" => ~nEnded))
  \/ ~HoldOnlyRead /\ h = "old" /\ oStep \in QuiesceSteps

\* `hold` after AttachKeeper, or once a quiesced terminal reads again.
Hold(h, k) ==
  /\ alive[h]
  /\ keeper[k].state = "live"
  /\ link[h][k] = "ok"
  /\ keeper[k].owner = "none"
  /\ Holdable(h)
  /\ keeper' = [keeper EXCEPT ![k].owner = h]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, link, answer, unreadable,
                 moveVars, workerVars>>

\* The program ends once the new Host has read its whole output: that Host
\* releases its holding in every Keeper that answers it, and a Keeper that
\* lets a holding go forgets the claim with it.
End ==
  /\ Serving("new")
  /\ ~nEnded
  /\ taken = MaxBytes
  /\ nEnded' = TRUE
  /\ keeper' = [k \in Keepers |->
       IF keeper[k].owner = "new" /\ link["new"][k] = "ok"
         THEN Empty(keeper[k].state) ELSE keeper[k]]
  /\ UNCHANGED <<taken, applied, alive, oldVars, nStep, nImport, nKeeper, nSaw, nBase,
                 link, answer, unreadable, moveVars, workerVars>>

\* The Worker starts the second Keeper, registers each running Host, and sends
\* it AttachKeeper.
StartSecondKeeper ==
  /\ keeper["k2"].state = "off"
  /\ keeper' = [keeper EXCEPT !["k2"].state = "live"]
  /\ link' = [h \in Hosts |-> [link[h] EXCEPT !["k2"] = IF alive[h] THEN "ok" ELSE "none"]]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, answer, unreadable,
                 moveVars, workerVars>>

\* A Keeper ends: it crashes, or the Worker ends it. Its duplicates close, so
\* its holding is gone, and every Host loses its link.
KeeperEnds(k) ==
  /\ keeper[k].state = "live"
  /\ keeper' = [keeper EXCEPT ![k] = Empty("ended")]
  /\ link' = [h \in Hosts |-> [link[h] EXCEPT ![k] = "none"]]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, answer, unreadable,
                 moveVars, workerVars>>

KeeperCrash == \E k \in Keepers: KeeperEnds(k)

\* The Worker ends a Keeper that missed a Host's deadline.
WorkerEndsKeeper ==
  \E k \in Keepers: (\E h \in Hosts: link[h][k] = "failed") /\ KeeperEnds(k)

-----------------------------------------------------------------------------
\* The Worker.

\* Held input goes to the Host the move settled on: the new Host once it has
\* seen claimed, or the old Host once it reads again.
Release ==
  /\ worker = "first"
  /\ holding
  /\ \E h \in Hosts:
       /\ IF h = "new" THEN nSaw /\ Serving("new") ELSE Serving("old")
       /\ misdelivered' = (misdelivered \/ Reads(Other(h)))
  /\ holding' = FALSE
  /\ delivered' = typed
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, netVars, moveVars,
                 worker, quiesces, typed>>

\* DropTerminal, only after the new Host has seen claimed. The old Host refuses
\* it as moving until it has seen that too, while the Keeper that holds its
\* mark answers. A replacement Worker drops once the holding's new owner
\* reports the terminal running, which it does only after it has seen claimed.
Drop ==
  /\ IF DropAfterNewClaimed THEN nSaw ELSE nSaw \/ oStep = "moved"
  /\ alive["old"]
  /\ answer["old"] = "none"
  /\ \/ oStep = "moved"
     \/ (oStep \in {"quiesced", "stopped"} /\ link["old"][oKeeper] # "ok")
  /\ oReader' = "off"
  /\ oStep' = "dropped"
  /\ oMark' = 0
  /\ oKeeper' = "k1"
  /\ applied' = [applied EXCEPT !["old"] = <<>>]
  /\ UNCHANGED <<taken, alive, newVars, netVars, moveVars, workerVars>>

\* ResumeTerminal without the Keeper: only after the Keeper holding the mark
\* has ended and the new Host discarded its import without seeing claimed.
ResumeWithoutKeeper ==
  /\ alive["old"]
  /\ oStep \in {"quiesced", "stopped", "moved"}
  /\ answer["old"] = "none"
  /\ keeper[oKeeper].state = "ended"
  /\ alive["new"]
  /\ nStep \in {"none", "discarded"}
  /\ ~nSaw
  /\ Serve
  /\ UNCHANGED <<taken, applied, alive, newVars, netVars, moveVars, workerVars>>

\* The first Worker crashes, losing the keys it held, and a replacement runs.
WorkerCrash ==
  /\ worker = "first"
  /\ worker' = "second"
  /\ holding' = FALSE
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, netVars, moveVars,
                 quiesces, typed, delivered, misdelivered>>

-----------------------------------------------------------------------------
\* Host crashes. A Host's end orphans the holdings it owns, and a holding
\* forgets the claim from the old Host once that Host ends.

OldCrash ==
  /\ alive["old"]
  /\ alive' = [alive EXCEPT !["old"] = FALSE]
  /\ oReader' = "off"
  /\ oStep' = "none"
  /\ oMark' = 0
  /\ oKeeper' = "k1"
  /\ applied' = [applied EXCEPT !["old"] = <<>>]
  /\ answer' = [answer EXCEPT !["old"] = "none"]
  /\ link' = [link EXCEPT !["old"] = [k \in Keepers |-> "none"]]
  /\ keeper' = [k \in Keepers |->
       IF keeper[k].owner = "new" THEN [keeper[k] EXCEPT !.consumed = 0] ELSE keeper[k]]
  /\ UNCHANGED <<taken, newVars, unreadable, moveVars, workerVars>>

NewCrash ==
  /\ alive["new"]
  /\ alive' = [alive EXCEPT !["new"] = FALSE]
  /\ nStep' = "none"
  /\ nImport' = 0
  /\ nKeeper' = "k1"
  /\ applied' = [applied EXCEPT !["new"] = <<>>]
  /\ answer' = [answer EXCEPT !["new"] = "none"]
  /\ link' = [link EXCEPT !["new"] = [k \in Keepers |-> "none"]]
  /\ relay' = {}
  /\ UNCHANGED <<taken, oldVars, nSaw, nBase, nEnded, keeper, unreadable, records,
                 assigned, recovering, workerVars>>

-----------------------------------------------------------------------------

Next ==
  \/ \E h \in Hosts: Read(h)
  \/ Quiesce
  \/ Park
  \/ Withdraw
  \/ Mark
  \/ Resume
  \/ OldReply
  \/ DeadlineResume
  \/ \E m \in Marks: Restore(m)
  \/ Assign
  \/ Recover
  \/ Claim
  \/ Decline
  \/ NewReply
  \/ \E h \in Hosts, k \in Keepers: Hold(h, k)
  \/ End
  \/ StartSecondKeeper
  \/ KeeperCrash
  \/ WorkerEndsKeeper
  \/ Release
  \/ Drop
  \/ ResumeWithoutKeeper
  \/ WorkerCrash
  \/ OldCrash
  \/ NewCrash

\* The proposal's progress assumptions: a quiesce settles within its second,
\* answers arrive or are lost, each deadline passes, and a Worker runs, ending
\* a Keeper that missed a deadline and resuming without it.
Fairness ==
  /\ WF_vars(Withdraw)
  /\ WF_vars(Mark)
  /\ WF_vars(Resume)
  /\ WF_vars(OldReply)
  /\ WF_vars(Decline)
  /\ WF_vars(NewReply)
  /\ WF_vars(WorkerEndsKeeper)
  /\ WF_vars(ResumeWithoutKeeper)

Spec == Init /\ [][Next]_vars /\ Fairness

-----------------------------------------------------------------------------

TypeOK ==
  /\ taken \in 0..MaxBytes
  /\ applied \in [Hosts -> Seq(1..MaxBytes)]
  /\ alive \in [Hosts -> BOOLEAN]
  /\ oReader \in {"on", "pause", "parked", "off"}
  /\ oStep \in {"none", "dropped", "moved"} \cup QuiesceSteps
  /\ oMark \in 0..MaxQuiesces
  /\ oKeeper \in Keepers
  /\ nStep \in {"none", "restored", "claiming", "refused", "declining", "reading", "discarded"}
  /\ nImport \in 0..Assigned
  /\ nKeeper \in Keepers
  /\ nSaw \in BOOLEAN
  /\ nBase \in 0..MaxBytes
  /\ nEnded \in BOOLEAN
  /\ keeper \in [Keepers -> KeeperStates]
  /\ link \in [Hosts -> [Keepers -> {"none", "ok", "failed"}]]
  /\ answer \in [Hosts -> {"none", "ok", "refused", "resumed", "claimed", "gone", "declined"}]
  /\ unreadable \in 0..MaxUnreadable
  /\ records \in [Marks -> Seq(1..MaxBytes)]
  /\ relay \subseteq Marks
  /\ assigned \in Keepers \cup {"none"}
  /\ recovering \in BOOLEAN
  /\ worker \in {"first", "second"}
  /\ holding \in BOOLEAN
  /\ quiesces \in 0..MaxQuiesces
  /\ typed \in 0..MaxQuiesces
  /\ delivered \in 0..typed
  /\ misdelivered \in BOOLEAN

\* At most one Host reads the terminal, and no running Keeper names another
\* Host as its owner while it does: either it is the owner, or the Keeper has
\* ended and the Worker resumed it.
OneReader ==
  /\ ~(Reads("old") /\ Reads("new"))
  /\ \A h \in Hosts, k \in Keepers:
       Reads(h) /\ keeper[k].state = "live" => keeper[k].owner \in {"none", h}

\* The reading Host has applied every byte taken from the pipe, a restored
\* record's included, once and in order, so its bytes followed by the pipe's
\* are the program's output. A recovered terminal has applied every byte taken
\* since its recovery began, once and in order.
NoLossOrRepeat ==
  /\ Reads("old") => applied["old"] = Taken
  /\ Reads("new") => applied["new"] = TakenAfter(nBase)

\* No record ends inside a sequence.
RecordsEndAtGround == \A m \in Marks: AtGround(records[m])

\* Held keys reach only a Host that is the terminal's one reader, each once;
\* while the first Worker lives, every key it accepted is held or delivered.
KeysOnce ==
  /\ ~misdelivered
  /\ worker = "first" /\ ~holding => delivered = typed

\* From the export until it reads again or drops the terminal, the old Host
\* keeps exactly the state it exported, so an abort leaves its state plus what
\* it reads afterwards.
AbortRestoresOld ==
  alive["old"] /\ oStep \in {"marking", "quiesced", "resuming", "stopped", "moved"}
    => applied["old"] = records[oMark]

\* The new Host reads only after it has seen claimed, and the old Host never
\* reads after that.
OnlyClaimCommits ==
  /\ Reads("new") => nSaw
  /\ nSaw => ~Reads("old")

\* A holding the old Host marked and finds gone was claimed, so the terminal is
\* the new Host's and the old one may only drop its copy.
GoneOnlyAfterClaim == answer["old"] = "gone" => nSaw

\* Every answer of the Keeper settles the quiesce. A terminal stays stopped only
\* after one that was lost or unreadable: the next one settles it, or the Worker
\* drops it or resumes it without that Keeper.
KeeperSettles ==
  oStep = "stopped" => link["old"][oKeeper] # "ok" \/ unreadable > 0

\* A running Keeper's holding names a Host that reads the terminal or may read
\* it through that Keeper: the old Host while its quiesce there is unsettled,
\* and the new Host through the Keeper it claimed in until it discards. A
\* claim whose answer the new Host lost names it until the Worker ends that
\* Keeper. An orphaned holding names no one.
HoldingsNameReaders ==
  \A k \in Keepers:
    keeper[k].state = "live" /\ ~Orphaned(k) =>
      /\ keeper[k].owner = "old" =>
           Serving("old") \/ (oStep \in QuiesceSteps /\ oKeeper = k)
      /\ keeper[k].owner = "new" =>
           \/ nStep = "reading"
           \/ nStep \in {"restored", "claiming", "refused", "declining", "discarded"}
                /\ nKeeper = k

\* A Host keeps a copy of the terminal through which it reads it or may read
\* it later: the old Host until it drops the terminal, and the new Host from
\* its restore until it discards the import.
Keeps(h) ==
  /\ alive[h]
  /\ IF h = "old" THEN oStep # "dropped" ELSE nStep \notin {"none", "discarded"}

\* While both Hosts run, one of them keeps a copy, so no drop or discard
\* leaves a terminal that neither can read.
ReaderRemains == alive["old"] /\ alive["new"] => Keeps("old") \/ Keeps("new")

HasReader == Reads("old") \/ Reads("new")
HostEnded == ~alive["old"] \/ ~alive["new"]

\* If neither Host crashes and a Worker runs, the terminal again has a reader.
Progress == ~HasReader ~> (HasReader \/ HostEnded)

=============================================================================
