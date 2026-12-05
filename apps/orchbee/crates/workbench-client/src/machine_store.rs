//! The only writer of the private saved-machine catalogs: each Session keeps its own in
//! `sessions/<name>/machines.json`, and a Session that reads the shared copies, `default` or one
//! `session create` did not make, reads the copy an earlier release kept in
//! `internal/state/machines.json` until it saves its own, leaving that copy as it was. It also
//! draws the ids of new machines and names the hub that serves this Client's Session.

// module-layer: workflow

use crate::machine_add::Proposal;
use crate::machines::{Catalog, Edit, Error, ProfileId};
use orchbee_local_runtime::{
    DataRoot, OpenedRecord, SessionName, VersionedFile, VersionedRecord, VersionedWriter,
};
use orchbee_machine_hub_client::{AttachFailure, Target, data_root};
use std::{
    io,
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

/// The catalog this process keeps while the record's version is one it cannot use: such a record
/// is never rewritten, so the store starts empty and keeps changes here until the process ends.
static MEMORY: Mutex<Option<Catalog>> = Mutex::new(None);

/// The hub this Client process attaches to: the one serving its environment's data root, for the
/// Session this invocation targets, started from this program when none runs.
///
/// # Errors
///
/// [`AttachFailure::DataRoot`] when the data root or the Session cannot be told, and
/// [`AttachFailure::Unavailable`] when this program's path cannot be read.
pub fn hub_target() -> Result<Target, AttachFailure> {
    Ok(Target {
        root: data_root()?,
        session: crate::local_activation::target_session_name().ok_or(AttachFailure::DataRoot)?,
        program: std::env::current_exe().map_err(|_| AttachFailure::Unavailable)?,
    })
}

/// Whether a Session of this computer still saves the Machine `id`, so the answers this computer
/// remembers for it stay: a Session made with `session create --copy` keeps its machines' IDs and
/// shares those answers. A data root or catalog that cannot be read counts as saving it.
pub fn still_saved(id: &str) -> bool {
    match DataRoot::resolve(|name| std::env::var_os(name)) {
        Ok(root) => Store::still_saved(&root, id),
        Err(_) => true,
    }
}

/// A fresh machine id: 128 random bits as 32 lowercase hexadecimal digits.
///
/// # Errors
///
/// [`Error::Storage`] when this computer gives no random bits.
pub fn new_profile_id() -> Result<ProfileId, Error> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| Error::Storage)?;
    ProfileId::parse(&bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
        .ok_or(Error::Storage)
}

/// The largest `machines.json` read or written, which a copy of a Session's catalog keeps too.
const MAX_BYTES: usize = orchbee_local_runtime::MACHINES_RECORD_LIMIT;

/// How long a commit waits while another writer holds the writer lock. A writer holds it for one
/// read and replacement, so writers that start together, such as two `machine connect`s of one
/// machine, each commit in turn; a lock still held after the wait has an owner that is not
/// finishing, and the commit is refused `busy`.
const WRITER_WAIT: Duration = Duration::from_secs(1);

/// How often a waiting commit tries the writer lock again.
const WRITER_POLL: Duration = Duration::from_millis(10);

