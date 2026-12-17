//! Typed popup lifecycle adapters share the actor without impersonating a plugin.
use super::{
    AsLocalIo, Duration, LocalClient, PluginAction, PluginOutcome, PopupRunner, PopupSpec,
    ProtocolVersion, Reason, request_id,
};
use orchbee_workbench_protocol::{
    ConfiguredCommandAction, ConfiguredCommandFailure, ConfiguredCommandOutcome,
    ConfiguredCommandRequest, PluginFailure,
};

#[derive(Clone, Copy)]
pub(super) enum PopupKind {
    Configured,
    Plugin,
}
impl PopupKind {
    pub(super) fn of(spec: &PopupSpec) -> Self {
        match spec {
            PopupSpec::Configured(_) => Self::Configured,
            PopupSpec::Plugin(_) => Self::Plugin,
        }
    }
}
pub(super) enum PopupOutcome {
    Opened(String),
    /// Whether the popup's program has ended.
    State(bool),
    /// The Server could not read the popup's state now, which says nothing about the popup.
    Unread,
    Closing,
    Closed,
    Refused(Reason),
}
impl PopupOutcome {
    pub(super) fn plugin(outcome: PluginOutcome) -> Result<Self, Reason> {
        match outcome {
            PluginOutcome::PopupOpened { title, .. } => Ok(Self::Opened(title)),
            PluginOutcome::PopupState { settled, .. } => Ok(Self::State(settled)),
            PluginOutcome::PopupClosing { .. } => Ok(Self::Closing),
            PluginOutcome::PopupClosed { .. } => Ok(Self::Closed),
            PluginOutcome::Failed { .. } => Ok(Self::Refused(Reason::TargetUnavailable)),
            PluginOutcome::PopupUnknown { .. }
            | PluginOutcome::PanelObserved { .. }
            | PluginOutcome::PanelFound { .. }
            | PluginOutcome::Started { .. }
            | PluginOutcome::Logs { .. }
            | PluginOutcome::Cancellation { .. }
            | PluginOutcome::Unknown { .. } => Err(Reason::Interrupted),
        }
    }
    pub(super) fn configured(outcome: ConfiguredCommandOutcome) -> Result<Self, Reason> {
        use ConfiguredCommandFailure as F;
        use ConfiguredCommandOutcome as O;
        match outcome {
            O::PopupOpened { title, .. } => Ok(Self::Opened(title)),
            O::PopupState { settled, .. } => Ok(Self::State(settled)),
            O::PopupClosing { .. } => Ok(Self::Closing),
            O::PopupClosed { .. } => Ok(Self::Closed),
            O::PopupUnknown { .. }
            | O::Failed {
                reason: F::PhysicalUnknown,
            } => Err(Reason::Interrupted),
            O::Failed { reason } => Ok(Self::Refused(match reason {
                F::StaleSource => Reason::StaleView,
                F::Busy => Reason::Busy,
                F::Denied
                | F::InvalidIntent
                | F::SessionMismatch
                | F::Unavailable
                | F::Conflict
                | F::NotFound
                | F::SourceExited
                | F::PhysicalUnknown => Reason::TargetUnavailable,
            })),
            // This phase consumes its requested plugin/popup receipt; other receipt kinds cannot confirm that operation.
            _ => Err(Reason::Interrupted),
        }
    }
}
impl PopupRunner {
    pub(super) fn configured(
        &self,
        client: &mut LocalClient,
        action: ConfiguredCommandAction,
    ) -> Result<ConfiguredCommandOutcome, Reason> {
        let deadline = self.clock.now()
            + if matches!(action, ConfiguredCommandAction::PopupOpen { .. }) {
                Duration::from_secs(20)
            } else {
                Duration::from_secs(2)
            };
        client
            .configured_command(
                ConfiguredCommandRequest {
                    protocol_version: ProtocolVersion,
                    session_id: self.session.clone(),
                    request_id: request_id()?,
                    action,
                },
                deadline,
                Some(self.wake.as_local_io()),
            )
            .map(|reply| reply.outcome)
            .map_err(|_| Reason::ProjectionUnavailable)
    }
    /// Reads whether the popup's program has ended. The Server looks at one terminal at a time for
    /// the whole Session, and saving the Session looks at every one, so a read often finds it busy.
    pub(super) fn read_popup(
        &self,
        client: &mut LocalClient,
        kind: PopupKind,
    ) -> Result<PopupOutcome, Reason> {
        let popup_id = self.id.clone();
        match kind {
            PopupKind::Configured => {
                use ConfiguredCommandFailure as F;
                match self.configured(client, ConfiguredCommandAction::PopupRead { popup_id })? {
                    ConfiguredCommandOutcome::Failed {
                        reason: F::Busy | F::Unavailable | F::Conflict | F::PhysicalUnknown,
                    } => Ok(PopupOutcome::Unread),
                    outcome => PopupOutcome::configured(outcome),
                }
            }
            PopupKind::Plugin => {
                use PluginFailure as F;
                match self.plugin(client, PluginAction::PopupRead { popup_id })? {
                    PluginOutcome::Failed {
                        reason: F::Busy | F::Unavailable | F::Conflict | F::PhysicalUnknown,
                    } => Ok(PopupOutcome::Unread),
                    outcome => PopupOutcome::plugin(outcome),
                }
            }
        }
    }
    pub(super) fn close_popup(
        &self,
        client: &mut LocalClient,
        kind: PopupKind,
    ) -> Result<PopupOutcome, Reason> {
        let popup_id = self.id.clone();
        match kind {
            PopupKind::Configured => self
                .configured(client, ConfiguredCommandAction::PopupClose { popup_id })
                .and_then(PopupOutcome::configured),
            PopupKind::Plugin => self
                .plugin(client, PluginAction::PopupClose { popup_id })
                .and_then(PopupOutcome::plugin),
        }
    }
}
