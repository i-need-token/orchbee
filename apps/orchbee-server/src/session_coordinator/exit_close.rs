//! Admits the canonical Close owed to an interactive Shell, or a launch created to close on exit,
//! that exited with code 0. It decides
//! eligibility from retained creation facts and committed Presentation membership, then reuses
//! the ordinary Panel Close admission, or the content Close of a terminal beside other contents.
//! It does not observe Host lifecycle, dispose terminals, or publish removal; the existing Close
//! continuation owns every effect after admission.

use std::time::Instant;

use orchbee_workbench_protocol::{
    Panel, PanelNode, PresentationBinding, ProtocolVersion, Snapshot, TerminalContent,
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchContentId,
    WorkbenchPanelId, WorkbenchRequestId, WorkbenchTabId, WorkbenchTerminalContextId,
};

use super::{SessionCoordinator, TargetLifecycle, target_lifecycle::target_binding};
use crate::terminal_coordinator::{BindingViewerTarget, TerminalPhase, WorkerPlacement};

impl SessionCoordinator {
    /// `target` names the exact physical terminal whose Host exit record with exit code 0 Server
    /// has just validated. Returns whether this call admitted a new Close. A target that is already
    /// fenced, launched as a non-interactive program without close-on-exit, a child or a main
    /// terminal with children, or no longer the retained Started incarnation keeps its settled
    /// output. The Panel's only content closes its Panel; one beside other contents closes alone.
    pub(crate) fn close_after_normal_exit(
        &mut self,
        target: BindingViewerTarget,
        request_id: impl FnOnce() -> Option<WorkbenchRequestId>,
        serving: &[WorkerPlacement],
        owner_available: bool,
        now: Instant,
    ) -> bool {
        if self.target_lifecycle(target) != TargetLifecycle::Unfenced {
            return false;
        }
        let Some(retained) = self
            .terminals
            .retained_create_for_binding(target.terminal_id, target.worker.worker_id)
        else {
            return false;
        };
        let started = matches!(
            retained.phase,
            TerminalPhase::Started { identity, .. } if identity == target.identity
        );
        if !started
            || retained.worker_generation != target.worker.generation
            || !retained.closes_on_exit
        {
            return false;
        }
        let Some(snapshot) = self
            .workbench
            .as_ref()
            .map(|authority| authority.snapshot())
        else {
            return false;
        };
        let Some((terminal_context_id, tab_id, panel_id, content_id)) =
            target_binding(target).and_then(|binding| lone_primary(snapshot, &binding))
        else {
            return false;
        };
        let (session_id, expected_revision) = (snapshot.session_id.clone(), snapshot.revision);
        let Some(request_id) = request_id() else {
            return false;
        };
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id,
            session_id,
            expected_revision,
            action: match content_id {
                None => WorkbenchAction::PanelClose {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id: None,
                },
                Some(content_id) => WorkbenchAction::ContentClose {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    content_id,
                },
            },
        };
        self.execute_terminal_tab_close(command, serving, owner_available, now)
            .is_some_and(|result| {
                matches!(
                    result.outcome,
                    WorkbenchCommandOutcome::PanelCloseAccepted { .. }
                        | WorkbenchCommandOutcome::TabCloseAccepted { .. }
                        | WorkbenchCommandOutcome::ContentCloseAccepted { .. }
                )
            })
    }
}

/// The Panel holding a terminal content without children whose main terminal is bound to
/// `binding`, and that content's identity when the Panel holds other contents too.
fn lone_primary(
    snapshot: &Snapshot,
    binding: &PresentationBinding,
) -> Option<(
    WorkbenchTerminalContextId,
    WorkbenchTabId,
    WorkbenchPanelId,
    Option<WorkbenchContentId>,
)> {
    fn visit<'snapshot>(
        node: &'snapshot PanelNode,
        binding: &PresentationBinding,
    ) -> Option<(&'snapshot Panel, &'snapshot TerminalContent)> {
        match node {
            PanelNode::Panel(panel) => panel
                .terminals()
                .find(|terminal| {
                    terminal.child_presentations.is_empty()
                        && terminal.primary_presentation.binding.as_ref() == Some(binding)
                })
                .map(|terminal| (panel, terminal)),
            PanelNode::Split { children, .. } => {
                children.iter().find_map(|slot| visit(&slot.node, binding))
            }
        }
    }
    snapshot.terminal_contexts.iter().find_map(|context| {
        context.tabs.iter().find_map(|tab| {
            let (panel, terminal) = visit(&tab.root, binding)?;
            let content_id = if panel.contents.len() > 1 {
                Some(
                    WorkbenchContentId::parse(
                        terminal.primary_presentation.presentation_id.as_str(),
                    )
                    .ok()?,
                )
            } else {
                None
            };
            Some((
                context.terminal_context_id.clone(),
                tab.tab_id.clone(),
                panel.panel_id.clone(),
                content_id,
            ))
        })
    })
}
