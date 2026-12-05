//! The remote nodes this machine runs for Sessions of other computers, as `schemas/machine` states
//! under Node channel. A node is the Worker and the Terminal Host that one such Session runs here,
//! with no Server, named by that computer's installation and the Session's ID there. Its folder,
//! `internal/nodes/<installation>/<session>/`, holds its record and is its runtime folder, so none
//! of this machine's Sessions lists it. The record has a Session record's format: the process that
//! begins a generation, which creates the Worker, holds the slot where a Session's record names
//! its Server, the parent every Worker registration requires. The record also keeps what the
//! Session's computer calls itself and the Session, which [`lent`] reads for this machine's Lent
//! list, and marks a node this machine's person reclaimed until the Session recorded it.

mod lent;

pub use lent::{HostUsage, LentNode, lent_nodes};

use crate::{
    BlockerRole, DataRoot, ExactProcess, KeeperSlot,
    ModeCheckedLocalSessionRendezvous as Rendezvous, RetainedChild, SessionName, SessionScope,
    durable_sessions::{Directory, Lifecycle, Record, is_nodes_folder},
    process_observation::{current_identity, kept_hosts, running_keepers},
    process_registration::{Creator, KeptKeepers, ProcessRole},
    registered_child::{Generation, spawn_in_generation},
};
use std::{ffi::OsStr, io, path::Path, time::Instant};

/// One remote node's name: the installation of the Session's computer and the Session's ID there,
/// each 32 lowercase hexadecimal digits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NodeName {
    installation: String,
    session: String,
}

impl NodeName {
    /// The node `installation` and `session` name, or `None` when either is not 32 lowercase
    /// hexadecimal digits.
    #[must_use]
    pub fn parse(installation: &str, session: &str) -> Option<Self> {
        let identity = crate::digest_hex::is_identity;
        (identity(installation) && identity(session)).then(|| Self {
            installation: installation.to_owned(),
            session: session.to_owned(),
        })
    }

    /// The installation of the Session's computer.
    #[must_use]
    pub fn installation(&self) -> &str {
        &self.installation
    }

    /// The Session, as its computer names it.
    #[must_use]
    pub fn session(&self) -> &str {
        &self.session
    }

    /// The node's one-word ID, which commands print and take: the installation's 32 digits
    /// followed by the Session's.
    #[must_use]
    pub fn id(&self) -> String {
        format!("{}{}", self.installation, self.session)
    }

    /// The node an [`id`](Self::id) names, or `None` when `id` is not one.
    #[must_use]
    pub fn from_id(id: &str) -> Option<Self> {
        if id.len() != 64 || !id.is_ascii() {
            return None;
        }
        let (installation, session) = id.split_at(32);
        Self::parse(installation, session)
    }
}

/// What the computer whose Session a node serves calls itself and the Session, as that computer's
/// open gave them: each 1 to 64 characters, not only spaces, without control characters.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Borrower {
    /// The computer's name, as its system names it.
    pub computer: Option<String>,
    /// The Session's display name, or else its Session name; none for `default` without a display
    /// name.
    pub label: Option<String>,
}

/// The most characters one of a [`Borrower`]'s names holds.
const NAME_CHARACTERS: usize = 64;

impl Borrower {
    /// The names a node's record keeps, each kept only when it follows the rule.
    fn read(record: &Record) -> Self {
        let name = |member: &str| {
            record
                .borrower()
                .and_then(|names| names.get(member))
                .and_then(serde_json::Value::as_str)
                .filter(|name| valid_name(name))
                .map(str::to_owned)
        };
        Self {
            computer: name("computer"),
            label: name("label"),
        }
    }

    /// The record members naming these names, each left out when it breaks the rule.
    fn members(&self) -> serde_json::Map<String, serde_json::Value> {
        [("computer", &self.computer), ("label", &self.label)]
            .into_iter()
            .filter_map(|(member, name)| {
                name.as_deref()
                    .filter(|name| valid_name(name))
                    .map(|name| (member.to_owned(), name.into()))
            })
            .collect()
    }
}

fn valid_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name.chars().count() <= NAME_CHARACTERS
        && !name.chars().any(char::is_control)
}

/// Whether `base`, the runtime base a Client was given, holds one installation's remote nodes in
/// `root`: `internal/nodes/<installation>/`, which the terminals of those nodes name. A command
/// such a terminal runs reaches its Session through the link that serves the node, and never
/// starts a Session there.
#[must_use]
pub fn is_node_base(root: &DataRoot, base: &Path) -> bool {
    base.parent()
        .is_some_and(|nodes| is_nodes_folder(root, nodes))
}

/// One generation of a node: its record names the Worker about to start, beside the Hosts and
/// Keepers the node still runs for that Worker to adopt.
pub struct NodeGeneration {
    directory: Directory,
    scope: String,
    activation_id: [u8; 16],
    rendezvous: Rendezvous,
}

