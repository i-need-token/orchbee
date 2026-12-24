//! What the startup Terminal's shell itself reports about the line a start typed into it: managed
//! PowerShell, zsh, bash and fish echo the line's run token when its command starts and when it
//! ends.
use super::{binding::Binding, processes};
use crate::{local_client::LocalClient, terminal_projection::TerminalProjection};
use orchbee_agent_observation_protocol::AgentRunToken;
use orchbee_client_server_protocol::{
    TerminalViewerAction, TerminalViewerOutcome, TerminalViewerRequest, ViewerId,
};
use orchbee_local_ipc::LocalIo;
use orchbee_terminal_protocol::TerminalTextFrame;
use std::time::{Duration, Instant};

/// The pause before asking again for the first frame of a new viewer.
const FRAME_PAUSE: Duration = Duration::from_millis(10);

/// Whether the shell reported the end of the command marked `token`, from one frame of its
/// terminal. A command it has not started yet has not ended. `None` where the shell marks no
/// commands, as cmd does, or when no frame could be read; the reader is released either way.
pub fn ended(
    client: &mut LocalClient,
    binding: &Binding,
    token: &AgentRunToken,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Option<bool> {
    let attachment = processes::attach(client, deadline, binding, wake).ok()?;
    let projection = TerminalProjection::new(attachment.id, attachment.epoch)
        .with_host_terminal(attachment.host_terminal.clone());
    let frame = first_frame(client, &attachment.viewer, projection, deadline, wake);
    let _released = exchange(
        client,
        TerminalViewerAction::Detach {
            attachment_id: attachment.viewer,
        },
        deadline,
        wake,
    );
    let command = frame?.command_observation?.command;
    Some(command.is_some_and(|command| {
        command.completed && format!("{:032x}", u128::from_be_bytes(command.id)) == token.as_str()
    }))
}

fn first_frame(
    client: &mut LocalClient,
    viewer: &ViewerId,
    mut projection: TerminalProjection,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Option<TerminalTextFrame> {
    loop {
        let poll = TerminalViewerAction::Poll {
            attachment_id: viewer.clone(),
        };
        match exchange(client, poll, deadline, wake)? {
            TerminalViewerOutcome::Empty {} => {
                if crate::agent_runtime::wait_backoff(wake, FRAME_PAUSE) {
                    return None;
                }
            }
            TerminalViewerOutcome::Record(record) => {
                if let Some(feedback) = projection.receive_for_geometry(&record, None).ok()? {
                    if matches!(feedback, TerminalViewerAction::FrameApplied { .. }) {
                        return projection.take_frame();
                    }
                    let TerminalViewerOutcome::FeedbackAccepted {} =
                        exchange(client, feedback, deadline, wake)?
                    else {
                        return None;
                    };
                }
            }
            TerminalViewerOutcome::Attached { .. }
            | TerminalViewerOutcome::Detached { .. }
            | TerminalViewerOutcome::FeedbackAccepted { .. }
            | TerminalViewerOutcome::RowsRejected { .. }
            | TerminalViewerOutcome::Rejected { .. }
            | TerminalViewerOutcome::Unavailable { .. } => return None,
        }
    }
}

fn exchange(
    client: &mut LocalClient,
    action: TerminalViewerAction,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Option<TerminalViewerOutcome> {
    let request = TerminalViewerRequest::new(super::obcs_identity().ok()?, action);
    client
        .submit_terminal_viewer_cancellable(request, Some(deadline), wake)
        .ok()
        .filter(|_| Instant::now() < deadline)
        .map(orchbee_client_server_protocol::TerminalViewerResult::into_outcome)
}
