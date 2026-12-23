//! A replacement Worker's recovery (`proposals/platform/host-handover.md`, H2
//! design):
//! the Host ended while the Session's Keeper kept its programs. The replacement adopts that Keeper,
//! starts a recovery Host in the Host's slot that serves the lost epoch, and recovers each bound
//! terminal into it before the recovery Host's inventory is read as an adoption reads it, then each
//! background program the Keeper kept. A Host adopted while a Keeper runs recovers the orphans of
//! its own epoch the same way, which completes a recovery an earlier attempt left part done.
//!
//! Every step before a terminal's claim is undoable and leaves its program running in the Keeper.
//! A lost exchange fails the replacement, which the Server tries again; a terminal already
//! recovered stays recovered. A refusal holds back only what it names: it is tried again for a
//! while, and one that lasts leaves out that terminal or program alone, so that no single one keeps
//! every other terminal of the Session unreachable. Only when no bound terminal can be recovered
//! does the replacement fail for it.

use std::{
    error::Error,
    io,
    rc::Rc,
    thread,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptHostFailure, HostEpoch, HostTerminalIdentity,
};
use orchbee_local_runtime::{Cohort, HoldingState, KeeperProcess, KeeperStatus, RetainedChild};
use orchbee_terminal_protocol::{
    CreationId, HandoverControl, ProgramAnswer, ProgramRequest, RecoverTerminal, TerminalId,
    TerminalPixelGeometry, TerminalProfile,
};

use super::host_start::{HostStart, start_host};
use crate::{
    host_adoption as host,
    host_connection::HostBrokerConnection,
    host_programs::HostPrograms,
    plugin_jobs::{ProgramHost, ProgramReply},
    session_keeper::{self, Refused, Serving, SessionKeeper},
    terminal_authorization::InventoryTerminal,
};

/// The size of a recovered terminal whose journal the Keeper does not keep; a Client that reattaches
/// resizes it, and the console's resize after the claim makes a full-screen program redraw.
const RECOVERY_GEOMETRY: TerminalPixelGeometry = TerminalPixelGeometry {
    cell_pixel_height: 0,
    cell_pixel_width: 0,
    columns: 80,
    rows: 24,
};
/// How long the recovery Host may take from a `RecoverTerminal` to the restored terminal's claim.
const RECOVERY_DEADLINE_SECONDS: u8 = 10;
/// How long a recovery waits for the Keeper to see the lost Host's end, which orphans its holdings.
const ORPHAN_WAIT: Duration = Duration::from_secs(2);
/// How long a refused recovery is tried again, and how far apart the tries lie.
const REFUSED_PATIENCE: Duration = Duration::from_secs(5);
const REFUSED_GAP: Duration = Duration::from_millis(500);
/// What the tries leave of the adoption's deadline, for the inventory and the import.
const REFUSED_RESERVE: Duration = Duration::from_secs(4);

/// A recovery Host with its terminals recovered and its inventory read.
pub(super) struct Recovered {
    pub(super) host: HostBrokerConnection,
    pub(super) child: RetainedChild,
    pub(super) inventory: Vec<InventoryTerminal>,
    pub(super) restarts: u32,
}

