//! One read-only attachment samples frame metadata and the existing Windows Job facts.
use super::{
    BorrowedFd, Failure, FailureKind, Instant, LocalClient, Snapshot, Target, TerminalViewerAction,
    TerminalViewerRequest, attach_viewer_cancellable, obcs_request_id,
    poll_terminal_frame_cancellable, process_info, viewer_unavailable,
};
use crate::{
    cli::{
        agent_name, session_machines,
        terminal_observation::{Metadata, Read},
    },
    terminal_content::runs_here,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchTerminalContextId};

pub(in crate::cli) fn read(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    target: &Target,
    deadline: Instant,
    wake: Option<BorrowedFd<'_>>,
) -> Result<Read, Failure> {
    // Every row of a list would otherwise wait for a machine that does not answer.
    let row = crate::cli::results::terminal_select(snapshot, target)?;
    let machine = agent_name::machine(snapshot, &row.presentation_id);
    if let Some(away) = machine.and_then(|machine| session_machines::away(&machine)) {
        return Err(viewer_unavailable().machine_silent(away, &row.presentation_id));
    }
    let (row, viewer, attachment, epoch, projection) =
        attach_viewer_cancellable(client, deadline, snapshot, target, wake)?;
    let presentation = row.presentation_id.clone();
    let result = (|| {
        let identity = |_| Failure::new(FailureKind::InternalFailure);
        let here = runs_here(
            snapshot,
            &WorkbenchTerminalContextId::parse(&row.terminal_context_id).map_err(identity)?,
            &TerminalPresentationId::parse(&row.presentation_id).map_err(identity)?,
        );
        let frame = poll_terminal_frame_cancellable(client, deadline, &viewer, projection, wake)?;
        let metadata = Metadata {
            route: frame.route,
            columns: frame.geometry.columns,
            rows: frame.geometry.rows,
            alternate_screen: frame.alternate_screen,
            scrollback_rows: frame.scrollback_rows,
            title: frame.title.clone(),
            current_directory: frame.current_directory.clone(),
        };
        // Do not retain a complete terminal screen for every Panel in a list.
        drop(frame);
        let processes = process_info::read_attached_optional(
            client,
            deadline,
            snapshot,
            row,
            (&viewer, attachment, epoch),
            wake,
        )?;
        Ok(Read {
            here,
            frame: metadata,
            processes,
        })
    })();
    detach_after(result, || {
        if let Ok(request_id) = obcs_request_id() {
            let _ = client.submit_terminal_viewer_cancellable(
                TerminalViewerRequest::new(
                    request_id,
                    TerminalViewerAction::Detach {
                        attachment_id: viewer,
                    },
                ),
                Some(deadline),
                wake,
            );
        }
    })
    .map_err(|failure| session_machines::blame(failure, snapshot, &presentation))
}

fn detach_after<T>(result: Result<T, Failure>, detach: impl FnOnce()) -> Result<T, Failure> {
    detach();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detach_is_attempted_after_both_successful_and_failed_observations() {
        for result in [Ok(()), Err(Failure::new(FailureKind::Denied))] {
            let detached = std::cell::Cell::new(false);
            let _ = detach_after(result, || detached.set(true));
            assert!(detached.get());
        }
    }
}
