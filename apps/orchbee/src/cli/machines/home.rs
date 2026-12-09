//! The home folder of a saved machine, as that machine reports it: the folder whose volume its
//! capacity reads. A creation that starts a terminal there asks for it, so `~` and `home` name
//! that machine's home and not this computer's. It asks the hub that serves this data root now
//! and starts no hub, connects nothing and writes nothing.
use crate::cli::{
    Failure, FailureKind, console_interrupt::SignalWatch, stage_details, stage_reason_details,
};
use orchbee_local_runtime::UserPathGrammar;
use orchbee_machine_hub_client::{AttachFailure, Attachment, HubClient, OpenCancel, Opening};
use orchbee_machine_protocol::{
    MachineId,
    hub::{CapacityOutcome, Reply, Request},
};
use orchbee_workbench_client::application::machines::hub_target;
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchMachineId};
use std::{
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

/// How long the hub has to attach and answer, as the Session's Server gives it.
const ASK: Duration = Duration::from_secs(3);
/// How often the wait looks for an interrupt.
const POLL: Duration = Duration::from_millis(50);

enum Answer {
    Home(WorkbenchDirectoryPath),
    /// The machine is not online, or no hub serves this data root, so it is not connected.
    NotOnline,
    /// The hub could not be read, or the machine did not say.
    Unanswered,
}

/// The home folder `machine` reports, absolute in its own system's form.
///
/// # Errors
/// `service-unavailable` that names the machine: the `command` stage's `machine-disconnected`, as
/// a creation there would be refused, when it is not online; the `machine-home` stage when it did
/// not say within its bound. An interrupt or the command's deadline ends the wait.
pub(in crate::cli) fn home(
    machine: &WorkbenchMachineId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<WorkbenchDirectoryPath, Failure> {
    let internal = || Failure::new(FailureKind::InternalFailure);
    let id = MachineId::new(machine.as_str()).map_err(|_| internal())?;
    let until = deadline.min(Instant::now() + ASK);
    let (sender, receiver) = mpsc::channel();
    thread::Builder::new()
        .name("machine-home".to_owned())
        .spawn(move || ask(id, until, &sender))
        .map_err(|_| internal())?;
    let answer = loop {
        match receiver.recv_timeout(POLL) {
            Ok(answer) => break answer,
            Err(mpsc::RecvTimeoutError::Timeout) => signals.check_before(deadline)?,
            Err(mpsc::RecvTimeoutError::Disconnected) => break Answer::Unanswered,
        }
    };
    match answer {
        Answer::Home(home) => Ok(home),
        Answer::NotOnline => Err(Failure::new(FailureKind::ServiceUnavailable)
            .details(stage_reason_details("command", "machine-disconnected"))
            .machine_named(&label(machine))),
        Answer::Unanswered => Err(Failure::new(FailureKind::ServiceUnavailable)
            .details(stage_details("machine-home"))
            .machine_named(&label(machine))),
    }
}

/// `operand`, a `~`, `~/...` or `~\...` path, under `home` in the path grammar of the system whose
/// form `home` has: POSIX for a `/` path, else Windows. `None` when that grammar reads no folder
/// under `home` in it, as POSIX reads none in `~\...`.
pub(in crate::cli) fn under(
    home: &WorkbenchDirectoryPath,
    operand: &str,
) -> Option<WorkbenchDirectoryPath> {
    let (grammar, variable) = if home.as_str().starts_with('/') {
        (UserPathGrammar::Posix, "HOME")
    } else {
        (UserPathGrammar::Windows, "USERPROFILE")
    };
    crate::invocation::user_path::resolve(
        operand,
        grammar,
        |name| (name == variable).then(|| home.as_str().into()),
        || Err(std::io::ErrorKind::Unsupported.into()),
    )
    .ok()
}

/// Asks the hub present for `machine`'s capacity, whose disk names its home folder.
fn ask(machine: MachineId, deadline: Instant, answer: &mpsc::Sender<Answer>) {
    let attachment = Attachment {
        presence: false,
        asks: false,
        watch: false,
        session_server: false,
    };
    let opened = hub_target().and_then(|target| {
        HubClient::open_with(
            target,
            attachment,
            deadline,
            Opening::Present,
            &OpenCancel::default(),
        )
    });
    let client = match opened {
        Ok((client, _attached)) => client,
        Err(AttachFailure::Closing) => {
            let _ = answer.send(Answer::NotOnline);
            return;
        }
        Err(_) => {
            let _ = answer.send(Answer::Unanswered);
            return;
        }
    };
    let reply = client.request(
        Request::Capacity {
            machine: Some(machine),
        },
        deadline,
    );
    let _ = answer.send(match reply {
        Ok(Reply::Capacity(CapacityOutcome::Sampled { capacity, .. })) => capacity
            .disk
            .and_then(|disk| WorkbenchDirectoryPath::parse(disk.path.as_str()).ok())
            .map_or(Answer::Unanswered, Answer::Home),
        Ok(Reply::Capacity(
            CapacityOutcome::NotOnline | CapacityOutcome::NotFound | CapacityOutcome::Stopping,
        )) => Answer::NotOnline,
        _ => Answer::Unanswered,
    });
    client.close();
}

/// The name `machine` is saved under, for a message; its ID when the catalog cannot say.
fn label(machine: &WorkbenchMachineId) -> String {
    crate::machines::Store::configured()
        .and_then(|store| store.read())
        .ok()
        .and_then(|catalog| {
            catalog
                .resolve(machine.as_str())
                .ok()
                .map(|profile| profile.draft.label.clone())
        })
        .unwrap_or_else(|| machine.as_str().to_owned())
}

#[cfg(test)]
mod tests;