pub struct Store {
    record: VersionedFile,
}
impl Store {
    /// The catalog of the Session this invocation targets, in the data root its environment
    /// names.
    pub fn configured() -> Result<Self, Error> {
        let root =
            DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| Error::Configuration)?;
        let session = crate::local_activation::session_selection::target_session_name()
            .ok_or(Error::Configuration)?;
        Ok(Self::in_session(root, &session))
    }
    /// The catalog of `session` in `root`, spelled as its folder is, for a reader that resolved
    /// both from its own view of the environment.
    pub fn in_session(root: DataRoot, session: &SessionName) -> Self {
        Self {
            record: VersionedFile::session(root, VersionedRecord::Machines, session),
        }
    }
    /// Every catalog `root` holds: each Session folder's, `default`'s, and the copy in
    /// `internal/state/` that releases before per-Session catalogs kept. A Session folder that
    /// cannot be listed is left out.
    pub fn every(root: &DataRoot) -> Vec<Self> {
        let device = Self {
            record: VersionedFile::device(root.clone(), VersionedRecord::Machines),
        };
        let sessions = Self::sessions(root).unwrap_or_else(|| vec![SessionName::default_session()]);
        let mut stores: Vec<Self> = sessions
            .iter()
            .map(|session| Self::in_session(root.clone(), session))
            .collect();
        stores.push(device);
        stores
    }
    /// Whether a Session catalog of `root` saves the Machine `id`: each Session folder's and
    /// `default`'s, where a Session that reads the shared copies reads the copy in
    /// `internal/state/` until it saves its own; that copy no longer counts for it once it does.
    /// A catalog, or a listing of the Session folders, that cannot be read counts as saving it.
    pub fn still_saved(root: &DataRoot, id: &str) -> bool {
        Self::sessions(root).is_none_or(|sessions| {
            sessions
                .iter()
                .any(|session| Self::in_session(root.clone(), session).saves(id))
        })
    }
    /// `default` and each other Session with a folder in `root`, or `None` when `sessions/`
    /// cannot be listed. A folder entry that cannot be read is left out.
    fn sessions(root: &DataRoot) -> Option<Vec<SessionName>> {
        let mut sessions = vec![SessionName::default_session()];
        let entries = match std::fs::read_dir(root.sessions()) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Some(sessions),
            Err(_) => return None,
        };
        for entry in entries.filter_map(Result::ok) {
            if let Some(name) = entry.file_name().to_str()
                && entry.file_type().is_ok_and(|kind| kind.is_dir())
                && let Ok(session) = SessionName::parse(name)
                && !session.is_default()
            {
                sessions.push(session);
            }
        }
        Some(sessions)
    }
    fn saves(&self, id: &str) -> bool {
        match self.record.read(MAX_BYTES, admits) {
            Ok(OpenedRecord::Absent) => false,
            Ok(OpenedRecord::Readable(bytes)) => Catalog::parse(&bytes).is_none_or(|catalog| {
                catalog
                    .profiles
                    .iter()
                    .any(|profile| profile.id.as_str() == id)
            }),
            Ok(OpenedRecord::Unusable(_)) | Err(_) => true,
        }
    }
    /// A read keeps a migrated earlier record in memory; only a commit persists it.
    pub fn read(&self) -> Result<Catalog, Error> {
        match decode(self.record.read(MAX_BYTES, admits).map_err(storage)?)? {
            Stored::Current(catalog) => Ok(catalog),
            Stored::Unusable => Ok(remembered()),
        }
    }
    /// Re-read while holding the writer lock, after remote preparation has ended. Opening under
    /// the lock backs up and persists an earlier record before this edit replaces it.
    pub fn commit(&self, edit: &Edit) -> Result<(Catalog, bool), Error> {
        self.commit_with(|_| Ok(edit.clone()))
    }
    /// Resolves `selector` with [`Catalog::resolve`] under the writer lock, so the machine changed
    /// is the one the catalog names at commit time, and applies the edit built for its ID.
    pub fn commit_selected(
        &self,
        selector: &str,
        edit: impl FnOnce(ProfileId) -> Edit,
    ) -> Result<(Catalog, bool, ProfileId), Error> {
        let mut chosen = None;
        let (catalog, changed) = self.commit_with(|catalog| {
            let id = catalog.resolve(selector)?.id.clone();
            chosen = Some(id.clone());
            Ok(edit(id))
        })?;
        Ok((catalog, changed, chosen.ok_or(Error::NotFound)?))
    }
    fn commit_with(
        &self,
        edit: impl FnOnce(&Catalog) -> Result<Edit, Error>,
    ) -> Result<(Catalog, bool), Error> {
        let (mut writer, opened) = self.acquire()?;
        let current = match decode(opened.map_err(storage)?)? {
            Stored::Current(catalog) => catalog,
            Stored::Unusable => {
                let current = remembered();
                let (next, changed) = current.edit(&edit(&current)?)?;
                if let Ok(mut memory) = MEMORY.lock() {
                    *memory = Some(next.clone());
                }
                return Ok((next, changed));
            }
        };
        let (next, changed) = current.edit(&edit(&current)?)?;
        if changed {
            let bytes = serde_json::to_vec_pretty(&next.json()).map_err(|_| Error::Storage)?;
            if bytes.len() > MAX_BYTES {
                return Err(Error::Capacity);
            }
            writer.replace(&bytes).map_err(storage)?;
        }
        Ok((next, changed))
    }
    /// Takes the writer lock and opens the record under it, outlasting another writer's hold for
    /// at most [`WRITER_WAIT`].
    fn acquire(&self) -> Result<(VersionedWriter, io::Result<OpenedRecord>), Error> {
        let deadline = Instant::now() + WRITER_WAIT;
        loop {
            match self.record.acquire(MAX_BYTES, admits) {
                Err(error)
                    if error.kind() == io::ErrorKind::WouldBlock && Instant::now() < deadline =>
                {
                    thread::sleep(WRITER_POLL);
                }
                acquired => return acquired.map_err(storage),
            }
        }
    }
}
enum Stored {
    Current(Catalog),
    /// The record's version is one this build cannot use.
    Unusable,
}
fn admits(bytes: &[u8]) -> bool {
    Catalog::parse(bytes).is_some()
}
fn decode(opened: OpenedRecord) -> Result<Stored, Error> {
    match opened {
        OpenedRecord::Absent => Ok(Stored::Current(Catalog::default())),
        OpenedRecord::Unusable(_) => Ok(Stored::Unusable),
        OpenedRecord::Readable(bytes) => Catalog::parse(&bytes)
            .map(Stored::Current)
            .ok_or(Error::InvalidCatalog),
    }
}
fn remembered() -> Catalog {
    MEMORY
        .lock()
        .ok()
        .and_then(|memory| memory.clone())
        .unwrap_or_default()
}
fn storage(error: io::Error) -> Error {
    if error.kind() == io::ErrorKind::WouldBlock {
        Error::Busy
    } else {
        Error::Storage
    }
}
impl Store {
    /// Saves `proposal`'s record once its draft is `online`; the hub that rereads the catalog keeps
    /// the draft's link.
    pub fn save(&self, proposal: &Proposal) -> Result<(Catalog, bool), Error> {
        self.commit(&proposal.edit())
    }
}

impl crate::machine_port::MachineStore for Store {
    fn read(&self) -> Result<Catalog, Error> {
        Self::read(self)
    }
    fn commit(&self, edit: &Edit) -> Result<(Catalog, bool), Error> {
        Self::commit(self, edit)
    }
    fn save(&self, proposal: &Proposal) -> Result<(Catalog, bool), Error> {
        Self::save(self, proposal)
    }
    fn new_id(&self) -> Result<ProfileId, Error> {
        new_profile_id()
    }
}

#[cfg(all(test, windows))]
mod tests;