/// Recovers the programs that `keeper`, the Session's recorded Keeper, kept after the Host in
/// `slot` that served `epoch` ended, into a recovery Host this Worker starts there from `cohort`.
pub(super) fn recover(
    cohort: &Cohort,
    runtime: &std::path::Path,
    slot: orchbee_local_runtime::HostSlot,
    keeper: &mut SessionKeeper,
    epoch: Option<HostEpoch>,
    bindings: &[AdoptBinding],
    channel: host::Channel<'_>,
) -> Result<Recovered, host::Failed> {
    let failed = |error: Box<dyn Error>| host::Failed {
        failure: AdoptHostFailure::RecoveryFailed,
        restarts: 0,
        error,
    };
    // The bindings name the lost Host's epoch, which the recovery Host serves.
    let epoch = epoch.or_else(|| {
        bindings
            .first()
            .map(|binding| binding.identity.host_epoch())
    });
    let (host, child) = start_host(
        cohort,
        runtime,
        Rc::clone(&channel.drain),
        HostStart::Recovery(slot, epoch),
    )
    .map_err(|failure| {
        failure.record();
        failed(failure.into_error())
    })?;
    crate::diagnostic_events::host_started();
    let attached = (|| -> Result<(u32, u64), Box<dyn Error>> {
        host.stream().set_nonblocking(true)?;
        if epoch.is_some_and(|epoch| *host.host_epoch().as_bytes() != epoch.as_bytes()) {
            return Err(refused("the recovery Host serves another epoch"));
        }
        if !host.recovery() {
            return Err(refused("the recovery Host does not offer recovery"));
        }
        let process = child.exact_identity()?;
        keeper.attach(&host, Serving::Request(channel.server), process)?;
        Ok(process)
    })();
    let into = Into {
        host: &host,
        process: attached.map_err(failed)?,
        serves: false,
    };
    recover_orphans(keeper, into, channel.server, bindings, channel.deadline).map_err(failed)?;
    let (inventory, restarts) =
        host::read_inventory(&host, channel.server, channel.correlation, channel.deadline)?;
    Ok(Recovered {
        host,
        child,
        inventory,
        restarts,
    })
}

/// The Host a recovery fills: its connection, its process, and whether it already `serves` a
/// terminal.
pub(super) struct Into<'a> {
    pub(super) host: &'a HostBrokerConnection,
    pub(super) process: (u32, u64),
    pub(super) serves: bool,
}

/// Why one terminal or program was not recovered, while the Host and the Keeper still answer.
struct NotRecovered {
    refused: Refused,
    error: Box<dyn Error>,
}

/// What one try to recover a terminal or program came to; a lost exchange is the error.
type Tried = Result<Result<(), NotRecovered>, Box<dyn Error>>;

/// Recovers into the Host of `into` each orphaned holding of its epoch that a binding names, then
/// every orphaned program holding, and answers how many terminals it recovered.
///
/// # Errors
///
/// Returns an error when an exchange was lost, a refusal that passes by itself outlasted the tries,
/// or every bound orphan was refused while the Host serves no other terminal.
pub(super) fn recover_orphans(
    keeper: &mut SessionKeeper,
    into: Into<'_>,
    server: &orchbee_local_ipc::LocalStream,
    bindings: &[AdoptBinding],
    deadline: Instant,
) -> Result<u32, Box<dyn Error>> {
    let epoch = *into.host.host_epoch().as_bytes();
    let target = KeeperProcess {
        pid: into.process.0,
        created: into.process.1,
    };
    let status = settled_status(keeper, target, epoch)?;
    let profile = super::launch_facts::recovery_profile();
    let orphans: Vec<_> = bindings
        .iter()
        .filter_map(|binding| {
            let identity = binding.identity;
            let holding = status.holdings.iter().find(|holding| {
                holding.state == HoldingState::Orphaned
                    && holding.terminal.host_epoch == epoch
                    && holding.terminal.creation_id == identity.creation_id().as_bytes()
                    && holding.terminal.terminal_id == identity.terminal_id().as_bytes()
            })?;
            Some((identity, holding.holding))
        })
        .collect();
    let until = deadline
        .checked_sub(REFUSED_RESERVE)
        .map_or(deadline, |last| last.min(Instant::now() + REFUSED_PATIENCE));
    let mut left = 0;
    let mut last = None;
    persist(&orphans, until, |&(identity, holding)| {
        recover_terminal(
            keeper,
            into.host,
            server,
            target,
            (identity, holding),
            &profile,
        )
    })?
    .into_iter()
    .for_each(|not| {
        left += 1;
        last = Some(not.error);
    });
    let recovered = orphans.len() - left;
    if let Some(error) = last
        && recovered == 0
        && !into.serves
    {
        return Err(error);
    }
    recover_programs(keeper, &status, into.host, server, target, until)?;
    Ok(u32::try_from(recovered)?)
}

