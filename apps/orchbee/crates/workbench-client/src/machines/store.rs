//! The only writer of the private saved-machine catalogs: each Session keeps its own in
//! `sessions/<name>/machines.json`, and `default` reads the copy an earlier release kept in
//! `internal/state/machines.json` until it saves its own, leaving that copy as it was. Where
//! Sessions do not keep their own yet ([`super::per_session`]), every Session uses that copy.
use super::{Catalog, Edit, Error, ProfileId};
use orchbee_local_runtime::{DataRoot, OpenedRecord, SessionName, VersionedFile, VersionedRecord};
use std::{io, sync::Mutex};

/// The catalog this process keeps while the record's version is one it cannot use: such a record
/// is never rewritten, so the store starts empty and keeps changes here until the process ends.
static MEMORY: Mutex<Option<Catalog>> = Mutex::new(None);

/// The largest `machines.json` read or written: a guard against a damaged file, about 150,000
/// machines, so no person's machines reach it.
const MAX_BYTES: usize = 64 * 1024 * 1024;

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
            record: super::session_record(root, VersionedRecord::Machines, session),
        }
    }
    /// Every catalog `root` holds: each Session folder's, `default`'s, and the copy in
    /// `internal/state/` that releases before per-Session catalogs kept. A Session folder that
    /// cannot be listed is left out.
    pub fn every(root: &DataRoot) -> Vec<Self> {
        let device = Self {
            record: VersionedFile::device(root.clone(), VersionedRecord::Machines),
        };
        if !super::per_session() {
            return vec![device];
        }
        let mut sessions = vec![SessionName::default_session()];
        if let Ok(entries) = std::fs::read_dir(root.sessions()) {
            for entry in entries.filter_map(Result::ok) {
                let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
                    continue;
                };
                if entry.file_type().is_ok_and(|kind| kind.is_dir())
                    && let Ok(session) = SessionName::parse(&name)
                    && !session.is_default()
                {
                    sessions.push(session);
                }
            }
        }
        let mut stores: Vec<Self> = sessions
            .iter()
            .map(|session| Self::in_session(root.clone(), session))
            .collect();
        stores.push(device);
        stores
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
        let (mut writer, opened) = self.record.acquire(MAX_BYTES, admits).map_err(storage)?;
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
#[cfg(all(test, windows))]
mod tests;
