//! Exact routing facts from an admitted Snapshot, without selectors or display rows.
use orchbee_client_server_protocol::{SessionId, TerminalId, WorkerId};
use orchbee_workbench_protocol::{PanelNode, Snapshot, TerminalPresentationId, WorkbenchPanelId};

/// Protocol-validated routing identities; construction alone does not prove Snapshot membership.
#[derive(Clone, Debug)]
pub struct Binding {
    pub session: SessionId,
    pub worker: WorkerId,
    pub terminal: TerminalId,
}

impl Binding {
    /// Admit wire identity syntax without querying or selecting a live terminal.
    ///
    /// # Errors
    /// Returns `InvalidBinding` if any Session, Worker or terminal identity is malformed.
    pub fn parse(session: &str, worker: &str, terminal: &str) -> Result<Self, InvalidBinding> {
        Ok(Self {
            session: SessionId::parse(session).map_err(|_| InvalidBinding)?,
            worker: WorkerId::parse(worker).map_err(|_| InvalidBinding)?,
            terminal: TerminalId::parse(terminal).map_err(|_| InvalidBinding)?,
        })
    }
}

/// At least one routing identity failed the destination protocol's syntax checks.
#[derive(Debug)]
pub struct InvalidBinding;

/// Separate an absent terminal binding from identities invalid for the input protocol.
#[derive(Debug)]
pub enum TerminalError {
    Unavailable(WorkbenchPanelId),
    InvalidBinding,
}

/// The exact terminal a start runs in, with its Server routing, from one admitted Snapshot.
pub(crate) struct StartTerminal {
    pub(crate) binding: Binding,
    pub(crate) presentation: TerminalPresentationId,
}

/// Resolve the requested Panel's main terminal, or with `child` that exact child terminal of it;
/// never another member. The caller owns Snapshot admission and freshness checks.
///
/// # Errors
/// Returns `Unavailable` for a missing Panel or member, or one whose terminal is not bound yet,
/// and `InvalidBinding` when its routing identities cannot be admitted by the input protocol.
pub(crate) fn terminal(
    snapshot: &Snapshot,
    panel: &WorkbenchPanelId,
    child: Option<&TerminalPresentationId>,
) -> Result<StartTerminal, TerminalError> {
    fn find<'a>(
        node: &'a PanelNode,
        panel: &WorkbenchPanelId,
        child: Option<&TerminalPresentationId>,
    ) -> Option<&'a orchbee_workbench_protocol::Presentation> {
        match node {
            PanelNode::Panel {
                panel_id,
                primary_presentation,
                child_presentations,
            } if panel_id == panel => match child {
                None => Some(primary_presentation),
                Some(child) => child_presentations
                    .iter()
                    .find(|member| &member.presentation_id == child),
            },
            PanelNode::Panel { .. } => None,
            PanelNode::Split { children, .. } => children
                .iter()
                .find_map(|slot| find(&slot.node, panel, child)),
        }
    }
    let presentation = snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .find_map(|tab| find(&tab.root, panel, child))
        .ok_or_else(|| TerminalError::Unavailable(panel.clone()))?;
    let binding = presentation
        .binding
        .as_ref()
        .ok_or_else(|| TerminalError::Unavailable(panel.clone()))?;
    Ok(StartTerminal {
        binding: Binding::parse(
            snapshot.session_id.as_str(),
            binding.worker_id.as_str(),
            binding.terminal_id.as_str(),
        )
        .map_err(|_| TerminalError::InvalidBinding)?,
        presentation: presentation.presentation_id.clone(),
    })
}