/// Recovers each of `orphans` with `recover`, the refused ones again until `until`, and answers those
/// that stayed refused, each recorded. A refusal that passes by itself, as while the Host still
/// builds what an earlier recovery left, leaves nothing out.
fn persist<T>(
    orphans: &[T],
    until: Instant,
    mut recover: impl FnMut(&T) -> Tried,
) -> Result<Vec<NotRecovered>, Box<dyn Error>> {
    let mut left: Vec<&T> = orphans.iter().collect();
    loop {
        let mut refused = Vec::new();
        for orphan in std::mem::take(&mut left) {
            if let Err(not) = recover(orphan)? {
                refused.push(not);
                left.push(orphan);
            }
        }
        if left.is_empty() {
            return Ok(Vec::new());
        }
        if Instant::now() >= until {
            if let Some(passing) = refused
                .iter()
                .position(|not| matches!(not.refused, Refused::Passing(_)))
            {
                return Err(refused.swap_remove(passing).error);
            }
            for not in &refused {
                crate::diagnostic_events::terminal_move_failed(
                    "recover",
                    not.refused.class(),
                    not.refused.reason(),
                );
            }
            return Ok(refused);
        }
        thread::sleep(REFUSED_GAP);
    }
}

/// Recovers the orphaned `holding` as the terminal `identity` into `host`, the process `target`.
fn recover_terminal(
    keeper: &mut SessionKeeper,
    host: &HostBrokerConnection,
    server: &orchbee_local_ipc::LocalStream,
    target: KeeperProcess,
    (identity, holding): (HostTerminalIdentity, [u8; 16]),
    profile: &TerminalProfile,
) -> Tried {
    let mark = derived_mark(holding, target);
    if let Err(error) = keeper.assign(holding, target, mark) {
        return by_keeper(keeper, error);
    }
    let creation_id = CreationId::from_bytes(identity.creation_id().as_bytes())?;
    let terminal_id = TerminalId::from_bytes(identity.terminal_id().as_bytes())?;
    let recover = HandoverControl::RecoverTerminal(Box::new(RecoverTerminal {
        creation_id,
        terminal_id,
        holding,
        mark,
        geometry: RECOVERY_GEOMETRY,
        terminal_profile: profile.clone(),
        configuration: None,
        deadline_seconds: RECOVERY_DEADLINE_SECONDS,
    }));
    match session_keeper::request(host, Serving::Request(server), &recover) {
        Ok(HandoverControl::TerminalRecovered(restored))
            if restored.creation_id == creation_id && restored.terminal_id == terminal_id => {}
        Ok(_) => return Err(refused("the recovery Host restored another terminal")),
        Err(error) => return by_host(error),
    }
    let claim = HandoverControl::ClaimTerminal(terminal_id);
    match session_keeper::request(host, Serving::Request(server), &claim) {
        Ok(HandoverControl::TerminalClaimed(claimed)) if claimed == terminal_id => Ok(Ok(())),
        Ok(_) => Err(refused("the recovery Host claimed another terminal")),
        Err(error) => by_host(error),
    }
}

/// A Host's refusal of one recovery, or the error when the exchange was lost.
fn by_host(error: Box<dyn Error>) -> Tried {
    let text = error.to_string();
    let refused = session_keeper::classify(error)?;
    Ok(Err(NotRecovered {
        refused,
        error: self::refused(&text),
    }))
}

/// The Keeper's refusal of one recovery, or the error when the Keeper did not answer.
fn by_keeper(keeper: &SessionKeeper, error: Box<dyn Error>) -> Tried {
    if !keeper.connected() {
        return Err(error);
    }
    Ok(Err(NotRecovered {
        refused: Refused::Failed("keeper-refused"),
        error,
    }))
}

