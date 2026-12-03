//! Storage identity for the Client's optional position cache: the record in the data root's folder
//! of the Session whose runtime the Client admitted, which is named after it. A Client in a remote
//! node's terminal has none.

use orchbee_local_runtime::{DataRoot, SessionName, VersionedFile, VersionedRecord};
use std::{io, path::Path};

pub(super) fn storage(runtime: &Path) -> io::Result<VersionedFile> {
    let root = DataRoot::resolve(|name| std::env::var_os(name))
        .map_err(|_| io::Error::from(io::ErrorKind::NotFound))?;
    // A remote node's runtime is for a Session of another computer, which has no folder here.
    if runtime
        .parent()
        .is_some_and(|base| orchbee_local_runtime::is_node_base(&root, base))
    {
        return Err(io::ErrorKind::Unsupported.into());
    }
    let name = runtime
        .file_name()
        .and_then(|leaf| leaf.to_str())
        .ok_or(io::ErrorKind::InvalidInput)?;
    Ok(VersionedFile::session(
        root,
        VersionedRecord::TuiPosition,
        &SessionName::parse(name)?,
    ))
}
