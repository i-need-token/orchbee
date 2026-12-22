//! The Host exchanges of one move, from the quiesce to the claim, and the abort before the claim
//! (`proposals/platform/host-handover.md`, The steps of a move). The record is relayed without
//! being parsed; the kernel, the attachments, the turn's answer, and a move the abort could not
//! undo stay with the caller.
//!
//! Every step has its own budget, since a Host exchange that passes its deadline ends the
//! connection, and a forward step starts only while both abort steps still fit in the request's
//! bound after it.

use std::{
    error::Error,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{HostEpoch, HostTerminalId, HostTerminalIdentity};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::{
    CreationId, DiscardTarget, HandoverControl, HandoverProcess, HandoverRecordChunk,
    ImportTerminal, QuiesceTerminal, ReadHandoverRecord, TerminalId,
};

use crate::{
    host_connection::{HostBrokerConnection, NotStarted},
    session_keeper::{Refused, Serving, classify, request},
    terminal_operations::old_copies::{Side, Undone, ask, contradiction, undo},
};

/// The mark's deadline and the import's, which the Worker sets to 5 seconds.
const DEADLINE_SECONDS: u8 = 5;
/// The quiesce: the Host's three waits of up to a second each, the export, and margin.
const QUIESCE_BUDGET: Duration = Duration::from_secs(6);
/// The restore builds the terminal and pulls the Keeper's duplicates.
const RESTORE_BUDGET: Duration = Duration::from_secs(5);
/// The claim, each abort step, and each step that ends an old copy wait on the Keeper, which a Host
/// bounds at 2 seconds.
pub(super) const KEEPER_BUDGET: Duration = Duration::from_secs(3);
/// The import and each record chunk.
const STEP_BUDGET: Duration = Duration::from_secs(2);
/// What a forward step leaves of the request's bound: both abort steps.
const ABORT_RESERVE: Duration = Duration::from_secs(6);

/// A move that committed.
#[derive(Clone, Copy, Debug)]
pub(super) struct Moved {
    pub(super) to: HostTerminalIdentity,
    pub(super) settled: bool,
    pub(super) record_bytes: u32,
}

/// How a move ended.
pub(super) enum Ended {
    Moved(Moved),
    /// Nothing moved: `step` was refused, and the terminal runs on its old Host as before, with
    /// nothing of the move left on the new one.
    Refused {
        step: &'static str,
        refused: Refused,
    },
    /// The abort's `step` was refused too, so the old Host keeps the terminal stopped, and the new
    /// one may hold `imported` of it.
    Unsettled {
        step: &'static str,
        refused: Refused,
        imported: Option<DiscardTarget>,
    },
}

/// One move of the terminal that runs as `from` in `old` into `new`, whose process `target` is.
pub(super) struct Move<'a> {
    pub(super) server: &'a UnixStream,
    pub(super) old: &'a HostBrokerConnection,
    pub(super) new: &'a HostBrokerConnection,
    pub(super) target: HandoverProcess,
    pub(super) from: HostTerminalIdentity,
}