/// Recovers into `host` each orphaned program holding. Only this Session's Hosts hold programs
/// in its Keeper, so every orphan is a lost Host's. A program that stays refused keeps running in
/// the Keeper.
fn recover_programs(
    keeper: &mut SessionKeeper,
    status: &KeeperStatus,
    host: &HostBrokerConnection,
    server: &orchbee_local_ipc::LocalStream,
    target: KeeperProcess,
    until: Instant,
) -> Result<(), Box<dyn Error>> {
    let orphans: Vec<_> = status
        .programs
        .iter()
        .filter(|program| program.state == HoldingState::Orphaned)
        .collect();
    if orphans.is_empty() {
        return Ok(());
    }
    let programs = HostPrograms::serving(host, server)
        .ok_or_else(|| refused("the recovery Host runs no background programs"))?;
    persist(&orphans, until, |program| {
        let mark = derived_mark(program.holding, target);
        if let Err(error) = keeper.assign(program.holding, target, mark) {
            return by_keeper(keeper, error);
        }
        let request = ProgramRequest::Recover {
            program_id: program.program_id,
            holding: program.holding,
            mark,
            deadline_seconds: RECOVERY_DEADLINE_SECONDS,
        };
        match programs.request(&request) {
            Ok(ProgramReply::Answer(ProgramAnswer::Recovered { program_id, .. }))
                if program_id == program.program_id =>
            {
                Ok(Ok(()))
            }
            Ok(ProgramReply::Refused { code, reason }) => {
                let reason = session_keeper::token(reason.as_deref().unwrap_or(&code));
                Ok(Err(NotRecovered {
                    refused: if code == "move-passing" {
                        Refused::Passing(reason)
                    } else {
                        Refused::Failed(reason)
                    },
                    error: refused("the recovery Host refused a program"),
                }))
            }
            Ok(ProgramReply::Answer(_)) => {
                Err(refused("the recovery Host recovered another program"))
            }
            Err(()) => Err(refused("a program recovery got no answer")),
        }
    })
    .map(drop)
}

/// Discards each orphan of `epoch` that no binding names, which ends its program: no person can
/// reach it, and the Keeper would otherwise keep it running until the Session stops. A discard
/// that fails is recorded and leaves the program running.
pub(super) fn discard_unbound(
    keeper: &mut SessionKeeper,
    epoch: [u8; 16],
    bindings: &[AdoptBinding],
) {
    let status = match keeper.status() {
        Ok(status) => status,
        Err(error) => return crate::diagnostic_events::keeper_failed("discard", &error),
    };
    for holding in &status.holdings {
        let bound = bindings.iter().any(|binding| {
            binding.identity.terminal_id().as_bytes() == holding.terminal.terminal_id
        });
        if holding.state != HoldingState::Orphaned || holding.terminal.host_epoch != epoch || bound
        {
            continue;
        }
        if let Err(error) = keeper.discard(holding.holding) {
            crate::diagnostic_events::keeper_failed("discard", error.as_ref());
        }
    }
}

/// The Keeper's status once no holding of `epoch` and no program holding is still owned by a Host
/// other than `target`: the Keeper orphans a Host's holdings when it sees that Host end, which
/// follows the end by at most moments.
fn settled_status(
    keeper: &mut SessionKeeper,
    target: KeeperProcess,
    epoch: [u8; 16],
) -> io::Result<KeeperStatus> {
    let until = Instant::now() + ORPHAN_WAIT;
    loop {
        let status = keeper.status()?;
        let unsettled = status.holdings.iter().any(|holding| {
            holding.terminal.host_epoch == epoch
                && holding.owner != target
                && holding.state != HoldingState::Orphaned
        }) || status
            .programs
            .iter()
            .any(|program| program.owner != target && program.state != HoldingState::Orphaned);
        if !unsettled || Instant::now() >= until {
            return Ok(status);
        }
        thread::sleep(Duration::from_millis(50));
    }
}

/// The mark a recovery assigns `holding` to `target` under, derived from both, so that a retry
/// assigns it again under the same mark, which the Keeper answers without effect.
fn derived_mark(holding: [u8; 16], target: KeeperProcess) -> [u8; 16] {
    let salt = target
        .pid
        .to_le_bytes()
        .into_iter()
        .chain(target.created.to_le_bytes())
        .chain(*b"rcvr");
    let mut mark = [0_u8; 16];
    for ((byte, held), salt) in mark.iter_mut().zip(holding).zip(salt) {
        *byte = held ^ salt;
    }
    if mark == [0; 16] {
        mark[15] = 1;
    }
    mark
}

fn refused(text: &str) -> Box<dyn Error> {
    io::Error::new(io::ErrorKind::InvalidData, text.to_owned()).into()
}
