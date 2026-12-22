------------------------ MODULE TerminalHostHandover ------------------------
EXTENDS Naturals, Sequences

\* Checks the move of one terminal from an old Terminal Host to a new one under
\* the H1 design of the Host handover proposal
\* (proposals/platform/host-handover.md: "How a terminal moves", "The Keeper
\* protocol", "The Host's side", and "The move's model"), and its recovery
\* into the new Host after the old Host ended under the H2 design ("H2
\* design"). It covers that section's invariants: one reader, no loss or
\* repeat wherever in a sequence the reader stopped, each held key once, an
\* abort that restores the old Host, only a claim committing, holdings that
\* name only Hosts that may read, and a reader that remains while both Hosts
\* run. It also covers that every quiesce settles, since the old Host exports
\* one terminal at a time and an unsettled one holds back every other: a
\* Keeper that answers settles it, and one that does not is never ended for
\* that, so the terminal reads again without it and both Hosts attach it
\* again.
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
\* NewReply read a Keeper answer; ReadLate is the Keeper reading a request
\* after its Host gave it up; Attach is DetachKeeper and AttachKeeper for a
\* link that failed, with the `hold` or `release` that follows; TakeBack is
\* DetachKeeper for a terminal the Keeper counts as claimed though the new
\* Host discarded it; Hold is `hold` after AttachKeeper or a resume; End is
\* the program's end on the new Host, with the `release` that goes before it;
\* Drop is DropTerminal, from the Worker or from a replacement that adopted
\* the Hosts; ResumeWithoutKeeper is ResumeTerminal made without the Keeper;
\* Release sends the Worker's held input.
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
\* leaves the link up. A Keeper that is stalled misses a request's deadline,
\* which fails the link too, and may read that request at any later moment, or
\* never, until the Host attaches it again. Both deadlines are members of the
\* Worker's requests and may pass at any moment, and the new Host may claim or
\* decline whenever it holds an import, which covers every order in which the
\* Worker's requests and the deadlines arrive. The Worker acts on facts the
\* Hosts publish, so a lost Worker request only delays it.
\*
\* The pipe holds the program's whole output from the start. No reader has to
\* read, so this covers every moment at which the program writes it.
\*
\* Bounds: one terminal whose output is two bytes forming one sequence, so a
\* reader stops before, inside, or after it; two quiesces with one Keeper, or
\* one quiesce while a second Keeper may start at any moment, each quiesce
\* holding one key; one assignment; one undecodable answer; each Host, Keeper,
\* and the first Worker crash at most once. The Worker assigns only once the Keeper has seen the old Host end,
\* which for a hung Host follows the Worker ending it, and sends
\* RecoverTerminal after the assignment. Left out: a
\* lost `inspect`, which fails the restore like a missing mark; lost `hold`
\* and `release` answers; the program's end anywhere but on the new Host: one
\* that ends during a quiesce ends for the Host that reads it next, and an
\* end on the old Host outside a quiesce leaves no move to settle; the Keeper
\* change's status comparison, so a Keeper leaves only by ending; the writer
\* and signal waits and the size limits, which refuse a quiesce like a
\* withdrawn pause; a third Keeper or Host, and with it what becomes of a
\* terminal the new Host read before it ended, which recovers like the old
\* Host's; the old Host's end while the new Host owns a holding it discarded,
\* which leaves that terminal without a Host; moves started by a replacement
\* Worker or back to the old Host; lost Worker requests; an AttachKeeper that
\* fails, which leaves that Host without the Keeper until the next one; and
\* settled terminals, which move as a record with no mark, Keeper, or claim.
\*
\* Claims: the proposal's TH-028 to TH-034 join the runtime model with the
\* behavior they state; until then this model maps to no runtime claim.
\*
\* The fifteen design flags are TRUE in the checked configuration; each mutant
\* configuration sets one to FALSE.

CONSTANTS
  MaxBytes,                 \* output bytes in the pipe
  SequenceStart,            \* the first byte of the one two-byte sequence
  MaxQuiesces,              \* QuiesceTerminal requests; each mints one mark id
  MaxUnreadable,            \* Keeper answers a Host cannot decode
  SecondKeeper,             \* a second Keeper starts
  ClaimNeedsMark,           \* a claim needs a mark for the claimant
  ClaimNeedsCurrentMark,    \* a claim needs the holding's current mark
  ResumeRefusedAfterClaim,  \* a resume after a claim is answered claimed
  MarkAfterPark,            \* the old Host marks only after its reader parked
  CarryUnfinished,          \* a record carries the sequence its reader stopped inside
  ReadAfterClaimed,         \* the new Host reads only after seeing claimed
  ResumeNeedsAnswer,        \* the old Host reads again only on resumed
  HoldOnlyRead,             \* a Host holds only a terminal it reads
  DropAfterNewClaimed,      \* the drop follows the new Host's claimed
  AssignNeedsOrphan,        \* the Keeper assigns only a holding whose owner ended
  GoneIsClaimed,            \* a resume that finds the holding gone reads as claimed
  ResumeNeedsDiscard,       \* a resume without the Keeper follows the new Host's discard
  AttachSettles,            \* a Host that attaches again settles what its link left
  AttachEndsEarlier,        \* nothing sent on a failed link is read after the next attachment
  EndedHostsRefused         \* the Keeper refuses what a Host sent once that Host ended

Hosts == {"old", "new"}
Keepers == {"k1", "k2"}
Marks == 1..MaxQuiesces
\* The mark the Worker mints for its one assignment.
Assigned == MaxQuiesces + 1
Other(h) == IF h = "old" THEN "new" ELSE "old"

\* A Keeper's process state and its one holding. `consumed` is the mark a
\* claim from the old Host consumed, which the holding remembers until the old
\* Host ends. The Keeper marks a holding `orphan` once its owner has ended.
KeeperStates ==
  [state: {"off", "live", "ended"}, owner: {"none", "old", "new"},
   mark: 0..Assigned, consumed: 0..Assigned, orphan: BOOLEAN]

Empty(state) ==
  [state |-> state, owner |-> "none", mark |-> 0, consumed |-> 0, orphan |-> FALSE]
HeldBy(h) == [Empty("live") EXCEPT !.owner = h]

\* A request a Host gave up that its Keeper has not read, or none.
NoRequest == [kind |-> "none", mark |-> 0]
Requests ==
  {NoRequest} \cup [kind: {"mark", "resume", "claim", "decline"}, mark: 1..Assigned]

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
  late,          \* the request each failed connection left for its Keeper to read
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
netVars == <<keeper, link, late, answer, unreadable>>
moveVars == <<records, relay, assigned, recovering>>
workerVars == <<worker, holding, quiesces, typed, delivered, misdelivered>>
vars == <<taken, applied, alive, oldVars, newVars, netVars, moveVars, workerVars>>

Taken == [i \in 1..taken |-> i]
\* The bytes taken after the first `base` of them.
TakenAfter(base) == [i \in 1..(taken - base) |-> base + i]
\* The bytes up to the sequence they stop inside.
Finished(bytes) ==
  IF bytes # <<>> /\ bytes[Len(bytes)] = SequenceStart
    THEN SubSeq(bytes, 1, Len(bytes) - 1) ELSE bytes

\* A Host's reader runs: it takes the next output from the pipe.
Reads(h) ==
  /\ alive[h]
  /\ IF h = "old" THEN oReader \in {"on", "pause"} ELSE nStep = "reading"

\* A Host serves the terminal outside any move: it reads and takes input.
Serving(h) ==
  /\ alive[h]
  /\ IF h = "old" THEN oReader = "on" /\ oStep = "none" ELSE nStep = "reading"

QuiesceSteps == {"pausing", "marking", "quiesced", "resuming", "stopped"}
ImportSteps == {"restored", "claiming", "refused", "declining"}
Attached(h) == {k \in Keepers : link[h][k] # "none"}

\* The new Host has no import and never saw claimed, or it ended before that:
\* it never reads the terminal of the move under way.
GivenUp == nStep \in {"none", "discarded"} /\ ~nSaw

-----------------------------------------------------------------------------
\* The Keeper's requests, whenever it reads them.

MarkTakes(h) == h.owner = "old" /\ h.mark = 0
ResumeTakes(h, m) == h.owner = "old" /\ h.mark \in {0, m}
ClaimedUnder(h, m) == h.owner = "new" /\ h.consumed = m
ClaimTakes(h, m) ==
  /\ h.owner = "old"
  /\ IF h.mark = 0 THEN ~ClaimNeedsMark ELSE h.mark = m \/ ~ClaimNeedsCurrentMark
Inspectable(k, m) ==
  link["new"][k] = "ok" /\ keeper[k].owner = "old" /\ keeper[k].mark = m

\* The holding `h` after a request that names mark `m`.
After(h, kind, m) ==
  CASE kind = "mark" /\ MarkTakes(h) -> [h EXCEPT !.mark = m]
    [] kind = "resume" /\ ResumeTakes(h, m) -> [h EXCEPT !.mark = 0]
    [] kind = "resume" /\ ClaimedUnder(h, m) /\ ~ResumeRefusedAfterClaim ->
         [h EXCEPT !.owner = "old", !.consumed = 0]
    [] kind = "claim" /\ ClaimTakes(h, m) -> [HeldBy("new") EXCEPT !.consumed = m]
    [] kind = "decline" /\ h.owner = "old" /\ h.mark = m -> [h EXCEPT !.mark = 0]
    [] OTHER -> h

\* The answer to that request. A resume finds a holding gone when its new
\* owner released it since, or claimed it under a later mark.
Reply(h, kind, m) ==
  CASE kind = "mark" -> IF MarkTakes(h) THEN "ok" ELSE "refused"
    [] kind = "resume" ->
         IF ResumeTakes(h, m) THEN "resumed"
         ELSE IF ClaimedUnder(h, m)
           THEN IF ResumeRefusedAfterClaim THEN "claimed" ELSE "resumed"
         ELSE IF h.owner # "old" THEN "gone"
         ELSE "refused"
    [] kind = "claim" -> IF ClaimTakes(h, m) \/ ClaimedUnder(h, m) THEN "claimed" ELSE "refused"
    [] kind = "decline" -> IF ClaimedUnder(h, m) THEN "claimed" ELSE "declined"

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
  /\ late = [h \in Hosts |-> [k \in Keepers |-> NoRequest]]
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

\* The Keeper reads the request in time, and its answer travels.
Asks(h, k, kind, m) ==
  /\ keeper' = [keeper EXCEPT ![k] = After(@, kind, m)]
  /\ answer' = [answer EXCEPT ![h] = Reply(keeper[k], kind, m)]
  /\ UNCHANGED <<link, late, unreadable>>

\* The Keeper does not read the request before its deadline, which fails the
\* link; it may read it later.
Misses(h, k, kind, m) ==
  /\ link' = [link EXCEPT ![h][k] = "failed"]
  /\ late' = [late EXCEPT ![h][k] = [kind |-> kind, mark |-> m]]
  /\ UNCHANGED <<keeper, answer, unreadable>>

\* The answer is lost with its connection.
Lost(h, k) ==
  /\ link' = [link EXCEPT ![h][k] = IF @ = "ok" THEN "failed" ELSE @]
  /\ UNCHANGED <<keeper, late, unreadable>>

\* The answer arrives but the Host cannot decode it.
Unreadable ==
  /\ unreadable < MaxUnreadable
  /\ unreadable' = unreadable + 1
  /\ UNCHANGED <<keeper, link, late>>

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

\* The reader parks wherever the output it has read ends.
Park ==
  /\ alive["old"]
  /\ oReader = "pause"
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
       THEN /\ \/ /\ Asks("old", oKeeper, "mark", quiesces)
                  /\ oStep' = "marking"
               \/ /\ Misses("old", oKeeper, "mark", quiesces)
                  /\ oStep' = "stopped"
            /\ oMark' = quiesces
            /\ UNCHANGED <<oReader, oKeeper>>
       ELSE /\ Serve
            /\ UNCHANGED netVars
  /\ UNCHANGED <<taken, applied, alive, newVars, relay, assigned, recovering, workerVars>>

\* `resume` to the Keeper that holds the mark, at the mark's deadline or on the
\* Worker's ResumeTerminal.
Resume ==
  /\ alive["old"]
  /\ oStep \in {"quiesced", "stopped"}
  /\ answer["old"] = "none"
  /\ link["old"][oKeeper] = "ok"
  /\ \/ /\ Asks("old", oKeeper, "resume", oMark)
        /\ oStep' = "resuming"
     \/ /\ Misses("old", oKeeper, "resume", oMark)
        /\ oStep' = "stopped"
  /\ UNCHANGED <<taken, applied, alive, oReader, oMark, oKeeper, newVars,
                 moveVars, workerVars>>

\* `resumed` reads again, and `claimed` or a holding that is gone reports the
\* terminal as moved; any other answer, or none, leaves the terminal stopped.
OldReply ==
  /\ answer["old"] # "none"
  /\ answer' = [answer EXCEPT !["old"] = "none"]
  /\ \/ /\ UNCHANGED <<keeper, link, late, unreadable>>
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
              /\ applied' = [applied EXCEPT !["new"] =
                   IF CarryUnfinished THEN records[m] ELSE Finished(records[m])]
       ELSE UNCHANGED <<nStep, nImport, nKeeper, nBase, applied>>
  /\ UNCHANGED <<taken, alive, oldVars, nSaw, nEnded, netVars, records, assigned,
                 recovering, workerVars>>

\* The Worker's `assign`: the Keeper names the new Host as the claimant of the
\* orphaned holding under the mark the Worker minted, in place of a mark the
\* old Host left, whose import can then no longer claim. The Worker assigns
\* only in a Keeper that no other running Keeper shares a holding with: a Host
\* lost during a Keeper change fails the change, which ends the second Keeper
\* first.
Assign ==
  /\ assigned = "none"
  /\ alive["new"]
  /\ \E k \in Keepers:
       /\ keeper[k].state = "live"
       /\ keeper[k].owner = "old"
       /\ AssignNeedsOrphan => keeper[k].orphan
       /\ \A j \in Keepers \ {k}: keeper[j].state = "live" => keeper[j].owner = "none"
       /\ keeper' = [keeper EXCEPT ![k].mark = Assigned]
       /\ assigned' = k
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, link, late, answer, unreadable,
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
  /\ \/ /\ Asks("new", nKeeper, "claim", nImport)
        /\ nStep' = "claiming"
     \/ /\ Misses("new", nKeeper, "claim", nImport)
        /\ UNCHANGED nStep
  /\ UNCHANGED <<taken, applied, alive, oldVars, nImport, nKeeper, nSaw, nBase, nEnded,
                 moveVars, workerVars>>

\* `decline` before discarding, on DiscardImport or at the import's deadline.
\* Without an answer the import is discarded all the same: a claim the Keeper
\* reads later leaves a holding no Host reads, which the old Host takes back.
Decline ==
  /\ alive["new"]
  /\ nStep \in {"restored", "refused"}
  /\ answer["new"] = "none"
  /\ IF link["new"][nKeeper] = "ok"
       THEN \/ /\ Asks("new", nKeeper, "decline", nImport)
               /\ nStep' = "declining"
               /\ UNCHANGED <<nImport, applied>>
            \/ /\ Misses("new", nKeeper, "decline", nImport)
               /\ Discard
       ELSE /\ Discard
            /\ UNCHANGED netVars
  /\ UNCHANGED <<taken, alive, oldVars, nKeeper, nSaw, nBase, nEnded, moveVars,
                 workerVars>>

\* Whichever answer first shows claimed completes the claim.
NewReply ==
  /\ answer["new"] # "none"
  /\ answer' = [answer EXCEPT !["new"] = "none"]
  /\ \/ /\ UNCHANGED <<keeper, link, late, unreadable>>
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
  /\ keeper' = [keeper EXCEPT ![k] = HeldBy(h)]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, link, late, answer, unreadable,
                 moveVars, workerVars>>

\* The Keeper reads a request its Host gave up, and nobody takes the answer.
ReadLate(h, k) ==
  /\ late[h][k] # NoRequest
  /\ late' = [late EXCEPT ![h][k] = NoRequest]
  /\ keeper' = [keeper EXCEPT ![k] = After(@, late[h][k].kind, late[h][k].mark)]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, link, answer, unreadable,
                 moveVars, workerVars>>

\* The holding `held` once Host `h` attached its Keeper again. It holds a
\* terminal it reads, which drops a mark of a move it gave up and undoes a
\* claim the new Host never saw, and it releases one that ended.
Settled(h, held) ==
  IF Holdable(h)
    THEN IF held.owner = h THEN [held EXCEPT !.mark = 0]
         ELSE IF held.owner = "none" \/ (h = "old" /\ held.consumed # 0) THEN HeldBy(h)
         ELSE held
  ELSE IF h = "new" /\ nEnded /\ held.owner = "new" THEN Empty("live")
  ELSE held

\* The Worker has a Host attach a Keeper whose link failed, or that it
\* detached to take a terminal back. A Host refuses to detach the Keeper of a
\* move it has not settled.
Attach(h, k) ==
  /\ alive[h]
  /\ keeper[k].state = "live"
  /\ link[h][k] # "ok"
  /\ IF h = "old"
       THEN oStep \notin QuiesceSteps /\ (link[h][k] = "none" => oStep = "none")
       ELSE nStep \notin ImportSteps \/ nKeeper # k
  /\ link' = [link EXCEPT ![h][k] = "ok"]
  /\ late' = IF AttachEndsEarlier THEN [late EXCEPT ![h][k] = NoRequest] ELSE late
  /\ keeper' = IF AttachSettles THEN [keeper EXCEPT ![k] = Settled(h, @)] ELSE keeper
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, answer, unreadable, moveVars,
                 workerVars>>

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
                 link, late, answer, unreadable, moveVars, workerVars>>

\* The Worker starts the second Keeper, registers each running Host, and sends
\* it AttachKeeper.
StartSecondKeeper ==
  /\ SecondKeeper
  /\ keeper["k2"].state = "off"
  /\ keeper' = [keeper EXCEPT !["k2"].state = "live"]
  /\ link' = [h \in Hosts |-> [link[h] EXCEPT !["k2"] = IF alive[h] THEN "ok" ELSE "none"]]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, late, answer, unreadable,
                 moveVars, workerVars>>

\* A Keeper ends: it crashes, or the Worker retires it once another holds what
\* it holds; one that misses deadlines is never ended for that. Its duplicates
\* close, so its holding is gone, and every Host loses its link.
KeeperEnds(k) ==
  /\ keeper[k].state = "live"
  /\ keeper' = [keeper EXCEPT ![k] = Empty("ended")]
  /\ link' = [h \in Hosts |-> [link[h] EXCEPT ![k] = "none"]]
  /\ late' = [h \in Hosts |-> [late[h] EXCEPT ![k] = NoRequest]]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, answer, unreadable,
                 moveVars, workerVars>>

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

\* ResumeTerminal without the Keeper: only once the old Host has no answering
\* link to the Keeper that holds the mark, which has ended, missed a deadline,
\* or was detached, and after the new Host discarded its import without seeing
\* claimed. The Worker then gives the record up.
ResumeWithoutKeeper ==
  /\ alive["old"]
  /\ oStep \in {"quiesced", "stopped", "moved"}
  /\ answer["old"] = "none"
  /\ link["old"][oKeeper] # "ok"
  /\ ResumeNeedsDiscard => GivenUp
  /\ Serve
  /\ relay' = relay \ {oMark}
  /\ UNCHANGED <<taken, applied, alive, newVars, netVars, records, assigned, recovering,
                 workerVars>>

\* DetachKeeper for a terminal the old Host reports as moved though the new
\* Host discarded it: the claim came too late, or that Host ended. The old
\* Host then resumes it without the Keeper, attaches that again, and holds it.
TakeBack ==
  /\ alive["old"]
  /\ oStep = "moved"
  /\ link["old"][oKeeper] = "ok"
  /\ GivenUp
  /\ link' = [link EXCEPT !["old"][oKeeper] = "none"]
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, keeper, late, answer, unreadable,
                 moveVars, workerVars>>

\* The first Worker crashes, losing the keys it held, and a replacement runs.
WorkerCrash ==
  /\ worker = "first"
  /\ worker' = "second"
  /\ holding' = FALSE
  /\ UNCHANGED <<taken, applied, alive, oldVars, newVars, netVars, moveVars,
                 quiesces, typed, delivered, misdelivered>>

-----------------------------------------------------------------------------
\* Host crashes. A Host's end orphans the holdings it owns, a holding forgets
\* the claim from the old Host once that Host ends, and what an ended Host sent
\* takes nothing more.

LateAfter(h) ==
  IF EndedHostsRefused THEN [late EXCEPT ![h] = [k \in Keepers |-> NoRequest]] ELSE late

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
  /\ late' = LateAfter("old")
  /\ keeper' = [k \in Keepers |->
       IF keeper[k].owner = "old" THEN [keeper[k] EXCEPT !.orphan = TRUE]
       ELSE IF keeper[k].owner = "new" THEN [keeper[k] EXCEPT !.consumed = 0]
       ELSE keeper[k]]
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
  /\ late' = LateAfter("new")
  /\ keeper' = [k \in Keepers |->
       IF keeper[k].owner = "new" THEN [keeper[k] EXCEPT !.orphan = TRUE] ELSE keeper[k]]
  /\ relay' = {}
  /\ UNCHANGED <<taken, oldVars, nSaw, nBase, nEnded, unreadable, records, assigned,
                 recovering, workerVars>>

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
  \/ \E h \in Hosts, k \in Keepers: Hold(h, k) \/ ReadLate(h, k) \/ Attach(h, k)
  \/ End
  \/ StartSecondKeeper
  \/ \E k \in Keepers: KeeperEnds(k)
  \/ Release
  \/ Drop
  \/ ResumeWithoutKeeper
  \/ TakeBack
  \/ WorkerCrash
  \/ OldCrash
  \/ NewCrash

\* The proposal's progress assumptions: a quiesce settles within its second,
\* answers arrive or are lost, each deadline passes, and a Worker runs, which
\* resumes a terminal without a Keeper that missed a deadline and has the old
\* Host attach that Keeper again. Nothing assumes that the Keeper ever reads
\* what it missed.
Fairness ==
  /\ WF_vars(Withdraw)
  /\ WF_vars(Mark)
  /\ WF_vars(Resume)
  /\ WF_vars(OldReply)
  /\ WF_vars(Decline)
  /\ WF_vars(NewReply)
  /\ WF_vars(ResumeWithoutKeeper)
  /\ WF_vars(TakeBack)
  /\ \A k \in Keepers: WF_vars(Attach("old", k))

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
  /\ late \in [Hosts -> [Keepers -> Requests]]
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

\* At most one Host reads the terminal, and no Keeper that answers it names
\* another Host as the owner while it does. One that does not answer may still
\* count a claim the new Host gave up, until the reading Host attaches it again.
OneReader ==
  /\ ~(Reads("old") /\ Reads("new"))
  /\ \A h \in Hosts, k \in Keepers:
       Reads(h) /\ link[h][k] = "ok" => keeper[k].owner \in {"none", h}

\* The reading Host has applied every byte taken from the pipe, a restored
\* record's included, once and in order, so its bytes followed by the pipe's
\* are the program's output, also when the reader before it stopped inside a
\* sequence. A recovered terminal has applied every byte taken since its
\* recovery began, once and in order.
NoLossOrRepeat ==
  /\ Reads("old") => applied["old"] = Taken
  /\ Reads("new") => applied["new"] = TakenAfter(nBase)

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
\* claim the new Host gave up names it until the old Host has settled its
\* quiesce there or, without a link that answers, attached that Keeper again.
\* An orphaned holding names no one.
HoldingsNameReaders ==
  \A k \in Keepers:
    keeper[k].state = "live" /\ ~keeper[k].orphan =>
      /\ keeper[k].owner = "old" =>
           Serving("old") \/ (oStep \in QuiesceSteps /\ oKeeper = k)
      /\ keeper[k].owner = "new" =>
           \/ nStep = "reading"
           \/ nStep \in ImportSteps /\ nKeeper = k
           \/ oStep \in QuiesceSteps \cup {"moved"} /\ oKeeper = k
           \/ link["old"][k] # "ok"

\* The old Host's mark belongs to its quiesce under way, or to one whose link
\* failed, so the next quiesce finds none.
MarksAreMoves ==
  \A k \in Keepers:
    keeper[k].owner = "old" /\ keeper[k].mark \in Marks /\ link["old"][k] = "ok"
      => oStep \in QuiesceSteps /\ oMark = keeper[k].mark

\* The Keeper knows each holding whose owner has ended, so the Worker can have
\* it claimed or discarded.
OrphansAreKnown ==
  \A k \in Keepers:
    keeper[k].owner \in Hosts => (keeper[k].orphan <=> ~alive[keeper[k].owner])

\* Once the program ended, no Keeper that answers the new Host holds it.
EndedLetGo ==
  nEnded /\ alive["new"] =>
    \A k \in Keepers: link["new"][k] = "ok" => keeper[k].owner # "new"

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

\* While a Worker runs, the terminal again has a reader, whether or not its
\* Keeper answers, unless the old Host ends or the new one ends after it read.
Progress ==
  ~HasReader ~> (HasReader \/ ~alive["old"] \/ (nSaw /\ ~alive["new"]))

\* A claim the new Host gave up is undone while both Hosts and that Keeper run.
TakenBack ==
  \A k \in Keepers:
    keeper[k].owner = "new" /\ nStep = "discarded"
      ~> (keeper[k].owner # "new" \/ nStep # "discarded" \/ ~alive["old"])

=============================================================================
