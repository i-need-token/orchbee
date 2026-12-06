//! The remembered-position fixture shared by unit tests and the Workbench Client's store tests.

use super::Position;
use crate::workbench_projection::ClientContextLocation;

/// The remembered position of a Workspace whose id and terminal context id are both `context`.
pub fn position(context: u32) -> Position {
    Position {
        location: {
            let fixture_context_id = orchbee_workbench_protocol::WorkbenchTerminalContextId::parse(
                &format!("{context:032x}"),
            )
            .unwrap();
            ClientContextLocation::Workspace {
                workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                    fixture_context_id.as_str(),
                )
                .unwrap(),
                terminal_context_id: fixture_context_id,
            }
        },
        member: None,
    }
}