impl NodeGeneration {
    /// Begins the generation `activation_id` of `name`'s node for `borrower`, creating the node's
    /// folder on first use; `activation_id` is a fresh identifier the caller drew, and this process,
    /// which starts the generation's Worker, is recorded as its parent. The Worker an earlier generation
    /// recorded is ended first, by its process ID and creation time: a node serves one channel,
    /// and the earlier Worker's is gone or going. Every Host and Keeper still running stays
    /// registered for the new Worker to adopt, and none is ended; while a Keeper runs, a Host that
    /// is gone stays registered as well, for the new Worker to recover the programs that Keeper
    /// holds.
    ///
    /// A node this machine's person [reclaimed](reclaim_node) begins nothing, `None`, until an open
    /// says the Session recorded the reclaim, `reclaim_recorded`; every process of the node still
    /// running ends either way. Such an open removes the mark and begins the node afresh, with
    /// nothing kept.
    ///
    /// # Errors
    ///
    /// Returns an error when `activation_id` is all zero or names the earlier generation, the
    /// folder or the record cannot be prepared, the earlier Worker, or after a recorded reclaim any
    /// process of the node, does not end before `deadline`, or a Host cannot be observed.
    pub fn begin(
        root: &DataRoot,
        name: &NodeName,
        borrower: &Borrower,
        reclaim_recorded: bool,
        activation_id: [u8; 16],
        deadline: Instant,
    ) -> io::Result<Option<Self>> {
        if activation_id == [0; 16] {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let directory = Directory::create_nodes(root, &name.installation)?;
        let scope = SessionScope::parse(&name.session).map_err(io::Error::other)?;
        // Elsewhere than on Windows, which canonicalizes the runtime folder itself, activation
        // admits a runtime folder only through the canonical path, as a Session's runtime base.
        #[cfg(unix)]
        let base = std::fs::canonicalize(directory.path())?;
        #[cfg(windows)]
        let base = directory.path().to_owned();
        let rendezvous =
            Rendezvous::prepare_mode_checked(&base, scope).map_err(io::Error::other)?;
        let session = SessionName::parse(&name.session)?;
        let _writer = directory.writer_before(&name.session, deadline)?;
        // A node's record is only ever Active: its generations end with their channels.
        let previous = directory
            .read(&name.session)?
            .filter(|record| record.lifecycle == Lifecycle::Active);
        if let Some(previous) = &previous {
            if previous.activation_id == Some(activation_id) {
                return Err(io::ErrorKind::InvalidInput.into());
            }
            if previous.reclaimed() {
                // What the reclaim could not end ends now. The Session learns of the reclaim
                // whatever ended, and starts the node again only once nothing of it runs.
                let ended = end_node(previous, deadline);
                if !reclaim_recorded {
                    return Ok(None);
                }
                ended?;
            } else {
                end_worker(previous, deadline)?;
            }
        }
        let previous = previous.filter(|record| !record.reclaimed());
        // A Keeper stays registered beside no running Host as well: one whose Host ended keeps that
        // Host's programs, and a Keeper left unregistered would still hold its endpoint against
        // every new one. The Host that ended then stays registered beside it, so that the next
        // Worker recovers those programs into a Host serving its epoch, as a Session's own Worker
        // does.
        let keepers = previous
            .as_ref()
            .map_or_else(KeptKeepers::default, |record| {
                running_keepers(&record.processes)
            });
        let kept = previous.as_ref().map_or_else(
            || Ok(Vec::new()),
            |record| kept_hosts(&record.processes, keepers.slots.iter().any(Option::is_some)),
        )?;
        // A socket outlives the Host that bound it, and with no Server here to remove it, a Host
        // that ended unstopped would refuse every later start in its slot. The earlier Worker has
        // ended, so no Host starts beside the probe, and a kept Host holds its slot's lock.
        #[cfg(unix)]
        rendezvous.remove_free_host_endpoints()?;
        let mut record = Record::registered(
            rendezvous.runtime_directory(),
            &session,
            activation_id,
            &kept,
            keepers,
        )?;
        record.name_borrower(borrower.members());
        let parent = current_identity()?;
        record
            .processes
            .reserve(ProcessRole::Server, Creator::Activator)
            .and_then(|()| record.processes.identify(ProcessRole::Server, parent))
            .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
        directory.publish(&name.session, &record)?;
        // The Worker starts only in a runtime folder whose activation began; an earlier
        // generation's marker already reads so.
        match rendezvous.commit_activation() {
            Err(error) if error.kind() != io::ErrorKind::AlreadyExists => Err(error),
            Ok(()) | Err(_) => Ok(Some(Self {
                directory,
                scope: name.session.clone(),
                activation_id,
                rendezvous,
            })),
        }
    }

    /// The node's runtime folder, with its endpoints.
    #[must_use]
    pub fn rendezvous(&self) -> &Rendezvous {
        &self.rendezvous
    }

    /// Starts the node's Worker from `executable` with `arguments`, registered in this generation:
    /// a record that names a later one by then refuses. On Windows it is created outside the Job
    /// its creator runs in, such as the one Win32-OpenSSH ends with each `ssh` connection, as a
    /// Session start creates a Server, and inside that Job when it keeps its processes; elsewhere
    /// it outlives its creator as a Server does. Its Host and terminals follow it.
    ///
    /// # Errors
    ///
    /// Returns an error when the record refuses the Worker or its process cannot be created.
    #[cfg(windows)]
    pub fn spawn_worker(
        &self,
        executable: &Path,
        arguments: &[&OsStr],
        deadline: Instant,
    ) -> io::Result<(RetainedChild, crate::JobPlacement)> {
        spawn_in_generation(
            &self.generation(),
            ProcessRole::Worker,
            executable,
            arguments,
            deadline,
            RetainedChild::spawn_suspended_outside_job,
        )
    }

    /// Starts the node's Worker from `executable` with `arguments`, registered in this generation:
    /// a record that names a later one by then refuses. It outlives its creator as a Server does,
    /// leading a process group of its own, so the end of its creator's group, such as a development
    /// stand-in carrier's that the machine hub ends whole, reaches neither it nor its Host and
    /// terminals. Its terminals inherit a `PATH` that ends with this cohort's folder.
    ///
    /// # Errors
    ///
    /// Returns an error when the record refuses the Worker or its process cannot be created.
    #[cfg(unix)]
    pub fn spawn_worker(
        &self,
        executable: &Path,
        arguments: &[&OsStr],
        deadline: Instant,
    ) -> io::Result<RetainedChild> {
        let path = crate::session_path::server_path(executable);
        spawn_in_generation(
            &self.generation(),
            ProcessRole::Worker,
            executable,
            arguments,
            deadline,
            |executable, arguments| {
                RetainedChild::spawn_suspended_leading_group(executable, arguments, path.as_deref())
                    .map(|child| (child, ()))
            },
        )
        .map(|(child, ())| child)
    }

    fn generation(&self) -> Generation<'_> {
        Generation {
            directory: &self.directory,
            scope: &self.scope,
            activation_id: self.activation_id,
        }
    }
}

