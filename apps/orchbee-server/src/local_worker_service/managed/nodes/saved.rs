//! The names a person gave the machines the Session saves. The Clients own the catalog and read it
//! themselves; a command in a terminal on another machine has none to read, so the Server names
//! the machines for it. This reads no address, and each answer reads the names again.

use orchbee_local_runtime::{
    DataRoot, MACHINES_RECORD_LIMIT, OpenedRecord, SessionName, VersionedFile, VersionedRecord,
};
use orchbee_machine_protocol::MachineId;
use serde::Deserialize;

/// What the Server reads of the catalog, which holds more.
#[derive(Deserialize)]
struct Catalog {
    profiles: Vec<Profile>,
}

#[derive(Deserialize)]
struct Profile {
    id: String,
    label: String,
}

/// Each machine the Session's catalog saves with its name, in the catalog's order; none of a
/// catalog that cannot be read.
pub(super) fn named(root: &DataRoot, session: &SessionName) -> Vec<(MachineId, String)> {
    let opened = VersionedFile::session(root.clone(), VersionedRecord::Machines, session)
        .read(MACHINES_RECORD_LIMIT, |bytes| catalog(bytes).is_some());
    let Ok(OpenedRecord::Readable(bytes)) = opened else {
        return Vec::new();
    };
    catalog(&bytes)
        .map(|catalog| catalog.profiles)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|profile| Some((MachineId::new(profile.id).ok()?, profile.label)))
        .collect()
}

fn catalog(bytes: &[u8]) -> Option<Catalog> {
    serde_json::from_slice(bytes).ok()
}
