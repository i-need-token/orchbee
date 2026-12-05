//! The claim a Client makes on an Agent notification before it raises it, so that one Client of
//! this computer, a TUI or a desktop window, raises each Agent state.

// module-layer: workflow

use crate::agent_notifications::NotificationEvent;
use orchbee_local_runtime::{DataRoot, claim_notification};

/// Whether this Client raises the notification about `event`: false only when another Client of
/// this computer claimed it first. Without a data root there is nothing to share a claim through,
/// and this Client raises it.
pub(crate) fn claimed(event: &NotificationEvent) -> bool {
    match DataRoot::resolve(|name| std::env::var_os(name)) {
        Ok(root) => claim_notification(
            &root,
            &orchbee_local_runtime::NotificationEvent::new(
                &event.presentation,
                &event.generation,
                &event.host_epoch,
                &event.host_terminal_id,
                event.sequence,
            ),
        ),
        Err(_) => true,
    }
}