/// Reclaims `name`'s node for this machine's person: marks its record, so the node starts nothing
/// for its Session until that Session recorded the reclaim, and then ends the node's Worker, its
/// Terminal Hosts and its Keepers by their process IDs and creation times, which ends the programs
/// in its terminals. The ends wait until `deadline`; a node reclaimed before is reclaimed again.
///
/// # Errors
///
/// Returns an error of kind `NotFound` when no node of that name runs here, and an error when the
/// record cannot be read or written before `deadline` or a process of the node cannot be proven
/// ended by then; the mark stays, and the node's next start ends what is left.
pub fn reclaim_node(root: &DataRoot, name: &NodeName, deadline: Instant) -> io::Result<()> {
    let directory = Directory::open_nodes(root, &name.installation)?
        .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;
    let _writer = directory.writer_before(&name.session, deadline)?;
    let mut record = directory
        .read(&name.session)?
        .filter(|record| record.lifecycle == Lifecycle::Active)
        .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))?;
    record.mark_reclaimed();
    directory.publish(&name.session, &record)?;
    end_node(&record, deadline)
}

/// Ends the Worker `previous` records, when it still runs.
fn end_worker(previous: &Record, deadline: Instant) -> io::Result<()> {
    let Some(identity) = previous
        .processes
        .registration(ProcessRole::Worker)
        .identity()
    else {
        return Ok(());
    };
    match ExactProcess::open(identity, BlockerRole::Worker)? {
        Some(worker) => worker.end_before(deadline),
        None => Ok(()),
    }
}

/// Ends every process of the node `record` registers that still runs: its Worker, then each Host,
/// then each Keeper, which holds the last handles of the terminals' programs. Each is tried even
/// when one before it failed; the first failure is returned.
fn end_node(record: &Record, deadline: Instant) -> io::Result<()> {
    let processes = &record.processes;
    let hosts = processes
        .identified_hosts()
        .into_iter()
        .map(|host| host.identity);
    let keepers = KeeperSlot::ALL
        .into_iter()
        .filter_map(|slot| processes.registration(ProcessRole::Keeper(slot)).identity());
    let mut ended = end_worker(record, deadline);
    for identity in hosts.chain(keepers) {
        let end = ExactProcess::open(identity, BlockerRole::TerminalHost)
            .and_then(|process| process.map_or(Ok(()), |process| process.end_before(deadline)));
        ended = ended.and(end);
    }
    ended
}
