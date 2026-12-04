//! The folder each open Workspace last used on each machine it left, so that moving it back to one
//! returns it there: a Workspace's change of machine keeps the folder it leaves, under the machine
//! it leaves, and takes up the one it kept for the machine it goes to. The checkpoint keeps them,
//! so a Server that starts again remembers them too, and a Workspace's folders go with it.

use orchbee_workbench_protocol::{
    Snapshot, WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement, WorkbenchWorkspaceId,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The most folders kept, past which the one left longest ago goes: a Session's 1,024 Workspaces
/// may each have left a machine.
const MAXIMUM_WORKSPACE_FOLDERS: usize = 1_024;

/// Each open Workspace's folder on each machine it left, the one left longest ago first.
#[derive(Debug, Default)]
pub(super) struct WorkspaceFolders {
    rows: Vec<Row>,
}

#[derive(Debug)]
struct Row {
    workspace: WorkbenchWorkspaceId,
    machine: WorkbenchPlacement,
    folder: WorkbenchDirectoryPath,
}

/// A folder as the checkpoint's `workspaceFolders` list holds it.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredWorkspaceFolder {
    workspace_id: WorkbenchWorkspaceId,
    /// The machine the folder is on; omitted for this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    machine: Option<WorkbenchMachineId>,
    path: WorkbenchDirectoryPath,
}

impl WorkspaceFolders {
    /// The folder `workspace` last used on `machine`, which it has left since.
    pub(super) fn folder(
        &self,
        workspace: &WorkbenchWorkspaceId,
        machine: &WorkbenchPlacement,
    ) -> Option<&WorkbenchDirectoryPath> {
        self.rows
            .iter()
            .find(|row| row.workspace == *workspace && row.machine == *machine)
            .map(|row| &row.folder)
    }

    /// Keeps `folder`, which `workspace` left on `from` for `to`, and drops the one it kept for
    /// `to`, which it uses now. Only the Workspaces `snapshot` holds keep their folders.
    pub(super) fn moved(
        &mut self,
        snapshot: &Snapshot,
        workspace: &WorkbenchWorkspaceId,
        from: &WorkbenchPlacement,
        folder: WorkbenchDirectoryPath,
        to: &WorkbenchPlacement,
    ) {
        let open = open_workspaces(snapshot);
        self.rows.retain(|row| {
            open.contains(&row.workspace)
                && !(row.workspace == *workspace && (row.machine == *from || row.machine == *to))
        });
        if self.rows.len() >= MAXIMUM_WORKSPACE_FOLDERS {
            self.rows.remove(0);
        }
        self.rows.push(Row {
            workspace: workspace.clone(),
            machine: from.clone(),
            folder,
        });
    }

    /// The rows a checkpoint of `snapshot` writes: each open Workspace's folders, the one left
    /// longest ago first.
    pub(super) fn capture(&self, snapshot: &Snapshot) -> Vec<StoredWorkspaceFolder> {
        let open = open_workspaces(snapshot);
        self.rows
            .iter()
            .filter(|row| open.contains(&row.workspace))
            .map(|row| StoredWorkspaceFolder {
                workspace_id: row.workspace.clone(),
                machine: row.machine.machine().cloned(),
                path: row.folder.clone(),
            })
            .collect()
    }

    /// The folders `rows` keep for `snapshot`: each names an open Workspace and a machine no other
    /// row names for it, and there are at most 1,024; `None` for anything else, which refuses the
    /// whole document.
    pub(super) fn admit(rows: &[StoredWorkspaceFolder], snapshot: &Snapshot) -> Option<Self> {
        if rows.len() > MAXIMUM_WORKSPACE_FOLDERS {
            return None;
        }
        let open = open_workspaces(snapshot);
        let mut named = BTreeSet::new();
        let mut admitted = Vec::with_capacity(rows.len());
        for row in rows {
            let machine = WorkbenchPlacement::of(row.machine.as_ref());
            if !open.contains(&row.workspace_id)
                || !named.insert((row.workspace_id.clone(), machine.clone()))
            {
                return None;
            }
            admitted.push(Row {
                workspace: row.workspace_id.clone(),
                machine,
                folder: row.path.clone(),
            });
        }
        Some(Self { rows: admitted })
    }
}

/// Every Workspace `snapshot` holds.
fn open_workspaces(snapshot: &Snapshot) -> BTreeSet<&WorkbenchWorkspaceId> {
    snapshot
        .navigation
        .workspaces
        .iter()
        .map(|workspace| &workspace.workspace_id)
        .collect()
}