impl Move<'_> {
    pub(super) fn run(&self) -> Result<Ended, Box<dyn Error>> {
        let terminal = TerminalId::from_bytes(self.from.terminal_id().as_bytes())?;
        let creation = CreationId::from_bytes(self.from.creation_id().as_bytes())?;
        let quiesce = HandoverControl::QuiesceTerminal(QuiesceTerminal {
            terminal_id: terminal,
            target: self.target,
            deadline_seconds: DEADLINE_SECONDS,
        });
        let record_bytes = match self.forward(self.old, QUIESCE_BUDGET, &quiesce) {
            Ok(HandoverControl::TerminalQuiesced(quiesced)) if quiesced.terminal_id == terminal => {
                quiesced.record_bytes
            }
            // A quiesce refused before its export changed nothing; one that failed may have left
            // a mark, which the resume settles.
            Ok(_) => return self.abort("quiesce", Refused::UNEXPECTED, None, 0),
            Err(error) => {
                let refused = classify(error)?;
                if matches!(refused, Refused::Failed(_)) {
                    return self.abort("quiesce", refused, None, 0);
                }
                return Ok(Ended::Refused {
                    step: "quiesce",
                    refused,
                });
            }
        };
        // An import or none: a discard of the creation is harmless either way.
        let record = Some(DiscardTarget::Import(creation));
        let import = HandoverControl::ImportTerminal(ImportTerminal {
            creation_id: creation,
            record_bytes,
            deadline_seconds: DEADLINE_SECONDS,
        });
        match self.forward(self.new, STEP_BUDGET, &import) {
            Ok(HandoverControl::TerminalImported(imported)) if imported == creation => {}
            Ok(_) => return self.abort("import", Refused::UNEXPECTED, record, record_bytes),
            Err(error) => {
                let refused = on_new(classify(error)?);
                return self.abort("import", refused, record, record_bytes);
            }
        }
        if let Err(refused) = self.relay(terminal, creation, record_bytes)? {
            return self.abort("record", refused, record, record_bytes);
        }
        let restore = HandoverControl::RestoreTerminal(creation);
        let to = match self.forward(self.new, RESTORE_BUDGET, &restore) {
            Ok(HandoverControl::TerminalRestored(identity))
                if identity.creation_id == creation
                    && identity.host_epoch == self.new.host_epoch() =>
            {
                identity
            }
            Ok(_) => return self.abort("restore", Refused::UNEXPECTED, record, record_bytes),
            Err(error) => {
                let refused = on_new(classify(error)?);
                return self.abort("restore", refused, record, record_bytes);
            }
        };
        let moved = |settled| self.moved(to.terminal_id, settled, record_bytes);
        let restored = Some(DiscardTarget::Terminal(to.terminal_id));
        match self.forward(
            self.new,
            KEEPER_BUDGET,
            &HandoverControl::ClaimTerminal(to.terminal_id),
        ) {
            Ok(HandoverControl::TerminalClaimed(claimed)) if claimed == to.terminal_id => {
                moved(false)
            }
            Ok(_) => self.abort("claim", Refused::UNEXPECTED, restored, record_bytes),
            Err(error) => match classify(error)? {
                // A settled import is the new Host's once restored, and refuses its claim.
                Refused::Ineligible("not-running") => moved(true),
                refused => self.abort("claim", refused, restored, record_bytes),
            },
        }
    }

    /// The move's end once the new Host runs it as `terminal`.
    fn moved(
        &self,
        terminal: TerminalId,
        settled: bool,
        record_bytes: u32,
    ) -> Result<Ended, Box<dyn Error>> {
        Ok(Ended::Moved(Moved {
            to: moved_to(self.from, self.new, terminal)?,
            settled,
            record_bytes,
        }))
    }

    /// Relays the record chunk by chunk; `Err` names why a chunk did not pass.
    fn relay(
        &self,
        terminal: TerminalId,
        creation: CreationId,
        record_bytes: u32,
    ) -> Result<Result<(), Refused>, Box<dyn Error>> {
        let mut offset = 0_u32;
        while offset < record_bytes {
            let read = HandoverControl::ReadHandoverRecord(ReadHandoverRecord {
                terminal_id: terminal,
                offset,
            });
            let chunk = match self.forward(self.old, STEP_BUDGET, &read) {
                Ok(HandoverControl::HandoverRecordChunk(chunk))
                    if chunk.id == *terminal.as_bytes()
                        && chunk.offset == offset
                        && !chunk.chunk.is_empty()
                        && u64::from(offset) + chunk.chunk.len() as u64
                            <= u64::from(record_bytes) =>
                {
                    chunk.chunk
                }
                Ok(_) => return Ok(Err(Refused::UNEXPECTED)),
                Err(error) => return classify(error).map(Err),
            };
            let end = offset + u32::try_from(chunk.len())?;
            let write = HandoverControl::WriteHandoverRecord(HandoverRecordChunk {
                id: *creation.as_bytes(),
                offset,
                chunk,
            });
            match self.forward(self.new, STEP_BUDGET, &write) {
                Ok(HandoverControl::HandoverRecordWritten(written))
                    if written.creation_id == creation && written.received_bytes == end => {}
                Ok(_) => return Ok(Err(Refused::UNEXPECTED)),
                Err(error) => return classify(error).map(|refused| Err(on_new(refused))),
            }
            offset = end;
        }
        Ok(Ok(()))
    }

    /// A forward step, which starts only while both abort steps still fit after its budget.
    fn forward(
        &self,
        host: &HostBrokerConnection,
        budget: Duration,
        value: &HandoverControl,
    ) -> Result<HandoverControl, Box<dyn Error>> {
        if let Some(deadline) = self.old.pacing.request_deadline()
            && Instant::now() + budget + ABORT_RESERVE > deadline
        {
            return Err(NotStarted.into());
        }
        request(host, Serving::Within(self.server, budget), value)
    }

    /// Undoes a move before its claim, as [`undo`] does. A claim an answer reveals completes the
    /// move instead. A refused step leaves the move unsettled, for the next turns to undo; only
    /// answers that contradict each other end the Worker.
    fn abort(
        &self,
        step: &'static str,
        refused: Refused,
        imported: Option<DiscardTarget>,
        record_bytes: u32,
    ) -> Result<Ended, Box<dyn Error>> {
        let terminal = TerminalId::from_bytes(self.from.terminal_id().as_bytes())?;
        let undone = undo(terminal, imported, &mut |side, control| {
            let host = match side {
                Side::Old => self.old,
                Side::New => self.new,
            };
            ask(host, self.server, KEEPER_BUDGET, control)
        })?;
        match undone {
            Undone::Whole => Ok(Ended::Refused { step, refused }),
            Undone::Claimed(Some(restored)) => self.moved(restored, false, record_bytes),
            Undone::Claimed(None) => Err(contradiction()),
            // The next turn has the old Host take the terminal back.
            Undone::Unclaimed => {
                crate::diagnostic_events::terminal_move_failed(
                    step,
                    refused.class(),
                    refused.reason(),
                );
                Ok(Ended::Unsettled {
                    step: "resume",
                    refused: Refused::CLAIMED_LATE,
                    imported: None,
                })
            }
            // The move's own refusal is recorded first, then the caller records the abort's.
            Undone::Refused {
                step: undo,
                refused: failed,
            } => {
                crate::diagnostic_events::terminal_move_failed(
                    step,
                    refused.class(),
                    refused.reason(),
                );
                Ok(Ended::Unsettled {
                    step: undo,
                    refused: Refused::Failed(failed.reason()),
                    imported,
                })
            }
        }
    }
}

/// The identity of the terminal that ran as `from` once `new` runs it as `terminal`, under the
/// creation it kept.
pub(super) fn moved_to(
    from: HostTerminalIdentity,
    new: &HostBrokerConnection,
    terminal: TerminalId,
) -> Result<HostTerminalIdentity, Box<dyn Error>> {
    Ok(HostTerminalIdentity::new(
        from.creation_id(),
        HostEpoch::from_bytes(*new.host_epoch().as_bytes())?,
        HostTerminalId::from_bytes(*terminal.as_bytes())?,
    ))
}

/// A refusal from the new Host: a record it finds ineligible fails the move, since every other
/// terminal's record would meet the same Host.
const fn on_new(refused: Refused) -> Refused {
    match refused {
        Refused::Ineligible(reason) => Refused::Failed(reason),
        refused => refused,
    }
}
