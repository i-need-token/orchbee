//! The file contents whose text some Client holds unsaved changes for. The Client view registry
//! keeps each Client's list with its view and mirrors it here, and the Workbench authority reads it
//! to refuse any request that would remove a listed content. Its lock is a leaf: nothing else is
//! locked while it is held.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};

use orchbee_workbench_protocol::{UnsavedContents, WorkbenchClientId, WorkbenchContentId};

/// Each Client's unsaved file contents, shared by the registry that fills it and the authority
/// that reads it.
#[derive(Clone, Debug, Default)]
pub struct UnsavedEdits(Arc<Mutex<BTreeMap<WorkbenchClientId, UnsavedContents>>>);

impl UnsavedEdits {
    /// Keeps `contents` as the file contents Client `client_id` holds unsaved changes for; `None`
    /// forgets the Client's list.
    pub fn keep(&self, client_id: &WorkbenchClientId, contents: Option<UnsavedContents>) {
        let mut clients = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        match contents {
            Some(contents) => {
                clients.insert(client_id.clone(), contents);
            }
            None => {
                clients.remove(client_id);
            }
        }
    }

    /// Whether some Client holds unsaved changes for one of `contents`.
    pub fn holds_any<'a>(
        &self,
        contents: impl IntoIterator<Item = &'a WorkbenchContentId>,
    ) -> bool {
        let clients = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        !clients.is_empty()
            && contents.into_iter().any(|content| {
                clients
                    .values()
                    .any(|listed| listed.ids().contains(content))
            })
    }
}
