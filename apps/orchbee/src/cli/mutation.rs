//! One-effect Workbench mutation commands. Every invocation admits one
//! Client Connection, performs one bounded snapshot read that fixes the Session
//! identity, the expected revision, and every resolved target identity, then
//! submits exactly one `workbench.command` under a fresh request identity.
//! Nothing is retried or replayed: an ambiguous post-submission outcome
//! retires the session and surfaces as a typed `outcome-unknown` failure.

use crate::cli_text::CliText;
use orchbee_workbench_protocol::{
    LaunchProfileCatalogRevision, WorkbenchRevision, WorkbenchTerminalGeometry,
};
use serde_json::{Map, Value, json};

use super::Output;
use super::failure_output;
use crate::invocation::{MutationCommand, OutputFormat};
use crate::localization::Locale;

/// The definite one-command answer the CLI may print: request-side facts
/// (label, direction, resolved identities) are echoed for correlation and
/// every server-carried field is preserved — nothing is invented.
pub(super) struct Receipt {
    session_id: String,
    request_id: String,
    base_revision: WorkbenchRevision,
    schema_id: &'static str,
    action: &'static str,
    outcome: &'static str,
    revision: Option<WorkbenchRevision>,
    accepted_revision: Option<WorkbenchRevision>,
    close_request_id: Option<String>,
    ids: Vec<(&'static str, Option<String>)>,
    direction: Option<&'static str>,
    insert_index: Option<orchbee_workbench_protocol::WorkbenchTabInsertIndex>,
    workspace_insert_index: Option<orchbee_workbench_protocol::WorkbenchWorkspaceInsertIndex>,
    workspace_order: Option<orchbee_workbench_protocol::WorkbenchWorkspaceList>,
    workspace_sources: Option<orchbee_workbench_protocol::WorkbenchWorkspaceList>,
    panel_transfer: Option<orchbee_workbench_protocol::WorkbenchPanelTransfer>,
    label: Option<String>,
    custom_label: Option<orchbee_workbench_protocol::PanelLabelUpdate>,
    path: Option<String>,
    terminal: Option<TerminalFact>,
    /// The catalog-private revision a launch-profile command committed —
    /// sibling of `revision`, present only on profile create/delete.
    catalog_revision: Option<LaunchProfileCatalogRevision>,
    /// The profile name a `launch-profile create` stored — the catalog's
    /// `name`, distinct from a Workbench `label`.
    name: Option<String>,
    /// Text-only facts of a Tab or Workspace close, read from the snapshot
    /// the command resolved against; the machine document never carries it.
    closing: Option<Closing>,
    /// Text-only: the machine a `set-machine` command named, as the person typed it; the machine
    /// document names it by its `machine` token.
    machine_name: Option<String>,
    /// How a new web page was shown, and why `beside` became a new Tab; `browser open` reports
    /// it in a document of its own.
    web_placement: Option<(
        orchbee_workbench_protocol::WebContentPlacement,
        Option<orchbee_workbench_protocol::WebContentPlacementFallback>,
    )>,
}

/// What a close ends: the member's display label and its bound terminals,
/// and whether the CLI observed the member gone before answering.
#[derive(Clone, Debug)]
pub(super) struct Closing {
    pub(super) label: String,
    pub(super) terminals: usize,
    pub(super) finished: bool,
}

impl Receipt {
    pub(super) fn close_request_id(&self) -> Option<&str> {
        self.close_request_id.as_deref()
    }
    pub(super) fn launch_failure(&self) -> Option<super::FailureKind> {
        match self.terminal.as_ref().map(|terminal| terminal.outcome) {
            Some("pending" | "started") => None,
            Some("unknown") => Some(super::FailureKind::OutcomeUnknown),
            Some("failed") => Some(super::FailureKind::Rejected),
            _ => Some(super::FailureKind::ServiceUnavailable),
        }
    }

    pub(super) fn committed_revision(&self) -> Option<WorkbenchRevision> {
        self.revision
    }

    pub(super) fn request_id(&self) -> &str {
        &self.request_id
    }

    /// Every identity the receipt reports, in order; `None` is a `null` member.
    pub(super) fn ids(&self) -> impl Iterator<Item = (&'static str, Option<&str>)> {
        self.ids.iter().map(|(key, id)| (*key, id.as_deref()))
    }

    pub(super) fn id_value(&self, name: &str) -> Option<&str> {
        self.ids
            .iter()
            .find(|(key, _)| *key == name)
            .and_then(|(_, value)| value.as_deref())
    }

    pub(super) fn transfer(&self) -> Option<&orchbee_workbench_protocol::WorkbenchPanelTransfer> {
        self.panel_transfer.as_ref()
    }

    /// Whether the command committed a change, or found everything already as it asked.
    pub(super) fn outcome(&self) -> &'static str {
        self.outcome
    }

    /// How a new web page was shown, and why `beside` became a new Tab; `None` when the Area
    /// already showed the page.
    pub(super) fn web_placement(
        &self,
    ) -> Option<(
        orchbee_workbench_protocol::WebContentPlacement,
        Option<orchbee_workbench_protocol::WebContentPlacementFallback>,
    )> {
        self.web_placement
    }

    fn source(&self) -> Value {
        command_source(
            self.session_id.as_str(),
            self.request_id.as_str(),
            self.base_revision,
        )
    }

    pub(super) fn document(&self) -> Value {
        let mut result = Map::from_iter([
            ("action".to_owned(), json!(self.action)),
            ("outcome".to_owned(), json!(self.outcome)),
        ]);
        if let Some(revision) = self.revision {
            result.insert("revision".to_owned(), json!(revision));
        }
        if let Some(revision) = self.accepted_revision {
            result.insert("acceptedRevision".to_owned(), json!(revision));
        }
        if let Some(close_request_id) = &self.close_request_id {
            result.insert("closeRequestId".to_owned(), json!(close_request_id));
        }
        for (key, id) in &self.ids {
            result.insert((*key).to_owned(), json!(id));
        }
        if let Some(index) = self.insert_index {
            result.insert("insertIndex".to_owned(), json!(index));
        }
        if let Some(index) = self.workspace_insert_index {
            result.insert("insertIndex".to_owned(), json!(index));
        }
        if let Some(order) = &self.workspace_order {
            result.insert("workspaceOrder".to_owned(), json!(order));
        }
        if let Some(sources) = &self.workspace_sources {
            result.insert("workspaceIds".to_owned(), json!(sources));
        }
        if let Some(transfer) = &self.panel_transfer {
            result.insert("transfer".to_owned(), json!(transfer));
        }
        if let Some(direction) = self.direction {
            result.insert("direction".to_owned(), json!(direction));
        }
        if let Some(label) = &self.label {
            result.insert("label".to_owned(), json!(label));
        }
        if let Some(label) = &self.custom_label {
            result.insert("customLabel".to_owned(), json!(label));
        }
        if let Some(path) = &self.path {
            result.insert("path".to_owned(), json!(path));
        }
        if let Some(terminal) = &self.terminal {
            result.insert("terminal".to_owned(), terminal.document());
        }
        if let Some(catalog_revision) = self.catalog_revision {
            result.insert(
                "catalogRevision".to_owned(),
                json!(catalog_revision.to_string()),
            );
        }
        if let Some(name) = &self.name {
            result.insert("name".to_owned(), json!(name));
        }
        let mut document = json!({
            "schema": self.schema_id,
            "version": 1,
            "source": self.source(),
            "result": Value::Object(result),
        });
        if self.schema_id == super::schema::MUTATION_RESULT_ID {
            document["result"]["resolvedLaunch"] = Value::Null;
        }
        document
    }

    fn revision(mut self, revision: WorkbenchRevision) -> Self {
        self.revision = Some(revision);
        self
    }

    /// The dedicated machine document this receipt reports under — the shared
    /// mutation envelope by default; a command whose receipt was admitted as
    /// its own schema names that document instead.
    fn schema(mut self, schema_id: &'static str) -> Self {
        self.schema_id = schema_id;
        self
    }

    fn accepted(mut self, close_request_id: &str, revision: WorkbenchRevision) -> Self {
        self.accepted_revision = Some(revision);
        self.close_request_id = Some(close_request_id.to_owned());
        self
    }

    fn id(mut self, key: &'static str, id: &str) -> Self {
        self.ids.push((key, Some(id.to_owned())));
        self
    }

    fn nullable_id(mut self, key: &'static str, id: Option<&str>) -> Self {
        self.ids.push((key, id.map(str::to_owned)));
        self
    }

    fn direction(mut self, direction: &'static str) -> Self {
        self.direction = Some(direction);
        self
    }

    fn label(mut self, label: &str) -> Self {
        self.label = Some(label.to_owned());
        self
    }

    /// The literal path the request carried — echoed verbatim, never
    /// canonicalized, resolved, or probed by the CLI.
    fn path(mut self, path: &str) -> Self {
        self.path = Some(path.to_owned());
        self
    }

    fn terminal(mut self, terminal: TerminalFact) -> Self {
        self.terminal = Some(terminal);
        self
    }

    /// The catalog-private revision the launch-profile command committed.
    fn catalog_revision(mut self, catalog_revision: LaunchProfileCatalogRevision) -> Self {
        self.catalog_revision = Some(catalog_revision);
        self
    }

    /// The catalog name a `launch-profile create` stored — echoed verbatim.
    fn name(mut self, name: &str) -> Self {
        self.name = Some(name.to_owned());
        self
    }

    /// The text answer renders through the shared localized receipt: one
    /// sentence, then the affected resources; internal identities stay in JSON.
    fn render(
        &self,
        out: &mut super::output::Bounded,
        locale: Locale,
    ) -> Result<(), super::output::TooLarge> {
        out.push(
            &CliText::new(locale).cli_receipt_with(
                &self.document()["result"],
                self.closed_summary(locale)
                    .or_else(|| self.machine_summary(locale)),
            ),
        )?;
        if let Some(hint) = self.target_hint(locale) {
            out.push(hint)?;
        }
        Ok(())
    }

    /// The localized first line for a change of machine that changed it, if this is one.
    fn machine_summary(&self, locale: Locale) -> Option<String> {
        let resource = self.action.strip_suffix(".set-machine")?;
        let typed = self.machine_name.as_deref()?;
        let local = self.ids.iter().any(|(key, id)| {
            *key == "machine"
                && id.as_deref() == Some(orchbee_workbench_protocol::WorkbenchPlacement::LOCAL)
        });
        let to = if local {
            crate::cli_text::Place::Here
        } else {
            crate::cli_text::Place::Saved(typed)
        };
        (self.outcome == "committed")
            .then(|| CliText::new(locale).cli_set_machine_summary(resource, to))
    }

    /// The localized first line for a finished close, if this is one.
    fn closed_summary(&self, locale: Locale) -> Option<String> {
        let closing = self.closing.as_ref().filter(|closing| closing.finished)?;
        let resource = if self.action == "workspace.close" {
            "workspace"
        } else {
            "tab"
        };
        Some(CliText::new(locale).cli_close_finished(resource, &closing.label, closing.terminals))
    }

    fn target_hint(&self, locale: Locale) -> Option<&'static str> {
        if self.action.starts_with("project.")
            || self.action.starts_with("workspace.")
            || self.action.starts_with("tab.")
        {
            self.label
                .as_deref()
                .and_then(|label| CliText::new(locale).cli_label_target_hint(label))
        } else {
            None
        }
    }
}

/// The terminal half of a create/split answer: pending while the Server
/// still owes a spawn, or the typed spawn outcome it reported.
pub(super) struct TerminalFact {
    outcome: &'static str,
    reason: Option<&'static str>,
    geometry: Option<WorkbenchTerminalGeometry>,
}

impl TerminalFact {
    fn document(&self) -> Value {
        let mut object = Map::from_iter([("outcome".to_owned(), json!(self.outcome))]);
        if let Some(reason) = self.reason {
            object.insert("reason".to_owned(), json!(reason));
        }
        if let Some(geometry) = self.geometry {
            object.insert(
                "geometry".to_owned(),
                json!({
                    "columns": geometry.columns(),
                    "rows": geometry.rows(),
                    "cellPixelWidth": geometry.cell_pixel_width(),
                    "cellPixelHeight": geometry.cell_pixel_height(),
                }),
            );
        }
        Value::Object(object)
    }
}

fn command_source(session_id: &str, request_id: &str, base: WorkbenchRevision) -> Value {
    json!({
        "kind": "workbench-command",
        "sessionId": session_id,
        "requestId": request_id,
        "expectedRevision": base,
    })
}

pub(crate) fn run(command: &MutationCommand, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::WorkbenchMutation) {
        return failure_output(failure, Some(format), locale);
    }
    if matches!(command, MutationCommand::ProjectCreate { .. }) {
        return super::activating(format, locale, || workflow::run(command, format, locale));
    }
    workflow::run(command, format, locale)
}

pub(super) fn create_workspace(
    project: &crate::invocation::Target,
    label: &orchbee_workbench_protocol::WorkbenchLabel,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::WorkbenchMutation) {
        return failure_output(failure, Some(format), locale);
    }
    workflow::create_workspace(project, label, format, locale)
}

pub(super) use workflow::submit_action;
pub(super) use workflow::{
    submit_creation, submit_fresh_action, success_output, without_default_label,
};

mod workflow {
    use crate::cli_text::CliText;
    use std::time::Instant;

    use orchbee_workbench_protocol::{
        LaunchProfileId, PanelNode, Project, ProtocolVersion, SessionId, Snapshot, Tab,
        TerminalContext, TerminalPresentationId, WorkbenchAction, WorkbenchCommand,
        WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason, WorkbenchContentId,
        WorkbenchContentMoveDestination, WorkbenchLabel, WorkbenchPanelId,
        WorkbenchPanelRelocateDestination, WorkbenchPanelSplitDirection,
        WorkbenchPanelTerminalTarget, WorkbenchProjectId, WorkbenchRejectionReason,
        WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId, WorkbenchTabMoveDirection,
        WorkbenchTerminalContextId, WorkbenchTerminalFailureReason, WorkbenchTerminalOutcome,
        WorkbenchTerminalUnavailableReason, WorkbenchWireError, Workspace,
    };
    use serde_json::{Map, json};

    use super::super::console_interrupt::SignalWatch;
    use super::super::query::{
        refresh_snapshot, request_id, snapshot_session, snapshot_session_until,
    };
    use super::super::schema::{MUTATION_RESULT_ID, PROJECT_RENAME_RESULT_ID};
    use super::super::stale_retry::{Ended, StaleRetry};
    use super::super::{
        Failure, FailureKind, Output, failure_output, launch_profile_ambiguous,
        launch_profile_not_found, output, results, stage_details, stage_reason_details,
    };
    use super::{Closing, Receipt, TerminalFact, command_source};
    use crate::invocation::{
        CloseWait, ContentMoveDestination, ContentTabArea, MachineLevel, MutationCommand,
        OutputFormat, PanelMoveDestination, Resource, Target, TerminalListFilter,
    };
    use crate::local_client::LocalClient;
    use crate::local_client::{CreationRequest, CreationSubmission, MachineChangeRequest};
    use crate::local_client::{
        LaunchProfileMutationNotSubmitted, LaunchProfileOutcomeUnknownReason,
        WorkbenchLaunchProfileCreateRequest, WorkbenchLaunchProfileDeleteRequest,
        WorkbenchLaunchProfileMutationPrecommit, WorkbenchLaunchProfileMutationSubmission,
    };
    use crate::local_client::{
        WorkbenchAreaCommandCommit, WorkbenchAreaCommandNotSubmitted,
        WorkbenchAreaCommandOutcomeUnknownReason, WorkbenchAreaCommandPrecommit,
        WorkbenchAreaCommandRequest, WorkbenchAreaCommandSubmission,
    };
    use crate::local_client::{
        WorkbenchLabelRenameNotSubmitted, WorkbenchLabelRenameOutcomeUnknownReason,
        WorkbenchLabelRenamePrecommit, WorkbenchLabelRenameRequest, WorkbenchLabelRenameSubmission,
    };
    use crate::local_client::{
        WorkbenchPanelCloseAccepted, WorkbenchPanelCloseFailure, WorkbenchPanelCloseNotSubmitted,
        WorkbenchPanelClosePrecommit, WorkbenchPanelCloseRequest, WorkbenchPanelCloseSubmission,
    };
    use crate::local_client::{
        WorkbenchPanelPlacementCommit, WorkbenchPanelPlacementNotSubmitted,
        WorkbenchPanelPlacementOutcomeUnknownReason, WorkbenchPanelPlacementPrecommit,
        WorkbenchPanelPlacementRequest, WorkbenchPanelPlacementSubmission,
    };
    use crate::local_client::{
        WorkbenchPanelRelocateCommit, WorkbenchPanelRelocateNotSubmitted,
        WorkbenchPanelRelocateOutcomeUnknownReason, WorkbenchPanelRelocatePrecommit,
        WorkbenchPanelRelocateRequest, WorkbenchPanelRelocateSubmission,
    };
    use crate::local_client::{
        WorkbenchPanelSplitCommit, WorkbenchPanelSplitNotSubmitted,
        WorkbenchPanelSplitOutcomeUnknownReason, WorkbenchPanelSplitPrecommit,
        WorkbenchPanelSplitRequest, WorkbenchPanelSplitSubmission,
    };
    use crate::local_client::{
        WorkbenchSetupCommit, WorkbenchSetupNotSubmitted, WorkbenchSetupOutcomeUnknownReason,
        WorkbenchSetupPrecommit, WorkbenchSetupRequest, WorkbenchSetupSubmission,
    };
    use crate::local_client::{
        WorkbenchTabCloseAccepted, WorkbenchTabCloseFailure, WorkbenchTabCloseNotSubmitted,
        WorkbenchTabClosePrecommit, WorkbenchTabCloseRequest, WorkbenchTabCloseSubmission,
        WorkbenchTabCreateCommit, WorkbenchTabCreateNotSubmitted,
        WorkbenchTabCreateOutcomeUnknownReason, WorkbenchTabCreatePrecommit,
        WorkbenchTabCreateRequest, WorkbenchTabCreateSubmission, WorkbenchTabMoveCommit,
        WorkbenchTabMoveNotSubmitted, WorkbenchTabMoveOutcomeUnknownReason,
        WorkbenchTabMovePrecommit, WorkbenchTabMoveRequest, WorkbenchTabMoveSubmission,
        WorkbenchWorkspaceCloseAccepted, WorkbenchWorkspaceCloseFailure,
        WorkbenchWorkspaceCloseNotSubmitted, WorkbenchWorkspaceClosePrecommit,
        WorkbenchWorkspaceCloseRequest, WorkbenchWorkspaceCloseSubmission,
    };
    use crate::local_client::{
        WorkbenchWebCommandCommit, WorkbenchWebCommandNotSubmitted,
        WorkbenchWebCommandOutcomeUnknownReason, WorkbenchWebCommandPrecommit,
        WorkbenchWebCommandRequest, WorkbenchWebCommandSubmission,
    };
    use crate::localization::Locale;

    mod busy_close;

    /// The resolved command base: session and expected revision come from the
    /// just-read snapshot, the action carries every resolved identity, and the
    /// request identity is fresh.
    #[derive(Clone)]
    struct Resolved {
        session_id: SessionId,
        expected_revision: WorkbenchRevision,
        request_id: WorkbenchRequestId,
        action: WorkbenchAction,
    }

    /// Every family's "definitely not submitted" reason collapses into the
    /// same three-way shape before it becomes a CLI failure.
    enum NotSubmitted {
        ConnectionUnavailable,
        RequestEncoding,
        Request,
    }

    /// Every family's definite pre-commit outcome collapses the same way;
    /// `tab create`/`panel split` additionally settle on the typed
    /// launch-profile resolution outcomes when `--profile` was selected.
    enum Precommit {
        Rejected {
            revision: WorkbenchRevision,
            reason: WorkbenchRejectionReason,
        },
        Denied,
        Unavailable {
            reason: WorkbenchCommandUnavailableReason,
        },
        ProfileUnavailable,
        ProfileAmbiguous {
            candidate_ids: Vec<LaunchProfileId>,
        },
    }

    /// Every family's outcome-unknown reason classifies into the same reason
    /// token set: what broke decides the token, never which action ran.
    trait UnknownReason {
        fn reason(&self) -> &'static str;
    }

    /// The nine command families share one structural submission contract, so
    /// the per-family reason enums collapse into the shared shapes once.
    macro_rules! submissions {
        ($(($not_submitted:ident, $precommit:ident, $unknown:ident);)+) => {$(
            impl From<$not_submitted> for NotSubmitted {
                fn from(reason: $not_submitted) -> Self {
                    match reason {
                        $not_submitted::ConnectionUnavailable => Self::ConnectionUnavailable,
                        $not_submitted::RequestEncoding(_) => Self::RequestEncoding,
                        $not_submitted::RequestNotSubmitted(_) => Self::Request,
                    }
                }
            }
            impl From<$precommit> for Precommit {
                fn from(precommit: $precommit) -> Self {
                    match precommit {
                        $precommit::Rejected { revision, reason } => {
                            Self::Rejected { revision, reason }
                        }
                        $precommit::Denied => Self::Denied,
                        $precommit::Unavailable { reason } => Self::Unavailable { reason },
                    }
                }
            }
            impl UnknownReason for $unknown {
                /// Transport ambiguity and peer-side validation failures both
                /// leave the effect undetermined; the token only says why the
                /// definite answer never arrived.
                fn reason(&self) -> &'static str {
                    match self {
                        Self::Write(_) => "write-failure",
                        Self::Response(WorkbenchWireError::Io(_))
                        | Self::ResponseDeadline(_) => "response-loss",
                        Self::Response(_) | Self::UnexpectedResponse => "response-invalid",
                        Self::CorrelationMismatch { .. } => "correlation-mismatch",
                        Self::ActionIncompatible => "action-incompatible",
                        // Only the explicitly recognized protocol failures have a more specific transport classification here.
                        _ => "validation-failed",
                    }
                }
            }
        )+};
    }

    /// The two profile-selecting families collapse identically plus the two
    /// typed profile-resolution settlements only their precommit enums carry.
    macro_rules! submissions_with_profile {
        ($(($not_submitted:ident, $precommit:ident, $unknown:ident);)+) => {$(
            impl From<$not_submitted> for NotSubmitted {
                fn from(reason: $not_submitted) -> Self {
                    match reason {
                        $not_submitted::ConnectionUnavailable => Self::ConnectionUnavailable,
                        $not_submitted::RequestEncoding(_) => Self::RequestEncoding,
                        $not_submitted::RequestNotSubmitted(_) => Self::Request,
                    }
                }
            }
            impl From<$precommit> for Precommit {
                fn from(precommit: $precommit) -> Self {
                    match precommit {
                        $precommit::Rejected { revision, reason } => {
                            Self::Rejected { revision, reason }
                        }
                        $precommit::Denied => Self::Denied,
                        $precommit::Unavailable { reason } => Self::Unavailable { reason },
                        $precommit::ProfileUnavailable => Self::ProfileUnavailable,
                        $precommit::ProfileAmbiguous { candidate_ids } => {
                            Self::ProfileAmbiguous { candidate_ids }
                        }
                    }
                }
            }
            impl UnknownReason for $unknown {
                fn reason(&self) -> &'static str {
                    match self {
                        Self::Write(_) => "write-failure",
                        Self::Response(WorkbenchWireError::Io(_))
                        | Self::ResponseDeadline(_) => "response-loss",
                        Self::Response(_) | Self::UnexpectedResponse => "response-invalid",
                        Self::CorrelationMismatch { .. } => "correlation-mismatch",
                        Self::ActionIncompatible => "action-incompatible",
                        // Only the explicitly recognized protocol failures have a more specific transport classification here.
                        _ => "validation-failed",
                    }
                }
            }
        )+};
    }

    submissions! {
        (LaunchProfileMutationNotSubmitted, WorkbenchLaunchProfileMutationPrecommit, LaunchProfileOutcomeUnknownReason);
        (WorkbenchLabelRenameNotSubmitted, WorkbenchLabelRenamePrecommit, WorkbenchLabelRenameOutcomeUnknownReason);
        (WorkbenchTabMoveNotSubmitted, WorkbenchTabMovePrecommit, WorkbenchTabMoveOutcomeUnknownReason);
        (WorkbenchTabCloseNotSubmitted, WorkbenchTabClosePrecommit, WorkbenchTabCloseFailure);
        (WorkbenchPanelCloseNotSubmitted, WorkbenchPanelClosePrecommit, WorkbenchPanelCloseFailure);
        (WorkbenchPanelPlacementNotSubmitted, WorkbenchPanelPlacementPrecommit, WorkbenchPanelPlacementOutcomeUnknownReason);
        (WorkbenchPanelRelocateNotSubmitted, WorkbenchPanelRelocatePrecommit, WorkbenchPanelRelocateOutcomeUnknownReason);
        (WorkbenchWorkspaceCloseNotSubmitted, WorkbenchWorkspaceClosePrecommit, WorkbenchWorkspaceCloseFailure);
    }

    submissions_with_profile! {
        (WorkbenchSetupNotSubmitted, WorkbenchSetupPrecommit, WorkbenchSetupOutcomeUnknownReason);
        (WorkbenchTabCreateNotSubmitted, WorkbenchTabCreatePrecommit, WorkbenchTabCreateOutcomeUnknownReason);
        (WorkbenchPanelSplitNotSubmitted, WorkbenchPanelSplitPrecommit, WorkbenchPanelSplitOutcomeUnknownReason);
    }

    // The Area family's reasons are exactly the recognized ones, so its outcome-unknown reason
    // needs no `validation-failed` fallback.
    impl From<WorkbenchAreaCommandNotSubmitted> for NotSubmitted {
        fn from(reason: WorkbenchAreaCommandNotSubmitted) -> Self {
            match reason {
                WorkbenchAreaCommandNotSubmitted::ConnectionUnavailable => {
                    Self::ConnectionUnavailable
                }
                WorkbenchAreaCommandNotSubmitted::RequestEncoding(_) => Self::RequestEncoding,
                WorkbenchAreaCommandNotSubmitted::RequestNotSubmitted(_) => Self::Request,
            }
        }
    }

    impl From<WorkbenchAreaCommandPrecommit> for Precommit {
        fn from(precommit: WorkbenchAreaCommandPrecommit) -> Self {
            match precommit {
                WorkbenchAreaCommandPrecommit::Rejected { revision, reason } => {
                    Self::Rejected { revision, reason }
                }
                WorkbenchAreaCommandPrecommit::Denied => Self::Denied,
                WorkbenchAreaCommandPrecommit::Unavailable { reason } => {
                    Self::Unavailable { reason }
                }
            }
        }
    }

    impl From<WorkbenchWebCommandNotSubmitted> for NotSubmitted {
        fn from(reason: WorkbenchWebCommandNotSubmitted) -> Self {
            match reason {
                WorkbenchWebCommandNotSubmitted::ConnectionUnavailable => {
                    Self::ConnectionUnavailable
                }
                WorkbenchWebCommandNotSubmitted::RequestEncoding(_) => Self::RequestEncoding,
                WorkbenchWebCommandNotSubmitted::RequestNotSubmitted(_) => Self::Request,
            }
        }
    }

    impl From<WorkbenchWebCommandPrecommit> for Precommit {
        fn from(precommit: WorkbenchWebCommandPrecommit) -> Self {
            match precommit {
                WorkbenchWebCommandPrecommit::Rejected { revision, reason } => {
                    Self::Rejected { revision, reason }
                }
                WorkbenchWebCommandPrecommit::Denied => Self::Denied,
                WorkbenchWebCommandPrecommit::Unavailable { reason } => {
                    Self::Unavailable { reason }
                }
            }
        }
    }

    impl UnknownReason for WorkbenchWebCommandOutcomeUnknownReason {
        fn reason(&self) -> &'static str {
            match self {
                Self::Write(_) => "write-failure",
                Self::Response(WorkbenchWireError::Io(_)) | Self::ResponseDeadline(_) => {
                    "response-loss"
                }
                Self::Response(_) | Self::UnexpectedResponse => "response-invalid",
                Self::CorrelationMismatch { .. } => "correlation-mismatch",
                Self::ActionIncompatible => "action-incompatible",
            }
        }
    }

    impl UnknownReason for WorkbenchAreaCommandOutcomeUnknownReason {
        fn reason(&self) -> &'static str {
            match self {
                Self::Write(_) => "write-failure",
                Self::Response(WorkbenchWireError::Io(_)) | Self::ResponseDeadline(_) => {
                    "response-loss"
                }
                Self::Response(_) | Self::UnexpectedResponse => "response-invalid",
                Self::CorrelationMismatch { .. } => "correlation-mismatch",
                Self::ActionIncompatible => "action-incompatible",
            }
        }
    }

    pub(super) fn run(command: &MutationCommand, format: OutputFormat, locale: Locale) -> Output {
        let started = Instant::now();
        let wait = match command {
            MutationCommand::TabClose { wait, .. }
            | MutationCommand::WorkspaceClose { wait, .. } => Some(*wait),
            _ => None,
        };
        if wait == Some(CloseWait::DryRun) {
            return close_preview(command, format, locale);
        }
        let mut hint = None;
        // A close held by another waits as long as it would for its own end.
        let busy_until = started
            + match wait {
                Some(CloseWait::Wait { timeout_ms }) => {
                    std::time::Duration::from_millis(u64::from(timeout_ms))
                }
                _ => busy_close::WAIT,
            };
        // A change of machine names the machine as the person typed it in its text answer.
        let result = match command {
            MutationCommand::SetMachine { level, to, .. } => execute(command, busy_until)
                .map(|receipt| Receipt {
                    machine_name: Some(to.clone()),
                    ..receipt
                })
                .map_err(|failure| match level {
                    crate::invocation::MachineLevel::Workspace => {
                        failure.workspace_machine_named(to)
                    }
                    _ => failure.machine_named(to),
                }),
            _ => execute(command, busy_until),
        }
        .and_then(|receipt| match wait {
            // Nothing is left to wait for once another close removed the target.
            Some(CloseWait::Wait { timeout_ms }) if receipt.outcome != "unchanged" => {
                settle_close(receipt, started, timeout_ms, locale).map_err(|boxed| {
                    let (failure, text) = *boxed;
                    hint = Some(text);
                    failure
                })
            }
            _ => Ok(receipt),
        });
        match result {
            Err(failure) => {
                let failure = if matches!(command, MutationCommand::WorkspaceMove { .. }) {
                    failure.failure_schema(super::super::schema::WORKSPACE_MOVE_FAILURE_ID)
                } else if matches!(command, MutationCommand::TabMoveIndex { .. })
                    || (matches!(command, MutationCommand::TabMove { .. })
                        && failure
                            .details
                            .as_ref()
                            .and_then(|details| details.get("reason"))
                            .and_then(serde_json::Value::as_str)
                            == Some("tab-move-order-conflict"))
                {
                    failure.failure_schema(super::super::schema::TAB_MOVE_FAILURE_ID)
                } else {
                    failure
                };
                let mut output = failure_output(failure, Some(format), locale);
                if let Some(hint) = hint {
                    output.stderr.push_str(&hint);
                }
                output
            }
            Ok(receipt) => success_output(&receipt, format, locale),
        }
    }

    /// Unix's existing empty-Workspace effect is selected only by its creation adapter.
    pub(in crate::cli) fn create_workspace(
        project: &Target,
        label: &orchbee_workbench_protocol::WorkbenchLabel,
        format: OutputFormat,
        locale: Locale,
    ) -> Output {
        let result = (|| {
            let (mut client, deadline, mut snapshot) = snapshot_session()?;
            let submission = submit_fresh(
                &mut client,
                &mut snapshot,
                deadline,
                deadline,
                &mut Unarmed,
                |_, snapshot, _| {
                    (|| {
                        let project_id = resolve_project(snapshot, project)?.project_id.clone();
                        Ok((
                            (),
                            Resolved {
                                session_id: snapshot.session_id.clone(),
                                expected_revision: snapshot.revision,
                                request_id: request_id()?,
                                action: WorkbenchAction::WorkspaceCreate {
                                    project_id: Some(project_id),
                                    label: label.clone(),
                                },
                            },
                            (),
                        ))
                    })()
                    .map_err(|failure: Failure| failure.source(results::snapshot_source(snapshot)))
                },
            );
            drop(client);
            submission.map(|((), receipt, _)| receipt)
        })();
        match result {
            Ok(receipt) => success_output(&receipt, format, locale),
            Err(failure) => failure_output(failure, Some(format), locale),
        }
    }

    /// `busy_until` is how long a close another operation holds is submitted again.
    fn execute(command: &MutationCommand, busy_until: Instant) -> Result<Receipt, Failure> {
        if matches!(
            command,
            MutationCommand::TabMoveIndex { .. } | MutationCommand::WorkspaceMove { .. }
        ) {
            crate::cli::execution::admit(
                crate::cli::execution::Capability::ExtendedWorkbenchMutation,
            )?;
        }
        // One admitted session plus one bounded snapshot read; a read failure
        // already dropped the session inside `snapshot_session`.
        let (mut client, deadline, mut snapshot) = snapshot_session()?;
        let submission = submit_fresh(
            &mut client,
            &mut snapshot,
            deadline,
            busy_until,
            &mut Unarmed,
            |client, snapshot, _| {
                let resolved = resolve(command, snapshot)
                    .map_err(|failure| failure.source(results::snapshot_source(snapshot)))?;
                if let WorkbenchAction::WorkspaceSetMachine { workspace_id, .. } = &resolved.action
                {
                    refuse_worktree(client, snapshot, workspace_id, deadline)?;
                }
                Ok(((), resolved, ()))
            },
        );
        // The Client Connection is fully dropped before the outcome is mapped or
        // any output is prepared; an ambiguous submission already retired the
        // connection inside the transport, and nothing is replayed.
        drop(client);
        submission.map(|((), receipt, action)| Receipt {
            closing: closing(&action, &snapshot),
            ..receipt
        })
    }

    /// A mutation that arms no console interrupt: only its deadline bounds a fresh read.
    struct Unarmed;
    impl SignalWatch for Unarmed {
        fn poll_fd(&self) -> Option<orchbee_local_ipc::LocalIo<'_>> {
            None
        }
        fn take(&mut self) -> std::io::Result<Option<i32>> {
            Ok(None)
        }
    }

    /// Prepare one command from `snapshot` and submit it. After a definite `revision-mismatch`,
    /// read a fresh snapshot on the same session and prepare again under the original deadline;
    /// submit again, under a fresh request identity, until that deadline, and only when the resolved
    /// action, [its default label aside](without_default_label), and every further value `prepare`
    /// derived from the snapshot are unchanged. A close [another operation holds](busy_close) is
    /// submitted again the same way after a short pause until `busy_until`, and ends unchanged once
    /// its target is gone. Any other end, including a preparation that now fails or differs or a
    /// fresh read that fails, reports the last refusal. On success `snapshot` is the one the
    /// committed command was prepared from, or the one that no longer shows the target.
    fn submit_fresh<P, I: PartialEq, S: SignalWatch>(
        client: &mut LocalClient,
        snapshot: &mut Snapshot,
        mut deadline: Instant,
        busy_until: Instant,
        signals: &mut S,
        mut prepare: impl FnMut(
            &mut LocalClient,
            &Snapshot,
            &mut S,
        ) -> Result<(P, Resolved, I), Failure>,
    ) -> Result<(P, Receipt, WorkbenchAction), Failure> {
        let mut retry = StaleRetry::until_deadline();
        let mut refused = None;
        let mut pause = BUSY_PAUSE;
        loop {
            let (prepared, resolved, derived) = match prepare(client, snapshot, signals) {
                Ok(attempt) => attempt,
                Err(failure) => return Err(refused.unwrap_or(failure)),
            };
            let action = resolved.action.clone();
            if !retry.submit((without_default_label(&action), derived)) {
                return Err(refused.unwrap_or_else(|| Failure::new(FailureKind::InternalFailure)));
            }
            let source = command_source(
                resolved.session_id.as_str(),
                resolved.request_id.as_str(),
                resolved.expected_revision,
            );
            let submitted = submit_with_wake(client, deadline, resolved.clone(), signals.poll_fd());
            let failure = match submitted {
                Ok(receipt) => return Ok((prepared, receipt, action)),
                Err(failure) => failure.source(source),
            };
            let held = busy_close::held(&action, &failure);
            if held {
                if Instant::now() + pause >= busy_until
                    || crate::agent_runtime::wait_backoff(signals.poll_fd(), pause)
                {
                    return Err(failure);
                }
                pause = (pause * 2).min(BUSY_PAUSE_MAXIMUM);
                deadline = deadline.max(busy_until);
            } else if !retry.reread(Ended::submission(&failure)) {
                return Err(failure);
            }
            let Ok(fresh) = refresh_snapshot(
                client,
                &snapshot.session_id,
                snapshot.revision,
                deadline,
                signals,
            ) else {
                return Err(failure);
            };
            let gone = held
                .then(|| busy_close::gone(&resolved, snapshot, &fresh))
                .flatten();
            *snapshot = fresh;
            if let Some(receipt) = gone {
                return Ok((prepared, receipt, action));
            }
            refused = Some(failure);
        }
    }

    /// `action` with one same label where nobody chose its own. A default label only numbers a
    /// creation among those beside it, so a creation that another one outran takes the next number
    /// and stays the same creation.
    pub(in crate::cli) fn without_default_label(action: &WorkbenchAction) -> WorkbenchAction {
        let mut action = action.clone();
        match &mut action {
            WorkbenchAction::WorkspaceLaunch {
                automatic_label: true,
                label,
                ..
            }
            | WorkbenchAction::TabCreate {
                automatic_label: true,
                label,
                ..
            }
            | WorkbenchAction::PanelSplit {
                custom_label: None,
                label,
                ..
            }
            | WorkbenchAction::PanelCreateTerminal {
                target:
                    WorkbenchPanelTerminalTarget::Child {
                        custom_label: None,
                        label,
                        ..
                    },
                ..
            } => *label = WorkbenchLabel::next_child([]),
            // Every other action names its label, or has none.
            _ => {}
        }
        action
    }

    /// The first pause before a close refused `terminal-busy` is submitted again; each later pause
    /// doubles up to `BUSY_PAUSE_MAXIMUM`.
    const BUSY_PAUSE: std::time::Duration = std::time::Duration::from_millis(50);
    const BUSY_PAUSE_MAXIMUM: std::time::Duration = std::time::Duration::from_millis(400);

    /// The label and bound-terminal count a Tab or Workspace close ends.
    fn closing(action: &WorkbenchAction, snapshot: &Snapshot) -> Option<Closing> {
        let rows = results::terminal_rows(snapshot);
        match action {
            WorkbenchAction::TabClose { tab_id, .. } => {
                let label = snapshot.terminal_contexts.iter().find_map(|context| {
                    context
                        .tabs
                        .iter()
                        .enumerate()
                        .find(|(_, tab)| &tab.tab_id == tab_id)
                        .map(|(position, tab)| tab.display_label(position).into_owned())
                })?;
                Some(Closing {
                    label,
                    terminals: rows
                        .iter()
                        .filter(|row| row.tab_id == tab_id.as_str())
                        .count(),
                    finished: false,
                })
            }
            WorkbenchAction::WorkspaceClose { workspace_id, .. } => {
                let workspace = snapshot
                    .navigation
                    .workspaces
                    .iter()
                    .find(|workspace| &workspace.workspace_id == workspace_id)?;
                Some(Closing {
                    label: workspace.label.clone(),
                    terminals: rows
                        .iter()
                        .filter(|row| {
                            workspace
                                .terminal_contexts()
                                .into_iter()
                                .any(|area| area.as_str() == row.terminal_context_id)
                        })
                        .count(),
                    finished: false,
                })
            }
            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
            _ => None,
        }
    }

    /// Observe fresh snapshots until the accepted close removed its Tab or
    /// Workspace, within the command's total budget. Expiry is a typed
    /// timeout; the close itself continues in the session.
    fn settle_close(
        receipt: Receipt,
        started: Instant,
        timeout_ms: u32,
        locale: Locale,
    ) -> Result<Receipt, Box<(Failure, String)>> {
        let deadline = started + std::time::Duration::from_millis(u64::from(timeout_ms));
        let (key, workspace) = if receipt.action == "workspace.close" {
            ("workspaceId", true)
        } else {
            ("tabId", false)
        };
        let id = receipt
            .ids
            .iter()
            .find(|(name, _)| *name == key)
            .and_then(|(_, id)| id.clone())
            .unwrap_or_default();
        let hint = CliText::new(locale).cli_close_wait_hint(
            workspace,
            receipt.close_request_id().unwrap_or_default(),
            timeout_ms,
        );
        let present = || {
            let (client, _, snapshot) = snapshot_session_until(deadline)?;
            drop(client);
            Ok(if workspace {
                snapshot
                    .navigation
                    .workspaces
                    .iter()
                    .any(|candidate| candidate.workspace_id.as_str() == id)
            } else {
                snapshot
                    .terminal_contexts
                    .iter()
                    .any(|context| context.tabs.iter().any(|tab| tab.tab_id.as_str() == id))
            })
        };
        match await_close(deadline, Instant::now, present, std::thread::sleep) {
            CloseWaitEnd::Closed => {
                let closing = receipt.closing.clone().map(|closing| Closing {
                    finished: true,
                    ..closing
                });
                Ok(Receipt { closing, ..receipt })
            }
            CloseWaitEnd::Expired { observations } => {
                let failure = close_wait_timeout(timeout_ms, observations).source(receipt.source());
                Err(Box::new((failure, hint)))
            }
            CloseWaitEnd::Failed(failure) => {
                Err(Box::new((failure.source(receipt.source()), hint)))
            }
        }
    }

    /// The close-wait timeout report: the close was accepted and the local
    /// session kept answering, so its diagnostic names the unfinished close.
    fn close_wait_timeout(timeout_ms: u32, observations: u64) -> Failure {
        Failure::new(FailureKind::Timeout)
            .details(Map::from_iter([
                ("stage".to_owned(), json!("wait")),
                ("timeoutMs".to_owned(), json!(timeout_ms)),
                (
                    "observed".to_owned(),
                    json!({"completedObservations": observations}),
                ),
            ]))
            .awaiting(crate::cli_outcome::Awaited::CloseFinished)
    }

    #[derive(Debug)]
    enum CloseWaitEnd {
        Closed,
        Expired { observations: u64 },
        Failed(Failure),
    }

    /// Repeat `present` until it reports the closed target gone or the total
    /// deadline passes. An observation that returns at or after the deadline
    /// outlasted the wait, so it settles as the wait's own expiry rather than
    /// as that late step's classification.
    fn await_close(
        deadline: Instant,
        now: impl Fn() -> Instant,
        mut present: impl FnMut() -> Result<bool, Failure>,
        mut pause: impl FnMut(std::time::Duration),
    ) -> CloseWaitEnd {
        const INTERVAL: std::time::Duration = std::time::Duration::from_millis(200);
        let mut observations = 0_u64;
        loop {
            match present() {
                Ok(false) => return CloseWaitEnd::Closed,
                Ok(true) => observations += 1,
                Err(failure) if failure.kind != FailureKind::Timeout && now() < deadline => {
                    return CloseWaitEnd::Failed(failure);
                }
                Err(_) => {}
            }
            let observed_at = now();
            if observed_at >= deadline {
                return CloseWaitEnd::Expired { observations };
            }
            pause((deadline - observed_at).min(INTERVAL));
        }
    }

    /// `--dry-run`: the terminal list of the member a close would end,
    /// opened in text with what confirming would do. A Workspace's also says
    /// which of its terminals run a program. Nothing is submitted.
    fn close_preview(command: &MutationCommand, format: OutputFormat, locale: Locale) -> Output {
        let (filter, resource) = match command {
            MutationCommand::TabClose { target, .. } => {
                (TerminalListFilter::Tab(target.clone()), "tab")
            }
            MutationCommand::WorkspaceClose { target, .. } => {
                return super::super::workspace_close_preview::run(target, format, locale);
            }
            _ => unreachable!("only closes preview"),
        };
        let mut output = super::super::query(
            crate::invocation::QueryCommand::TerminalList {
                filter: Some(filter),
            },
            format,
            locale,
        );
        if output.status == 0 && format == OutputFormat::Text {
            let mut text = CliText::new(locale)
                .cli_close_preview(resource)
                .into_bytes();
            text.append(&mut output.stdout);
            output.stdout = text;
        }
        output
    }

    fn resolve(command: &MutationCommand, snapshot: &Snapshot) -> Result<Resolved, Failure> {
        let action = action(command, snapshot)?;
        Ok(Resolved {
            session_id: snapshot.session_id.clone(),
            expected_revision: snapshot.revision,
            request_id: request_id()?,
            action,
        })
    }

    /// Translate one parsed command into its wire action, resolving every
    /// target against the validated snapshot with the query resolver's exact
    /// semantics.
    fn action(command: &MutationCommand, snapshot: &Snapshot) -> Result<WorkbenchAction, Failure> {
        match command {
            MutationCommand::ProjectCreate { label, project_id } => {
                Ok(WorkbenchAction::ProjectCreate {
                    label: label.clone(),
                    project_id: project_id.clone(),
                })
            }
            MutationCommand::ProjectDissolve { target } => Ok(WorkbenchAction::ProjectDissolve {
                project_id: resolve_project(snapshot, target)?.project_id.clone(),
            }),
            MutationCommand::WorkspaceSetProject { target, project } => {
                Ok(WorkbenchAction::WorkspaceSetProject {
                    workspace_id: results::resolve_workspace(snapshot, target)?
                        .workspace_id
                        .clone(),
                    project_id: project
                        .as_ref()
                        .map(|target| {
                            resolve_project(snapshot, target)
                                .map(|project| project.project_id.clone())
                        })
                        .transpose()?,
                })
            }
            MutationCommand::ProjectRename { target, label } => {
                let project = resolve_project(snapshot, target)?;
                Ok(WorkbenchAction::ProjectRename {
                    project_id: project.project_id.clone(),
                    label: label.clone(),
                })
            }
            MutationCommand::WorkspaceLaunch {
                project,
                label,
                automatic_label,
                geometry,
                launch,
                profile,
                options,
            } => {
                let placement = match project {
                    Some(target) => orchbee_workbench_protocol::WorkspacePlacement::Project {
                        project_id: resolve_project(snapshot, target)?.project_id.clone(),
                    },
                    None => orchbee_workbench_protocol::WorkspacePlacement::Ungrouped {},
                };
                Ok(WorkbenchAction::WorkspaceLaunch {
                    automatic_label: *automatic_label,
                    placement,
                    label: label.clone(),
                    geometry: *geometry,
                    launch: launch.clone(),
                    profile: profile.clone(),
                    options: Box::new(options.clone()),
                })
            }
            MutationCommand::WorkspaceMove {
                target,
                insert_index,
            } => {
                let (_, workspace) = resolve_workspace(snapshot, target)?;
                Ok(WorkbenchAction::WorkspaceMove {
                    workspace_id: workspace.workspace_id.clone(),
                    insert_index: *insert_index,
                })
            }
            MutationCommand::WorkspaceRename { target, label } => {
                let (_, workspace) = resolve_workspace(snapshot, target)?;
                Ok(WorkbenchAction::WorkspaceRename {
                    workspace_id: workspace.workspace_id.clone(),
                    label: label.clone(),
                })
            }
            MutationCommand::WorkspaceSetDirectory { target, path } => {
                let (_, workspace) = resolve_workspace(snapshot, target)?;
                Ok(WorkbenchAction::WorkspacePrimaryDirectoryAccept {
                    workspace_id: workspace.workspace_id.clone(),
                    path: path.clone(),
                })
            }
            MutationCommand::WorkspaceClose { target, .. } => {
                let (_, workspace) = resolve_workspace(snapshot, target)?;
                Ok(WorkbenchAction::WorkspaceClose {
                    workspace_id: workspace.workspace_id.clone(),
                    leave_confirmed: false,
                })
            }
            MutationCommand::SetMachine {
                level,
                target,
                machine,
                ..
            } => {
                let machine = machine
                    .clone()
                    .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
                set_machine_action(*level, target, machine, snapshot)
            }
            MutationCommand::TabCreate {
                automatic_label,
                context,
                label,
                geometry,
                launch,
                profile,
                options,
            } => {
                let terminal_context_id = results::tab_area(snapshot, context)?
                    .terminal_context_id
                    .clone();
                Ok(WorkbenchAction::TabCreate {
                    placement: None,
                    automatic_label: *automatic_label,
                    terminal_context_id,
                    label: label.clone(),
                    geometry: *geometry,
                    launch: launch.clone(),
                    profile: profile.clone(),
                    options: Box::new(options.clone()),
                })
            }
            MutationCommand::PanelRename { target, label } => {
                // A Panel's name is the name of the one terminal it stands for.
                let found = results::panel_terminal(snapshot, target)?;
                Ok(WorkbenchAction::PanelRename {
                    terminal_context_id: found.located.context.terminal_context_id.clone(),
                    tab_id: found.located.tab.tab_id.clone(),
                    panel_id: found.located.panel.panel_id.clone(),
                    label: label.clone(),
                })
            }
            MutationCommand::TabRename { target, label } => {
                let (context, tab) = resolve_tab(snapshot, target)?;
                Ok(WorkbenchAction::TabRename {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    label: label.clone(),
                })
            }
            MutationCommand::TabMoveIndex {
                target,
                insert_index,
            } => {
                let (context, tab) = resolve_tab(snapshot, target)?;
                Ok(WorkbenchAction::TabMoveIndex {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    insert_index: *insert_index,
                })
            }
            MutationCommand::TabMove { target, direction } => {
                let (context, tab) = resolve_tab(snapshot, target)?;
                Ok(WorkbenchAction::TabMove {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    direction: *direction,
                })
            }
            MutationCommand::TabClose { target, .. } => {
                let (context, tab) = resolve_tab(snapshot, target)?;
                Ok(WorkbenchAction::TabClose {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    leave_confirmed: false,
                })
            }
            MutationCommand::PanelSplit {
                target,
                direction,
                label,
                custom_label,
                geometry,
                launch,
                profile,
                options,
            } => {
                let (context, tab, panel_id) = resolve_panel(snapshot, target)?;
                Ok(WorkbenchAction::PanelSplit {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    panel_id,
                    direction: *direction,
                    label: label.clone(),
                    custom_label: custom_label.clone(),
                    geometry: *geometry,
                    launch: launch.clone(),
                    profile: profile.clone(),
                    options: Box::new(options.clone()),
                })
            }
            MutationCommand::PanelClose { target } => {
                let (context, tab, panel_id) = resolve_panel(snapshot, target)?;
                Ok(WorkbenchAction::PanelClose {
                    terminal_context_id: context.terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    panel_id,
                    presentation_id: None,
                    leave_confirmed: false,
                })
            }
            MutationCommand::TerminalClose { target } => child_close(snapshot, target),
            MutationCommand::PanelMove {
                target,
                destination,
            } => {
                let (context, tab, panel_id) = resolve_panel(snapshot, target)?;
                match destination {
                    PanelMoveDestination::Tab {
                        tab: into_tab,
                        panel: into_panel,
                        direction,
                    } => {
                        // Relocation is bounded to the source TerminalContext:
                        // the destination Tab resolves inside it alone, so a
                        // same-labelled Tab elsewhere is never a candidate and
                        // ambiguity is decided within the context.
                        let destination_tab = resolve_tab_in(context, into_tab)?;
                        let target_panel_id = into_panel
                            .as_ref()
                            .map(|target| resolve_panel_in(destination_tab, target))
                            .transpose()?;
                        if destination_tab.tab_id == tab.tab_id {
                            let target_panel_id = target_panel_id
                                .or_else(|| {
                                    results::panel_ids_in(&tab.root)
                                        .first()
                                        .map(|id| (*id).clone())
                                })
                                .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
                            return Ok(WorkbenchAction::PanelMove {
                                terminal_context_id: context.terminal_context_id.clone(),
                                tab_id: tab.tab_id.clone(),
                                panel_id,
                                target_panel_id,
                                direction: *direction,
                            });
                        }
                        Ok(WorkbenchAction::PanelRelocate {
                            terminal_context_id: context.terminal_context_id.clone(),
                            tab_id: tab.tab_id.clone(),
                            panel_id,
                            destination: WorkbenchPanelRelocateDestination::Tab {
                                terminal_context_id: None,
                                target_panel_id,
                                tab_id: destination_tab.tab_id.clone(),
                                direction: *direction,
                            },
                        })
                    }
                    PanelMoveDestination::NewTab { label } => Ok(WorkbenchAction::PanelRelocate {
                        terminal_context_id: context.terminal_context_id.clone(),
                        tab_id: tab.tab_id.clone(),
                        panel_id,
                        destination: WorkbenchPanelRelocateDestination::NewTab {
                            terminal_context_id: None,
                            label: Some(label.clone()),
                            index: None,
                        },
                    }),
                }
            }
            MutationCommand::ContentMove {
                target,
                destination,
            } => content_move(snapshot, target, destination),
            MutationCommand::ContentClose { target } => {
                let located = results::locate_content(snapshot, target)?;
                Ok(WorkbenchAction::ContentClose {
                    terminal_context_id: located.context.terminal_context_id.clone(),
                    tab_id: located.tab.tab_id.clone(),
                    panel_id: located.panel.panel_id.clone(),
                    content_id: content_id(&located)?,
                    // No person confirms leaving a page from a command line.
                    leave_confirmed: false,
                })
            }
            MutationCommand::LaunchProfileCreate { name, launch } => {
                Ok(WorkbenchAction::LaunchProfileCreate {
                    name: name.clone(),
                    launch: launch.clone(),
                })
            }
            MutationCommand::LaunchProfileDelete { selector } => {
                Ok(WorkbenchAction::LaunchProfileDelete {
                    selector: selector.clone(),
                })
            }
            // `terminal send` never becomes a Workbench action; `cli::mutation`
            // routes it to the send executor before this resolver runs.
            MutationCommand::TerminalSend { .. }
            | MutationCommand::TerminalRunWait { .. }
            | MutationCommand::AgentSendKeys { .. }
            | MutationCommand::AgentSend { .. }
            | MutationCommand::AgentPrompt { .. } => {
                Err(Failure::new(FailureKind::InternalFailure))
            }
        }
    }

    fn resolve_project<'a>(
        snapshot: &'a Snapshot,
        target: &Target,
    ) -> Result<&'a Project, Failure> {
        results::resolve_or_fail(
            snapshot
                .navigation
                .projects
                .iter()
                .map(|project| (project.project_id.as_str(), project.label.as_str(), project)),
            target,
            Resource::Project,
        )
    }

    fn resolve_workspace<'a>(
        snapshot: &'a Snapshot,
        target: &Target,
    ) -> Result<(Option<&'a Project>, &'a Workspace), Failure> {
        results::resolve_or_fail(
            snapshot.navigation.workspaces.iter().map(|workspace| {
                let project = workspace
                    .project_id
                    .as_ref()
                    .and_then(|id| snapshot.navigation.project(id));
                (
                    workspace.workspace_id.as_str(),
                    workspace.label.as_str(),
                    (project, workspace),
                )
            }),
            target,
            Resource::Workspace,
        )
    }

    fn resolve_tab<'a>(
        snapshot: &'a Snapshot,
        target: &Target,
    ) -> Result<(&'a TerminalContext, &'a Tab), Failure> {
        results::resolve_or_fail(
            snapshot.terminal_contexts.iter().flat_map(|context| {
                context.tabs.iter().enumerate().map(move |(position, tab)| {
                    (
                        tab.tab_id.as_str(),
                        tab.display_label(position),
                        (context, tab),
                    )
                })
            }),
            target,
            Resource::Tab,
        )
    }

    /// The `--into-tab` destination resolves inside the source context alone
    /// — same grammar as `resolve_tab` (typed id or label, ambiguity
    /// rejected) scoped to that context's Tabs.
    fn resolve_tab_in<'a>(
        context: &'a TerminalContext,
        target: &Target,
    ) -> Result<&'a Tab, Failure> {
        results::resolve_or_fail(
            context
                .tabs
                .iter()
                .enumerate()
                .map(|(position, tab)| (tab.tab_id.as_str(), tab.display_label(position), tab)),
            target,
            Resource::Tab,
        )
    }

    /// Panels have no label; complete typed IDs and @panel selectors resolve
    /// through the snapshot panel set, exactly like `panel get`.
    fn resolve_panel<'a>(
        snapshot: &'a Snapshot,
        target: &Target,
    ) -> Result<(&'a TerminalContext, &'a Tab, WorkbenchPanelId), Failure> {
        // A `Label` target is parser-impossible for `Resource::Panel`; keep
        // the arm defensive anyway.
        if let Target::Label(_) = target {
            return Err(Failure::new(FailureKind::InternalFailure));
        }
        let (panel_id, context, tab) = results::resolve_or_fail(
            results::panel_entries(snapshot)
                .into_iter()
                .map(|(id, context, tab)| (id.as_str(), "", (id, context, tab))),
            target,
            Resource::Panel,
        )?;
        Ok((context, tab, panel_id.clone()))
    }

    /// The close of the child terminal `target` names, alone, as its Close in a Client asks for it.
    /// A Panel's main terminal closes only with its Panel, so naming one refuses before anything is
    /// sent.
    fn child_close(snapshot: &Snapshot, target: &Target) -> Result<WorkbenchAction, Failure> {
        fn main_terminal(node: &PanelNode, row: &results::TerminalRow) -> Option<bool> {
            match node {
                PanelNode::Panel(panel) => (panel.panel_id.as_str() == row.panel_id).then(|| {
                    panel.terminals().any(|terminal| {
                        terminal.primary_presentation.presentation_id.as_str()
                            == row.presentation_id
                    })
                }),
                PanelNode::Split { children, .. } => children
                    .iter()
                    .find_map(|slot| main_terminal(&slot.node, row)),
            }
        }
        let row = results::terminal_select(snapshot, target)?;
        let main = snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .filter(|tab| tab.tab_id.as_str() == row.tab_id)
            .find_map(|tab| main_terminal(&tab.root, &row));
        if main != Some(false) {
            return Err(Failure::new(FailureKind::Rejected).details(Map::from_iter([
                ("stage".to_owned(), json!("command")),
                ("reason".to_owned(), json!("main-terminal")),
                ("revision".to_owned(), json!(snapshot.revision)),
            ])));
        }
        let invalid = || Failure::new(FailureKind::ProtocolInvalid);
        Ok(WorkbenchAction::PanelClose {
            terminal_context_id: WorkbenchTerminalContextId::parse(&row.terminal_context_id)
                .map_err(|_| invalid())?,
            tab_id: WorkbenchTabId::parse(&row.tab_id).map_err(|_| invalid())?,
            panel_id: WorkbenchPanelId::parse(&row.panel_id).map_err(|_| invalid())?,
            presentation_id: Some(
                TerminalPresentationId::parse(&row.presentation_id).map_err(|_| invalid())?,
            ),
            leave_confirmed: false,
        })
    }

    /// The receipt action a change of machine answers under, or none for any other action. A
    /// Panel's change names its main terminal, a terminal's names that terminal.
    fn machine_change(action: &WorkbenchAction) -> Option<&'static str> {
        match action {
            WorkbenchAction::WorkspaceSetMachine { .. } => Some("workspace.set-machine"),
            WorkbenchAction::TabsConfigure {
                operation: orchbee_workbench_protocol::TabConfiguration::SetMachine { .. },
                ..
            } => Some("tab.set-machine"),
            WorkbenchAction::PanelSetMachine {
                presentation_id: None,
                ..
            } => Some("panel.set-machine"),
            WorkbenchAction::PanelSetMachine {
                presentation_id: Some(_),
                ..
            } => Some("terminal.set-machine"),
            _ => None,
        }
    }

    /// The action that places `level`'s terminals on `machine`. A Tab given its Workspace's
    /// machine follows its Workspace again. A terminal starts again in the grid a creation asks
    /// for; the Client that shows it sizes it.
    fn set_machine_action(
        level: MachineLevel,
        target: &Target,
        machine: orchbee_workbench_protocol::WorkbenchPlacement,
        snapshot: &Snapshot,
    ) -> Result<WorkbenchAction, Failure> {
        let geometry = || {
            super::WorkbenchTerminalGeometry::new(80, 24, 0, 0)
                .map_err(|_| Failure::new(FailureKind::InternalFailure))
        };
        match level {
            MachineLevel::Workspace => {
                let (_, workspace) = resolve_workspace(snapshot, target)?;
                Ok(WorkbenchAction::WorkspaceSetMachine {
                    workspace_id: workspace.workspace_id.clone(),
                    machine,
                })
            }
            MachineLevel::Tab => {
                let (context, tab) = resolve_tab(snapshot, target)?;
                Ok(WorkbenchAction::TabsConfigure {
                    terminal_context_id: context.terminal_context_id.clone(),
                    operation: orchbee_workbench_protocol::TabConfiguration::SetMachine {
                        tab_id: tab.tab_id.clone(),
                        machine: Some(machine),
                    },
                })
            }
            MachineLevel::Panel => {
                // The one terminal the Panel stands for starts again, as the Server reads it.
                let found = results::panel_terminal(snapshot, target)?;
                Ok(WorkbenchAction::PanelSetMachine {
                    terminal_context_id: found.located.context.terminal_context_id.clone(),
                    tab_id: found.located.tab.tab_id.clone(),
                    panel_id: found.located.panel.panel_id.clone(),
                    presentation_id: None,
                    machine,
                    geometry: geometry()?,
                })
            }
            MachineLevel::Terminal => {
                let row = results::terminal_select(snapshot, target)?;
                let invalid = || Failure::new(FailureKind::ProtocolInvalid);
                Ok(WorkbenchAction::PanelSetMachine {
                    terminal_context_id:
                        orchbee_workbench_protocol::WorkbenchTerminalContextId::parse(
                            &row.terminal_context_id,
                        )
                        .map_err(|_| invalid())?,
                    tab_id: orchbee_workbench_protocol::WorkbenchTabId::parse(&row.tab_id)
                        .map_err(|_| invalid())?,
                    panel_id: WorkbenchPanelId::parse(&row.panel_id).map_err(|_| invalid())?,
                    presentation_id: Some(
                        orchbee_workbench_protocol::TerminalPresentationId::parse(
                            &row.presentation_id,
                        )
                        .map_err(|_| invalid())?,
                    ),
                    machine,
                    geometry: geometry()?,
                })
            }
        }
    }

    /// Refuses a change of machine for a Workspace in a linked worktree, which stays with its
    /// repository. A Workspace whose checkout cannot be read now changes all the same.
    fn refuse_worktree(
        client: &mut LocalClient,
        snapshot: &Snapshot,
        workspace_id: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
        deadline: Instant,
    ) -> Result<(), Failure> {
        let Ok(request_id) = request_id() else {
            return Ok(());
        };
        let Ok(result) = client.query_worktrees(
            orchbee_workbench_protocol::WorkbenchWorktreeQuery {
                protocol_version: snapshot.protocol_version,
                request_id,
                session_id: snapshot.session_id.clone(),
                source: orchbee_workbench_protocol::WorktreeSource::Workspace {
                    workspace_id: workspace_id.clone(),
                },
                trust_repository: false,
            },
            deadline,
            None,
        ) else {
            return Ok(());
        };
        let orchbee_workbench_protocol::WorkbenchWorktreeQueryOutcome::Found {
            source,
            entries,
            ..
        } = result.outcome
        else {
            return Ok(());
        };
        let checkout = orchbee_workbench_protocol::WorktreeEntryText::Utf8(
            source.checkout_path.as_str().to_owned(),
        );
        if entries
            .iter()
            .any(|entry| entry.checkout.path == checkout && entry.linked)
        {
            return Err(Failure::new(FailureKind::Rejected).details(Map::from_iter([
                ("stage".to_owned(), json!("command")),
                ("reason".to_owned(), json!("worktree")),
                ("revision".to_owned(), json!(snapshot.revision)),
            ])));
        }
        Ok(())
    }

    /// The receipt of a change of machine named `action`, or the failure its definite refusal
    /// answers.
    fn machine_receipt(
        resolved: &Resolved,
        action: &'static str,
        outcome: orchbee_workbench_protocol::WorkbenchCommandOutcome,
    ) -> Result<Receipt, Failure> {
        use orchbee_workbench_protocol::WorkbenchCommandOutcome as Outcome;
        let machine = match &resolved.action {
            WorkbenchAction::WorkspaceSetMachine { machine, .. }
            | WorkbenchAction::PanelSetMachine { machine, .. } => machine.as_str(),
            WorkbenchAction::TabsConfigure {
                operation:
                    orchbee_workbench_protocol::TabConfiguration::SetMachine {
                        machine: Some(machine),
                        ..
                    },
                ..
            } => machine.as_str(),
            _ => return Err(Failure::new(FailureKind::InternalFailure)),
        };
        let target = |receipt: Receipt| match &resolved.action {
            WorkbenchAction::WorkspaceSetMachine { workspace_id, .. } => {
                receipt.id("workspaceId", workspace_id.as_str())
            }
            WorkbenchAction::TabsConfigure {
                terminal_context_id,
                operation: orchbee_workbench_protocol::TabConfiguration::SetMachine { tab_id, .. },
            } => receipt
                .id("terminalContextId", terminal_context_id.as_str())
                .id("tabId", tab_id.as_str()),
            WorkbenchAction::PanelSetMachine {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            } => receipt
                .id("terminalContextId", terminal_context_id.as_str())
                .id("tabId", tab_id.as_str())
                .id("panelId", panel_id.as_str()),
            _ => receipt,
        };
        match outcome {
            Outcome::Unchanged { revision } => Ok(target(
                receipt(resolved, action, "unchanged")
                    .revision(revision)
                    .id("machine", machine),
            )),
            Outcome::WorkspacePrimaryDirectoryAccepted {
                revision,
                directory_id,
                worker_id,
            } => Ok(target(
                receipt(resolved, action, "committed")
                    .revision(revision)
                    .id("machine", machine),
            )
            .id("directoryId", directory_id.as_str())
            .id("workerId", worker_id.as_str())),
            Outcome::TabsConfigured { revision, .. } => Ok(target(
                receipt(resolved, action, "committed")
                    .revision(revision)
                    .id("machine", machine),
            )),
            Outcome::PanelTerminalCreated {
                revision,
                presentation_id,
                terminal_outcome,
                ..
            } => Ok(target(
                receipt(resolved, action, "committed")
                    .revision(revision)
                    .id("machine", machine),
            )
            .id("presentationId", presentation_id.as_str())
            .terminal(terminal_fact(&terminal_outcome))),
            Outcome::Rejected { revision, reason } => Err(precommit_failure(
                Precommit::Rejected { revision, reason },
                &resolved.action,
            )),
            Outcome::Denied {} => Err(precommit_failure(Precommit::Denied, &resolved.action)),
            Outcome::Unavailable { reason } => Err(precommit_failure(
                Precommit::Unavailable { reason },
                &resolved.action,
            )),
            // The transport admits no other receipt for a change of machine.
            _ => Err(Failure::new(FailureKind::ProtocolInvalid)),
        }
    }

    /// `--target-panel` resolves inside the moved panel's own tab — the local
    /// scope is the complete candidate set; there is no global fallback after
    /// a miss.
    /// The wire identity of the content `located` names.
    fn content_id(located: &results::LocatedContent<'_>) -> Result<WorkbenchContentId, Failure> {
        WorkbenchContentId::parse(located.panel.content.identity())
            .map_err(|_| Failure::new(FailureKind::InternalFailure))
    }

    /// `content move`: the content by its full path, and where it goes. Into a Tab, the content
    /// takes a new Panel beside the target Panel, else beside the whole Tab; a new Tab goes in the
    /// named Area of Tabs, the named Workspace's first one, or the content's own Area.
    fn content_move(
        snapshot: &Snapshot,
        target: &Target,
        destination: &ContentMoveDestination,
    ) -> Result<WorkbenchAction, Failure> {
        let located = results::locate_content(snapshot, target)?;
        let destination = match destination {
            ContentMoveDestination::Tab {
                tab,
                panel,
                direction,
            } => {
                let (context, tab) = resolve_tab(snapshot, tab)?;
                WorkbenchContentMoveDestination::Split {
                    terminal_context_id: Some(context.terminal_context_id.clone()),
                    tab_id: tab.tab_id.clone(),
                    target_panel_id: panel
                        .as_ref()
                        .map(|panel| resolve_panel_in(tab, panel))
                        .transpose()?,
                    direction: *direction,
                }
            }
            ContentMoveDestination::NewTab(area) => WorkbenchContentMoveDestination::NewTab {
                terminal_context_id: match area {
                    ContentTabArea::Own => None,
                    ContentTabArea::Area(area) => Some(
                        results::locate_tab_area(snapshot, area)?
                            .1
                            .terminal_context_id
                            .clone(),
                    ),
                    ContentTabArea::Workspace(workspace) => Some(
                        results::resolve_workspace(snapshot, workspace)?
                            .terminal_context_id
                            .clone(),
                    ),
                },
                label: None,
                index: None,
            },
            ContentMoveDestination::Float => {
                WorkbenchContentMoveDestination::Float { raised: true }
            }
        };
        Ok(WorkbenchAction::ContentMove {
            terminal_context_id: located.context.terminal_context_id.clone(),
            tab_id: located.tab.tab_id.clone(),
            panel_id: located.panel.panel_id.clone(),
            content_id: content_id(&located)?,
            destination,
        })
    }

    fn resolve_panel_in(tab: &Tab, target: &Target) -> Result<WorkbenchPanelId, Failure> {
        // Same parser-impossible `Label` arm as `resolve_panel`.
        if let Target::Label(_) = target {
            return Err(Failure::new(FailureKind::InternalFailure));
        }
        results::resolve_or_fail(
            results::panel_ids_in(&tab.root)
                .into_iter()
                .map(|id| (id.as_str(), "", id)),
            target,
            Resource::Panel,
        )
        .cloned()
    }

    /// Submit one creation that `prepare` derives from `snapshot` under the stale-view retry. A
    /// creation takes more from its snapshot than its targets — its label, including a first-free
    /// suffix, its directory, its plugin context and its Client — so every attempt prepares all of
    /// it again, and returns the request it would submit with the derived values a resubmission
    /// must find unchanged. On success `snapshot` is the one the committed creation was prepared
    /// from, and the preparation of that attempt is returned with its receipt.
    pub(in crate::cli) fn submit_creation<P, I: PartialEq, S: SignalWatch>(
        client: &mut LocalClient,
        snapshot: &mut Snapshot,
        deadline: Instant,
        signals: &mut S,
        mut prepare: impl FnMut(
            &mut LocalClient,
            &Snapshot,
            &mut S,
        ) -> Result<(P, MutationCommand, I), Failure>,
    ) -> Result<(P, Receipt), Failure> {
        submit_fresh(
            client,
            snapshot,
            deadline,
            deadline,
            signals,
            |client, snapshot, signals| {
                let (prepared, command, derived) = prepare(client, snapshot, signals)?;
                let resolved = resolve(&command, snapshot)
                    .map_err(|failure| failure.source(results::snapshot_source(snapshot)))?;
                Ok((prepared, resolved, derived))
            },
        )
        .map(|(prepared, receipt, _)| (prepared, receipt))
    }

    /// Submit an already resolved action from a phased CLI workflow on the same snapshot.
    pub(in crate::cli) fn submit_action(
        client: &mut LocalClient,
        snapshot: &Snapshot,
        action: WorkbenchAction,
        deadline: Instant,
        wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    ) -> Result<Receipt, Failure> {
        let resolved = Resolved {
            session_id: snapshot.session_id.clone(),
            expected_revision: snapshot.revision,
            request_id: crate::cli::query::request_id()?,
            action,
        };
        let source = command_source(
            resolved.session_id.as_str(),
            resolved.request_id.as_str(),
            resolved.expected_revision,
        );
        submit_with_wake(client, deadline, resolved, wake).map_err(|failure| failure.source(source))
    }

    /// Submit an action `prepare` derives from the snapshot, deriving it again from a fresh one
    /// after each stale-view refusal, as [`submit_creation`] does for a command.
    pub(in crate::cli) fn submit_fresh_action<S: SignalWatch>(
        client: &mut LocalClient,
        snapshot: &mut Snapshot,
        deadline: Instant,
        signals: &mut S,
        mut prepare: impl FnMut(&Snapshot) -> Result<WorkbenchAction, Failure>,
    ) -> Result<Receipt, Failure> {
        submit_fresh(
            client,
            snapshot,
            deadline,
            deadline,
            signals,
            |_, snapshot, _| {
                let resolved = Resolved {
                    session_id: snapshot.session_id.clone(),
                    expected_revision: snapshot.revision,
                    request_id: request_id()?,
                    action: prepare(snapshot)
                        .map_err(|failure| failure.source(results::snapshot_source(snapshot)))?,
                };
                Ok(((), resolved, ()))
            },
        )
        .map(|((), receipt, _)| receipt)
    }

    fn submit_with_wake(
        client: &mut LocalClient,
        deadline: Instant,
        resolved: Resolved,
        wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    ) -> Result<Receipt, Failure> {
        // A Session that did not list the capability would give the Project an identity of its
        // own, so the named form is never sent to it.
        if matches!(
            &resolved.action,
            WorkbenchAction::ProjectCreate {
                project_id: Some(_),
                ..
            }
        ) && !client.server_serves(orchbee_connection_handshake::PROJECT_IDENTITY)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "project-identity")));
        }
        // A Session that did not list the capability closes no child terminal alone and starts no
        // Agent as a new child terminal's first command.
        if matches!(
            &resolved.action,
            WorkbenchAction::PanelClose {
                presentation_id: Some(_),
                ..
            } | WorkbenchAction::PanelCreateTerminal {
                target: orchbee_workbench_protocol::WorkbenchPanelTerminalTarget::Child {
                    agent_start: Some(_),
                    ..
                },
                ..
            }
        ) && !client.server_serves(orchbee_connection_handshake::CHILD_TERMINAL_ACTIONS)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "child-terminal-actions")));
        }
        // Nor does it name one.
        if matches!(
            &resolved.action,
            WorkbenchAction::PanelCreateTerminal {
                target: orchbee_workbench_protocol::WorkbenchPanelTerminalTarget::Child {
                    custom_label: Some(_),
                    ..
                },
                ..
            }
        ) && !client.server_serves(orchbee_connection_handshake::CHILD_TERMINAL_LABEL)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "child-terminal-label")));
        }
        // A Session that did not list the capability refuses a machine for a new terminal, and
        // changes no level's machine, so neither is ever sent to it.
        if (matches!(
            &resolved.action,
            WorkbenchAction::TabCreate { options, .. }
                | WorkbenchAction::PanelSplit { options, .. }
                | WorkbenchAction::PanelCreateTerminal { options, .. }
                if options.machine.is_some()
        ) || machine_change(&resolved.action).is_some())
            && !client.server_serves(orchbee_connection_handshake::MACHINE_PLACEMENT)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "machine-placement")));
        }
        // A Session that did not list the capability knows no content of its own to move or close.
        if matches!(
            &resolved.action,
            WorkbenchAction::ContentMove { .. } | WorkbenchAction::ContentClose { .. }
        ) && !client.server_serves(orchbee_connection_handshake::WORKBENCH_AREAS)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "workbench-areas")));
        }
        // A Session that did not list the capability shows no web page.
        if matches!(
            &resolved.action,
            WorkbenchAction::WebContentOpen { .. }
                | WorkbenchAction::WebContentSetMachine { .. }
                | WorkbenchAction::WebContentSetProfile { .. }
        ) && !client.server_serves(orchbee_connection_handshake::WORKBENCH_WEB_PAGES)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "workbench-web-pages")));
        }
        // Nor a page that shows a file of its machine.
        if resolved.action.names_local_pages()
            && !client.server_serves(orchbee_connection_handshake::WORKBENCH_LOCAL_PAGES)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "workbench-local-pages")));
        }
        // Nor the page of ports and processes.
        if matches!(
            &resolved.action,
            WorkbenchAction::ProcessesContentOpen { .. }
        ) && !client.server_serves(orchbee_connection_handshake::WORKBENCH_PROCESSES)
        {
            return Err(Failure::new(FailureKind::Incompatible)
                .details(stage_reason_details("capability", "workbench-processes")));
        }
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: resolved.request_id.clone(),
            session_id: resolved.session_id.clone(),
            expected_revision: resolved.expected_revision,
            action: resolved.action.clone(),
        };
        let internal = || Failure::new(FailureKind::InternalFailure);
        if let Some(name) = machine_change(&resolved.action) {
            let request = MachineChangeRequest::try_from(command).map_err(|_| internal())?;
            return match client.submit_workbench_machine_change(request, deadline, wake) {
                CreationSubmission::Outcome(outcome) => machine_receipt(&resolved, name, *outcome),
                CreationSubmission::NotSubmitted { reason, .. } => {
                    Err(not_submitted_failure(match reason {
                        "session-unavailable" => NotSubmitted::ConnectionUnavailable,
                        "request-encoding" => NotSubmitted::RequestEncoding,
                        _ => NotSubmitted::Request,
                    }))
                }
                CreationSubmission::Unknown { reason } => Err(unknown_failure(
                    resolved.request_id.clone(),
                    match reason {
                        "request-write" => "write-failure",
                        "outcome-mismatch" => "action-incompatible",
                        "response-mismatch" => "correlation-mismatch",
                        _ => "response-loss",
                    },
                )),
            };
        }
        match &resolved.action {
            WorkbenchAction::SplitRatioSet { .. } => Err(internal()),
            WorkbenchAction::ProjectCreate { .. }
            | WorkbenchAction::ProjectRename { .. }
            | WorkbenchAction::ProjectDissolve { .. }
            | WorkbenchAction::WorkspaceSetProject { .. }
            | WorkbenchAction::WorkspaceCreateProject { .. }
            | WorkbenchAction::WorkspaceCreate { .. }
            | WorkbenchAction::WorkspaceRename { .. }
            | WorkbenchAction::WorkspaceMove { .. }
            | WorkbenchAction::WorkspaceMoveBlock { .. }
            | WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. } => {
                let request = WorkbenchSetupRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_setup_with_wake(request, deadline, wake) {
                    WorkbenchSetupSubmission::Committed(WorkbenchSetupCommit::ProjectCreated {
                        revision,
                        project_id,
                        unchanged,
                    }) if matches!(&resolved.action, WorkbenchAction::ProjectCreate { .. }) => {
                        Ok(receipt(
                            &resolved,
                            "project.create",
                            if unchanged { "unchanged" } else { "committed" },
                        )
                        .revision(revision)
                        .id("projectId", project_id.as_str())
                        .label(resolved_label(&resolved.action)))
                    }
                    WorkbenchSetupSubmission::Committed(
                        WorkbenchSetupCommit::WorkspaceCreated {
                            revision,
                            workspace_id,
                            terminal_context_id,
                        },
                    ) if matches!(&resolved.action, WorkbenchAction::WorkspaceCreate { .. }) => {
                        Ok(receipt(&resolved, "workspace.create", "committed")
                            .revision(revision)
                            .nullable_id("projectId", resolved_project_id(&resolved.action))
                            .id("workspaceId", workspace_id.as_str())
                            .id("terminalContextId", terminal_context_id.as_str())
                            .label(resolved_label(&resolved.action)))
                    }
                    WorkbenchSetupSubmission::Committed(WorkbenchSetupCommit::ProjectRenamed {
                        revision,
                        project_id,
                        unchanged,
                    }) if matches!(&resolved.action, WorkbenchAction::ProjectRename { .. }) => {
                        Ok(receipt(
                            &resolved,
                            "project.rename",
                            if unchanged { "unchanged" } else { "committed" },
                        )
                        .schema(PROJECT_RENAME_RESULT_ID)
                        .revision(revision)
                        .id("projectId", project_id.as_str())
                        .label(resolved_label(&resolved.action)))
                    }
                    WorkbenchSetupSubmission::Committed(
                        WorkbenchSetupCommit::WorkspaceRenamed {
                            revision,
                            workspace_id,
                            unchanged,
                        },
                    ) if matches!(&resolved.action, WorkbenchAction::WorkspaceRename { .. }) => {
                        Ok(receipt(
                            &resolved,
                            "workspace.rename",
                            if unchanged { "unchanged" } else { "committed" },
                        )
                        .revision(revision)
                        .id("workspaceId", workspace_id.as_str())
                        .label(resolved_label(&resolved.action)))
                    }
                    WorkbenchSetupSubmission::Committed(
                        WorkbenchSetupCommit::WorkspacePrimaryDirectoryAccepted {
                            revision,
                            directory_id,
                            worker_id,
                        },
                    ) if matches!(
                        &resolved.action,
                        WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
                    ) =>
                    {
                        Ok(
                            receipt(&resolved, "workspace.accept-directory", "committed")
                                .revision(revision)
                                .id("workspaceId", resolved_workspace_id(&resolved.action))
                                .id("directoryId", directory_id.as_str())
                                .id("workerId", worker_id.as_str())
                                .path(resolved_path(&resolved.action)),
                        )
                    }
                    WorkbenchSetupSubmission::Committed(
                        WorkbenchSetupCommit::WorkspaceProjectChanged {
                            revision,
                            workspace_id,
                            project_id,
                            created,
                            unchanged,
                        },
                    ) => {
                        let action = if created {
                            "workspace.create-project"
                        } else {
                            "workspace.set-project"
                        };
                        Ok(receipt(
                            &resolved,
                            action,
                            if unchanged { "unchanged" } else { "committed" },
                        )
                        .revision(revision)
                        .id("workspaceId", workspace_id.as_str())
                        .nullable_id(
                            "projectId",
                            project_id.as_ref().map(WorkbenchProjectId::as_str),
                        ))
                    }
                    WorkbenchSetupSubmission::Committed(
                        WorkbenchSetupCommit::ProjectDissolved {
                            revision,
                            project_id,
                        },
                    ) => Ok(receipt(&resolved, "project.dissolve", "committed")
                        .revision(revision)
                        .id("projectId", project_id.as_str())),
                    // Other setup commits are action-incompatible here; the
                    // transport already classifies them as unknown.
                    WorkbenchSetupSubmission::Committed(WorkbenchSetupCommit::WorkspaceOrder {
                        revision,
                        workspace_order,
                    }) => {
                        let unchanged = workspace_order.is_none();
                        let action = match &resolved.action {
                            WorkbenchAction::WorkspaceMove { .. } => "workspace.move",
                            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
                            _ => return Err(internal()),
                        };
                        let mut result = receipt(
                            &resolved,
                            action,
                            if unchanged { "unchanged" } else { "committed" },
                        )
                        .schema(super::super::schema::WORKSPACE_MOVE_RESULT_ID)
                        .revision(revision);
                        result.workspace_order = workspace_order;
                        match &resolved.action {
                            WorkbenchAction::WorkspaceMove {
                                workspace_id,
                                insert_index,
                            } => {
                                result = result.id("workspaceId", workspace_id.as_str());
                                result.workspace_insert_index = Some(*insert_index);
                            }
                            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
                            _ => return Err(internal()),
                        }
                        Ok(result)
                    }
                    WorkbenchSetupSubmission::Committed(_) => Err(internal()),
                    WorkbenchSetupSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchSetupSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchSetupSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::WorkspaceLaunch { options, .. } => {
                use crate::local_client::{WorkspaceLaunchRequest, WorkspaceLaunchSubmission};
                let request = WorkspaceLaunchRequest::try_from(command).map_err(|_| internal())?;
                let submission = if wake.is_some() {
                    client.submit_workspace_launch_with_wake(request, deadline, wake)
                } else {
                    client.submit_workspace_launch(request, deadline)
                };
                match submission {
                    WorkspaceLaunchSubmission::Committed(commit) => {
                        let terminal = commit.terminal_outcome.as_ref().map_or(
                            TerminalFact {
                                outcome: "pending",
                                reason: None,
                                geometry: None,
                            },
                            terminal_fact,
                        );
                        Ok(receipt(&resolved, "workspace.create", "committed")
                            .revision(commit.revision)
                            .nullable_id(
                                "projectId",
                                commit.project_id.as_ref().map(WorkbenchProjectId::as_str),
                            )
                            .id("workspaceId", commit.workspace_id.as_str())
                            .id("directoryId", commit.directory_id.as_str())
                            .id("terminalContextId", commit.terminal_context_id.as_str())
                            .id("tabId", commit.tab_id.as_str())
                            .id("panelId", commit.panel_id.as_str())
                            .id("presentationId", commit.presentation_id.as_str())
                            .label(resolved_label(&resolved.action))
                            .path(options.cwd.as_ref().ok_or_else(internal)?.as_str())
                            .terminal(terminal))
                    }
                    WorkspaceLaunchSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkspaceLaunchSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkspaceLaunchSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::PanelCreateTerminal { .. } => {
                let request = CreationRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_creation(request, deadline, wake) {
                    CreationSubmission::Outcome(outcome) => {
                        terminal_creation_receipt(&resolved, *outcome)
                    }
                    CreationSubmission::NotSubmitted { reason, .. } => {
                        Err(not_submitted_failure(match reason {
                            "session-unavailable" => NotSubmitted::ConnectionUnavailable,
                            "request-encoding" => NotSubmitted::RequestEncoding,
                            _ => NotSubmitted::Request,
                        }))
                    }
                    CreationSubmission::Unknown { reason } => Err(unknown_failure(
                        resolved.request_id.clone(),
                        match reason {
                            "request-write" => "write-failure",
                            "outcome-mismatch" => "action-incompatible",
                            "response-mismatch" => "correlation-mismatch",
                            _ => "response-loss",
                        },
                    )),
                }
            }
            WorkbenchAction::TabCreate { .. } => {
                let request =
                    WorkbenchTabCreateRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_tab_create_with_wake(request, deadline, wake) {
                    WorkbenchTabCreateSubmission::Committed(commit) => {
                        let (
                            revision,
                            terminal_context_id,
                            tab_id,
                            panel_id,
                            presentation_id,
                            terminal,
                        ) = match commit {
                            WorkbenchTabCreateCommit::Pending {
                                revision,
                                terminal_context_id,
                                tab_id,
                                panel_id,
                                presentation_id,
                            } => (
                                revision,
                                terminal_context_id,
                                tab_id,
                                panel_id,
                                presentation_id,
                                TerminalFact {
                                    outcome: "pending",
                                    reason: None,
                                    geometry: None,
                                },
                            ),
                            WorkbenchTabCreateCommit::Created {
                                revision,
                                terminal_context_id,
                                tab_id,
                                panel_id,
                                presentation_id,
                                terminal_outcome,
                            } => (
                                revision,
                                terminal_context_id,
                                tab_id,
                                panel_id,
                                presentation_id,
                                terminal_fact(&terminal_outcome),
                            ),
                        };
                        Ok(receipt(&resolved, "tab.create", "committed")
                            .revision(revision)
                            .id("terminalContextId", terminal_context_id.as_str())
                            .id("tabId", tab_id.as_str())
                            .id("panelId", panel_id.as_str())
                            .id("presentationId", presentation_id.as_str())
                            .label(resolved_label(&resolved.action))
                            .terminal(terminal))
                    }
                    WorkbenchTabCreateSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchTabCreateSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchTabCreateSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::TabRename { .. } | WorkbenchAction::PanelRename { .. } => {
                let request =
                    WorkbenchLabelRenameRequest::try_from(command).map_err(|_| internal())?;
                let base = match &resolved.action {
                    WorkbenchAction::TabRename {
                        terminal_context_id,
                        tab_id,
                        label,
                    } => receipt(&resolved, "tab.rename", "committed")
                        .id("terminalContextId", terminal_context_id.as_str())
                        .id("tabId", tab_id.as_str())
                        .label(label.as_str()),
                    WorkbenchAction::PanelRename {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        label,
                        ..
                    } => {
                        let mut base = receipt(&resolved, "panel.rename", "renamed")
                            .schema(super::super::schema::PANEL_RENAME_RESULT_ID)
                            .id("terminalContextId", terminal_context_id.as_str())
                            .id("tabId", tab_id.as_str())
                            .id("panelId", panel_id.as_str());
                        base.custom_label = Some(label.clone());
                        base
                    }
                    // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
                    _ => return Err(internal()),
                };
                match client.submit_workbench_label_rename(request, deadline) {
                    WorkbenchLabelRenameSubmission::Committed { revision } => {
                        Ok(base.revision(revision))
                    }
                    WorkbenchLabelRenameSubmission::Unchanged { revision } => Ok(Receipt {
                        outcome: "unchanged",
                        ..base
                    }
                    .revision(revision)),
                    WorkbenchLabelRenameSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchLabelRenameSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::TabMove {
                terminal_context_id,
                tab_id,
                ..
            }
            | WorkbenchAction::TabMoveIndex {
                terminal_context_id,
                tab_id,
                ..
            } => {
                let request = WorkbenchTabMoveRequest::try_from(command).map_err(|_| internal())?;
                let mut base = receipt(&resolved, "tab.move", "committed")
                    .id("terminalContextId", terminal_context_id.as_str())
                    .id("tabId", tab_id.as_str());
                match &resolved.action {
                    WorkbenchAction::TabMove { direction, .. } => {
                        base = base.direction(tab_direction(*direction));
                    }
                    WorkbenchAction::TabMoveIndex { insert_index, .. } => {
                        base = base.schema(super::super::schema::TAB_MOVE_RESULT_ID);
                        base.insert_index = Some(*insert_index);
                    }
                    // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
                    _ => unreachable!("Tab move dispatch"),
                }
                match client.submit_workbench_tab_move(request, deadline) {
                    WorkbenchTabMoveSubmission::Committed(WorkbenchTabMoveCommit {
                        revision,
                        ..
                    }) => Ok(base.revision(revision)),
                    WorkbenchTabMoveSubmission::Unchanged { revision } => Ok(Receipt {
                        outcome: "unchanged",
                        ..base
                    }
                    .revision(revision)),
                    WorkbenchTabMoveSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchTabMoveSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchTabMoveSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::TabClose { .. } => {
                let request =
                    WorkbenchTabCloseRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_tab_close_with_wake(request, deadline, wake) {
                    WorkbenchTabCloseSubmission::Accepted(WorkbenchTabCloseAccepted {
                        close_request_id,
                        terminal_context_id,
                        tab_id,
                        accepted_revision,
                    }) => Ok(receipt(&resolved, "tab.close", "accepted")
                        .accepted(close_request_id.as_str(), accepted_revision)
                        .id("terminalContextId", terminal_context_id.as_str())
                        .id("tabId", tab_id.as_str())),
                    WorkbenchTabCloseSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchTabCloseSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchTabCloseSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::WorkspaceClose { .. } => {
                let request =
                    WorkbenchWorkspaceCloseRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_workspace_close(request, deadline) {
                    WorkbenchWorkspaceCloseSubmission::Accepted(
                        WorkbenchWorkspaceCloseAccepted {
                            close_request_id,
                            workspace_id,
                            terminal_context_id,
                            accepted_revision,
                        },
                    ) => Ok(receipt(&resolved, "workspace.close", "accepted")
                        .accepted(close_request_id.as_str(), accepted_revision)
                        .id("workspaceId", workspace_id.as_str())
                        .id("terminalContextId", terminal_context_id.as_str())),
                    WorkbenchWorkspaceCloseSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchWorkspaceCloseSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchWorkspaceCloseSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::PanelSplit {
                terminal_context_id,
                tab_id,
                panel_id,
                direction,
                label,
                ..
            } => {
                let request =
                    WorkbenchPanelSplitRequest::try_from(command).map_err(|_| internal())?;
                let base = receipt(&resolved, "panel.split", "committed")
                    .id("terminalContextId", terminal_context_id.as_str())
                    .id("tabId", tab_id.as_str())
                    .id("panelId", panel_id.as_str())
                    .direction(panel_direction(*direction))
                    .label(label.as_str());
                match client.submit_workbench_panel_split_with_wake(request, deadline, wake) {
                    WorkbenchPanelSplitSubmission::Committed(commit) => {
                        let (
                            revision,
                            new_panel_id,
                            split_id,
                            first_slot_id,
                            second_slot_id,
                            presentation_id,
                            terminal,
                        ) = match commit {
                            WorkbenchPanelSplitCommit::Pending {
                                revision,
                                new_panel_id,
                                split_id,
                                first_slot_id,
                                second_slot_id,
                                presentation_id,
                                ..
                            } => (
                                revision,
                                new_panel_id,
                                split_id,
                                first_slot_id,
                                second_slot_id,
                                presentation_id,
                                TerminalFact {
                                    outcome: "pending",
                                    reason: None,
                                    geometry: None,
                                },
                            ),
                            WorkbenchPanelSplitCommit::Created {
                                revision,
                                new_panel_id,
                                split_id,
                                first_slot_id,
                                second_slot_id,
                                presentation_id,
                                terminal_outcome,
                                ..
                            } => (
                                revision,
                                new_panel_id,
                                split_id,
                                first_slot_id,
                                second_slot_id,
                                presentation_id,
                                terminal_fact(&terminal_outcome),
                            ),
                        };
                        Ok(base
                            .revision(revision)
                            .id("newPanelId", new_panel_id.as_str())
                            .id("splitId", split_id.as_str())
                            .id("firstSlotId", first_slot_id.as_str())
                            .id("secondSlotId", second_slot_id.as_str())
                            .id("presentationId", presentation_id.as_str())
                            .terminal(terminal))
                    }
                    WorkbenchPanelSplitSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchPanelSplitSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchPanelSplitSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::LaunchProfileCreate { .. } => {
                let request = WorkbenchLaunchProfileCreateRequest::try_from(command)
                    .map_err(|_| internal())?;
                match client.submit_workbench_launch_profile_create(request, deadline) {
                    WorkbenchLaunchProfileMutationSubmission::Created {
                        revision,
                        catalog_revision,
                        profile_id,
                    } => Ok(receipt(&resolved, "launch-profile.create", "committed")
                        .revision(revision)
                        .catalog_revision(catalog_revision)
                        .id("profileId", profile_id.as_str())
                        .name(resolved_profile_name(&resolved.action))),
                    WorkbenchLaunchProfileMutationSubmission::Deleted {
                        revision,
                        catalog_revision,
                        profile_id,
                    } => Ok(receipt(&resolved, "launch-profile.delete", "committed")
                        .revision(revision)
                        .catalog_revision(catalog_revision)
                        .id("profileId", profile_id.as_str())),
                    WorkbenchLaunchProfileMutationSubmission::ProfileUnavailable => {
                        Err(profile_unavailable_failure(&resolved.action))
                    }
                    WorkbenchLaunchProfileMutationSubmission::ProfileAmbiguous {
                        candidate_ids,
                    } => Err(profile_ambiguous_failure(&resolved.action, &candidate_ids)),
                    WorkbenchLaunchProfileMutationSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchLaunchProfileMutationSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchLaunchProfileMutationSubmission::OutcomeUnknown {
                        request_id,
                        reason,
                    } => Err(unknown_failure(request_id, reason.reason())),
                }
            }
            WorkbenchAction::LaunchProfileDelete { .. } => {
                let request = WorkbenchLaunchProfileDeleteRequest::try_from(command)
                    .map_err(|_| internal())?;
                match client.submit_workbench_launch_profile_delete(request, deadline) {
                    WorkbenchLaunchProfileMutationSubmission::Created {
                        revision,
                        catalog_revision,
                        profile_id,
                    } => Ok(receipt(&resolved, "launch-profile.create", "committed")
                        .revision(revision)
                        .catalog_revision(catalog_revision)
                        .id("profileId", profile_id.as_str())
                        .name(resolved_profile_name(&resolved.action))),
                    WorkbenchLaunchProfileMutationSubmission::Deleted {
                        revision,
                        catalog_revision,
                        profile_id,
                    } => Ok(receipt(&resolved, "launch-profile.delete", "committed")
                        .revision(revision)
                        .catalog_revision(catalog_revision)
                        .id("profileId", profile_id.as_str())),
                    WorkbenchLaunchProfileMutationSubmission::ProfileUnavailable => {
                        Err(profile_unavailable_failure(&resolved.action))
                    }
                    WorkbenchLaunchProfileMutationSubmission::ProfileAmbiguous {
                        candidate_ids,
                    } => Err(profile_ambiguous_failure(&resolved.action, &candidate_ids)),
                    WorkbenchLaunchProfileMutationSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchLaunchProfileMutationSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchLaunchProfileMutationSubmission::OutcomeUnknown {
                        request_id,
                        reason,
                    } => Err(unknown_failure(request_id, reason.reason())),
                }
            }
            WorkbenchAction::PanelClose { .. } => {
                let request =
                    WorkbenchPanelCloseRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_panel_close(request, deadline) {
                    WorkbenchPanelCloseSubmission::Accepted(WorkbenchPanelCloseAccepted {
                        close_request_id,
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        accepted_revision,
                    }) => {
                        let accepted = |action| {
                            receipt(&resolved, action, "accepted")
                                .accepted(close_request_id.as_str(), accepted_revision)
                                .id("terminalContextId", terminal_context_id.as_str())
                                .id("tabId", tab_id.as_str())
                                .id("panelId", panel_id.as_str())
                        };
                        match &resolved.action {
                            WorkbenchAction::PanelClose {
                                presentation_id: Some(presentation_id),
                                ..
                            } => Ok(accepted("terminal.close")
                                .id("presentationId", presentation_id.as_str())),
                            _ => Ok(accepted("panel.close")),
                        }
                    }
                    WorkbenchPanelCloseSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchPanelCloseSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchPanelCloseSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::PanelMove {
                terminal_context_id,
                tab_id,
                panel_id,
                target_panel_id,
                direction,
            } => {
                let request =
                    WorkbenchPanelPlacementRequest::try_from(command).map_err(|_| internal())?;
                let base = receipt(&resolved, "panel.move", "committed")
                    .id("terminalContextId", terminal_context_id.as_str())
                    .id("tabId", tab_id.as_str())
                    .id("panelId", panel_id.as_str())
                    .id("targetPanelId", target_panel_id.as_str())
                    .direction(panel_direction(*direction));
                match client.submit_workbench_panel_placement(request, deadline) {
                    WorkbenchPanelPlacementSubmission::Committed(
                        WorkbenchPanelPlacementCommit { revision, .. },
                    ) => Ok(base.revision(revision)),
                    WorkbenchPanelPlacementSubmission::Unchanged { revision } => Ok(Receipt {
                        outcome: "unchanged",
                        ..base
                    }
                    .revision(revision)),
                    WorkbenchPanelPlacementSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchPanelPlacementSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchPanelPlacementSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::PanelRelocate {
                terminal_context_id,
                tab_id,
                panel_id,
                destination,
            } => {
                let request =
                    WorkbenchPanelRelocateRequest::try_from(command).map_err(|_| internal())?;
                let base = receipt(&resolved, "panel.relocate", "committed")
                    .id("terminalContextId", terminal_context_id.as_str())
                    .id("tabId", tab_id.as_str())
                    .id("panelId", panel_id.as_str());
                match client.submit_workbench_panel_relocate_with_wake(request, deadline, wake) {
                    WorkbenchPanelRelocateSubmission::Committed(WorkbenchPanelRelocateCommit {
                        revision,
                        target_tab_id,
                        split,
                        transfer,
                        ..
                    }) => {
                        // The receipt echoes the direction only for the
                        // existing-Tab form; `new-tab` has no direction and
                        // reports its Server-minted Tab identity.
                        let mut receipt = base
                            .revision(revision)
                            .id("targetTabId", target_tab_id.as_str());
                        receipt.panel_transfer = transfer;
                        if let Some(split) = &split {
                            receipt = receipt
                                .id("splitId", split.split_id.as_str())
                                .id("firstSlotId", split.first_slot_id.as_str())
                                .id("secondSlotId", split.second_slot_id.as_str());
                        }
                        Ok(match destination {
                            WorkbenchPanelRelocateDestination::Tab { direction, .. } => {
                                receipt.direction(panel_direction(*direction))
                            }
                            WorkbenchPanelRelocateDestination::NewTab { label, .. }
                            | WorkbenchPanelRelocateDestination::NewWorkspace {
                                tab_label: label,
                                ..
                            } => match label {
                                Some(label) => receipt.label(label.as_str()),
                                None => receipt,
                            },
                            WorkbenchPanelRelocateDestination::Float {} => receipt,
                        })
                    }
                    WorkbenchPanelRelocateSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchPanelRelocateSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchPanelRelocateSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            WorkbenchAction::ContentMove {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
                ..
            }
            | WorkbenchAction::ContentClose {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id,
                ..
            } => {
                let action = if matches!(&resolved.action, WorkbenchAction::ContentMove { .. }) {
                    "content.move"
                } else {
                    "content.close"
                };
                // Where the content sits after the command; a close or a move that changes nothing
                // names where it sat.
                let placed = |receipt: Receipt,
                              context: &WorkbenchTerminalContextId,
                              tab: &WorkbenchTabId,
                              panel: &WorkbenchPanelId| {
                    receipt
                        .id("contentId", content_id.as_str())
                        .id("terminalContextId", context.as_str())
                        .id("tabId", tab.as_str())
                        .id("panelId", panel.as_str())
                };
                let request =
                    WorkbenchAreaCommandRequest::try_from(command).map_err(|_| internal())?;
                let answer =
                    client.submit_workbench_area_command_with_wake(request, deadline, wake);
                area_receipt(answer, &resolved.action, |commit| {
                    match commit {
                        WorkbenchAreaCommandCommit::ContentMoved {
                            revision,
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        } => Ok(placed(
                            receipt(&resolved, action, "committed").revision(revision),
                            &terminal_context_id,
                            &tab_id,
                            &panel_id,
                        )),
                        WorkbenchAreaCommandCommit::Unchanged { revision } => Ok(placed(
                            receipt(&resolved, action, "unchanged").revision(revision),
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        )),
                        WorkbenchAreaCommandCommit::ContentCloseAccepted {
                            close_request_id,
                            accepted_revision,
                        } => Ok(placed(
                            receipt(&resolved, action, "accepted")
                                .accepted(close_request_id.as_str(), accepted_revision),
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        )),
                        WorkbenchAreaCommandCommit::ContentClosed { revision } => Ok(placed(
                            receipt(&resolved, action, "committed").revision(revision),
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        )),
                        // The exchange admits only an outcome that answers the command.
                        WorkbenchAreaCommandCommit::AreaMerged { .. }
                        | WorkbenchAreaCommandCommit::TabRelocated { .. }
                        | WorkbenchAreaCommandCommit::AreaRelocated { .. }
                        | WorkbenchAreaCommandCommit::SplitRatioConfigured { .. }
                        | WorkbenchAreaCommandCommit::PageOpened { .. }
                        | WorkbenchAreaCommandCommit::ProcessesUpdated { .. } => Err(internal()),
                    }
                })
            }
            WorkbenchAction::ProcessesContentOpen { .. } => {
                let request =
                    WorkbenchAreaCommandRequest::try_from(command).map_err(|_| internal())?;
                let answer =
                    client.submit_workbench_area_command_with_wake(request, deadline, wake);
                area_receipt(answer, &resolved.action, |commit| {
                    let WorkbenchAreaCommandCommit::PageOpened {
                        revision,
                        content_id,
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        existing,
                    } = commit
                    else {
                        return Err(internal());
                    };
                    let outcome = if existing { "existing" } else { "committed" };
                    Ok(receipt(&resolved, "processes.open", outcome)
                        .revision(revision)
                        .id("contentId", content_id.as_str())
                        .id("terminalContextId", terminal_context_id.as_str())
                        .id("tabId", tab_id.as_str())
                        .id("panelId", panel_id.as_str()))
                })
            }
            WorkbenchAction::WebContentOpen { .. }
            | WorkbenchAction::WebContentSetMachine { .. }
            | WorkbenchAction::WebContentSetProfile { .. } => {
                let action = match &resolved.action {
                    WorkbenchAction::WebContentOpen { .. } => "browser.open",
                    WorkbenchAction::WebContentSetMachine { .. } => "browser.set-machine",
                    _ => "browser.set-profile",
                };
                let request =
                    WorkbenchWebCommandRequest::try_from(command).map_err(|_| internal())?;
                match client.submit_workbench_web_command_with_wake(request, deadline, wake) {
                    WorkbenchWebCommandSubmission::Committed(commit) => match commit {
                        WorkbenchWebCommandCommit::WebContentOpened {
                            revision,
                            content_id,
                            terminal_context_id,
                            tab_id,
                            panel_id,
                            placed,
                            fallback,
                        } => Ok(Receipt {
                            web_placement: Some((placed, fallback)),
                            ..receipt(&resolved, action, "committed")
                                .revision(revision)
                                .id("contentId", content_id.as_str())
                                .id("terminalContextId", terminal_context_id.as_str())
                                .id("tabId", tab_id.as_str())
                                .id("panelId", panel_id.as_str())
                        }),
                        WorkbenchWebCommandCommit::WebContentExisting {
                            revision,
                            content_id,
                            terminal_context_id,
                            tab_id,
                            panel_id,
                        } => Ok(receipt(&resolved, action, "existing")
                            .revision(revision)
                            .id("contentId", content_id.as_str())
                            .id("terminalContextId", terminal_context_id.as_str())
                            .id("tabId", tab_id.as_str())
                            .id("panelId", panel_id.as_str())),
                        WorkbenchWebCommandCommit::WebContentUpdated { revision } => {
                            Ok(receipt(&resolved, action, "committed").revision(revision))
                        }
                        WorkbenchWebCommandCommit::Unchanged { revision } => {
                            Ok(receipt(&resolved, action, "unchanged").revision(revision))
                        }
                        // The exchange admits only an outcome that answers the command.
                        WorkbenchWebCommandCommit::BrowserProfileCreated { .. }
                        | WorkbenchWebCommandCommit::BrowserProfileDeleting { .. } => {
                            Err(internal())
                        }
                    },
                    WorkbenchWebCommandSubmission::DefinitePrecommit(precommit) => {
                        Err(precommit_failure(precommit.into(), &resolved.action))
                    }
                    WorkbenchWebCommandSubmission::DefinitelyNotSubmitted(reason) => {
                        Err(not_submitted_failure(reason.into()))
                    }
                    WorkbenchWebCommandSubmission::OutcomeUnknown { request_id, reason } => {
                        Err(unknown_failure(request_id, reason.reason()))
                    }
                }
            }
            // Swap is a declared canonical-plus-focus workflow, never an ordinary mutation.
            WorkbenchAction::PanelSwap { .. }
            | WorkbenchAction::TabsConfigure { .. }
            | WorkbenchAction::NavigationConfigure { .. }
            | WorkbenchAction::PanelRestoreTerminal { .. }
            | WorkbenchAction::TabCreateLayout { .. }
            | WorkbenchAction::WorkspaceReplaceLayout { .. }
            | WorkbenchAction::TabCloseIfIdle { .. }
            | WorkbenchAction::PanelCloseIfIdle { .. }
            | WorkbenchAction::WorkspaceCloseIfIdle { .. }
            | WorkbenchAction::ProjectDissolveIfIdle { .. }
            // A change of machine was submitted above.
            | WorkbenchAction::WorkspaceSetMachine { .. }
            | WorkbenchAction::PanelSetMachine { .. }
            | WorkbenchAction::PanelSetMachineIfIdle { .. }
            // No other command of this binary resolves to an Area command.
            | WorkbenchAction::ContentCloseIfIdle { .. }
            | WorkbenchAction::AreaMerge { .. }
            | WorkbenchAction::TabRelocate { .. }
            | WorkbenchAction::AreaRelocate { .. }
            | WorkbenchAction::AreaSplitRatioSet { .. }
            | WorkbenchAction::FileContentOpen { .. }
            | WorkbenchAction::FileContentUpdate { .. }
            | WorkbenchAction::ProcessesContentUpdate { .. }
            | WorkbenchAction::UsageContentOpen { .. }
            // Nor to a page's own update or a browser profile command.
            | WorkbenchAction::WebContentUpdate { .. }
            | WorkbenchAction::BrowserProfileCreate { .. }
            | WorkbenchAction::BrowserProfileDelete { .. }
            | WorkbenchAction::BrowserProfileDeleteComplete { .. }
            // Nor to a draft of an Agent's start.
            | WorkbenchAction::PanelUpdateAgentDraft { .. }
            | WorkbenchAction::PanelStartAgentDraft { .. } => {
                Err(Failure::new(FailureKind::InternalFailure))
            }
        }
    }

    /// The receipt `committed` reads from the commit of an Area command, or why it has none.
    fn area_receipt(
        answer: WorkbenchAreaCommandSubmission,
        action: &WorkbenchAction,
        committed: impl FnOnce(WorkbenchAreaCommandCommit) -> Result<Receipt, Failure>,
    ) -> Result<Receipt, Failure> {
        match answer {
            WorkbenchAreaCommandSubmission::Committed(commit) => committed(commit),
            WorkbenchAreaCommandSubmission::DefinitePrecommit(precommit) => {
                Err(precommit_failure(precommit.into(), action))
            }
            WorkbenchAreaCommandSubmission::DefinitelyNotSubmitted(reason) => {
                Err(not_submitted_failure(reason.into()))
            }
            WorkbenchAreaCommandSubmission::OutcomeUnknown { request_id, reason } => {
                Err(unknown_failure(request_id, reason.reason()))
            }
        }
    }

    /// The receipt of a new or retained terminal of a Panel, or the Server's definite refusal.
    fn terminal_creation_receipt(
        resolved: &Resolved,
        outcome: WorkbenchCommandOutcome,
    ) -> Result<Receipt, Failure> {
        let (revision, context, tab, panel, presentation, terminal) = match outcome {
            WorkbenchCommandOutcome::PanelTerminalPending {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
            } => (
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
                TerminalFact {
                    outcome: "pending",
                    reason: None,
                    geometry: None,
                },
            ),
            WorkbenchCommandOutcome::PanelTerminalCreated {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
                terminal_outcome,
            } => (
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                presentation_id,
                terminal_fact(&terminal_outcome),
            ),
            WorkbenchCommandOutcome::Rejected { revision, reason } => {
                return Err(precommit_failure(
                    Precommit::Rejected { revision, reason },
                    &resolved.action,
                ));
            }
            WorkbenchCommandOutcome::Denied {} => {
                return Err(precommit_failure(Precommit::Denied, &resolved.action));
            }
            WorkbenchCommandOutcome::Unavailable { reason } => {
                return Err(precommit_failure(
                    Precommit::Unavailable { reason },
                    &resolved.action,
                ));
            }
            WorkbenchCommandOutcome::LaunchProfileUnavailable {} => {
                return Err(precommit_failure(
                    Precommit::ProfileUnavailable,
                    &resolved.action,
                ));
            }
            WorkbenchCommandOutcome::LaunchProfileAmbiguous { candidate_ids } => {
                return Err(precommit_failure(
                    Precommit::ProfileAmbiguous { candidate_ids },
                    &resolved.action,
                ));
            }
            // The receipt admission accepts only this command's outcomes; any other cannot
            // confirm the new terminal.
            _ => return Err(Failure::new(FailureKind::ProtocolInvalid)),
        };
        Ok(receipt(resolved, "panel.create-terminal", "committed")
            .revision(revision)
            .id("terminalContextId", context.as_str())
            .id("tabId", tab.as_str())
            .id("panelId", panel.as_str())
            .id("presentationId", presentation.as_str())
            .terminal(terminal))
    }

    fn resolved_project_id(action: &WorkbenchAction) -> Option<&str> {
        match action {
            WorkbenchAction::WorkspaceCreate { project_id, .. } => {
                project_id.as_ref().map(WorkbenchProjectId::as_str)
            }
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => None,
        }
    }

    fn resolved_workspace_id(action: &WorkbenchAction) -> &str {
        match action {
            WorkbenchAction::WorkspacePrimaryDirectoryAccept { workspace_id, .. } => {
                workspace_id.as_str()
            }
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => "",
        }
    }

    /// The literal `--path` value the request carried: echoed for correlation
    /// only, never canonicalized or probed by the CLI.
    fn resolved_path(action: &WorkbenchAction) -> &str {
        match action {
            WorkbenchAction::WorkspacePrimaryDirectoryAccept { path, .. } => path.as_str(),
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => "",
        }
    }

    fn resolved_label(action: &WorkbenchAction) -> &str {
        match action {
            WorkbenchAction::ProjectCreate { label, .. }
            | WorkbenchAction::ProjectRename { label, .. }
            | WorkbenchAction::WorkspaceLaunch { label, .. }
            | WorkbenchAction::WorkspaceCreate { label, .. }
            | WorkbenchAction::WorkspaceRename { label, .. }
            | WorkbenchAction::TabCreate { label, .. }
            | WorkbenchAction::TabRename { label, .. }
            | WorkbenchAction::PanelSplit { label, .. } => label.as_str(),
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => "",
        }
    }

    fn receipt(resolved: &Resolved, action: &'static str, outcome: &'static str) -> Receipt {
        Receipt {
            session_id: resolved.session_id.as_str().to_owned(),
            request_id: resolved.request_id.as_str().to_owned(),
            base_revision: resolved.expected_revision,
            schema_id: MUTATION_RESULT_ID,
            action,
            outcome,
            revision: None,
            accepted_revision: None,
            close_request_id: None,
            ids: Vec::new(),
            direction: None,
            insert_index: None,
            workspace_insert_index: None,
            workspace_order: None,
            workspace_sources: None,
            panel_transfer: None,
            label: None,
            custom_label: None,
            path: None,
            terminal: None,
            catalog_revision: None,
            name: None,
            closing: None,
            machine_name: None,
            web_placement: None,
        }
    }

    /// A command that provably never reached the wire: an encoding or session
    /// defect is internal, a transport refusal before handoff is a clean
    /// transport-loss with no applied effect.
    fn not_submitted_failure(reason: NotSubmitted) -> Failure {
        match reason {
            NotSubmitted::ConnectionUnavailable | NotSubmitted::RequestEncoding => {
                Failure::new(FailureKind::InternalFailure)
            }
            NotSubmitted::Request => {
                Failure::new(FailureKind::TransportLoss).details(stage_details("command"))
            }
        }
    }

    /// A definite pre-commit answer the Server typed itself. The typed
    /// profile-resolution settlements project the selector the action
    /// carried — under the launch-profile failure envelope, since the
    /// generic failure schema's resource and candidate grammars are closed
    /// without it.
    fn precommit_failure(precommit: Precommit, action: &WorkbenchAction) -> Failure {
        match precommit {
            Precommit::Rejected { revision, reason } => {
                let failure = Failure::new(FailureKind::Rejected).details(Map::from_iter([
                    ("stage".to_owned(), json!("command")),
                    ("reason".to_owned(), json!(rejection_reason(reason))),
                    ("revision".to_owned(), json!(revision)),
                ]));
                // The Server checks the base revision before anything else, so this refusal
                // applied nothing and a fresh snapshot may resolve the same command again.
                match reason {
                    WorkbenchRejectionReason::RevisionMismatch => failure.mark_stale_view(),
                    WorkbenchRejectionReason::ResourceLimit if action.adds_split() => {
                        failure.split_limit()
                    }
                    _ => failure,
                }
            }
            Precommit::Denied => Failure::new(FailureKind::Denied),
            Precommit::Unavailable { reason } => Failure::new(FailureKind::ServiceUnavailable)
                .details(stage_reason_details("command", unavailable_reason(reason))),
            Precommit::ProfileUnavailable => profile_unavailable_failure(action),
            Precommit::ProfileAmbiguous { candidate_ids } => {
                profile_ambiguous_failure(action, &candidate_ids)
            }
        }
    }

    /// The selector the action carried — `tab create`/`panel split` only
    /// admit one when `--profile` was selected; `launch-profile delete`
    /// always has one.
    fn resolved_profile_selector(action: &WorkbenchAction) -> &str {
        match action {
            WorkbenchAction::WorkspaceLaunch {
                profile: Some(selector),
                ..
            }
            | WorkbenchAction::TabCreate {
                profile: Some(selector),
                ..
            }
            | WorkbenchAction::PanelSplit {
                profile: Some(selector),
                ..
            } => selector.as_str(),
            WorkbenchAction::LaunchProfileDelete { selector } => selector.as_str(),
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => "",
        }
    }

    /// The name a `launch-profile create` carried — echoed on the committed
    /// receipt exactly as the catalog stored it.
    fn resolved_profile_name(action: &WorkbenchAction) -> &str {
        match action {
            WorkbenchAction::LaunchProfileCreate { name, .. } => name.as_str(),
            // Only actions carrying this operand expose it to the CLI result projection.
            _ => "",
        }
    }

    /// The Server resolved the selector to nothing: the launch-profile
    /// family's `not-found` — no candidates, just the resource and the
    /// selector it refused.
    fn profile_unavailable_failure(action: &WorkbenchAction) -> Failure {
        launch_profile_not_found(resolved_profile_selector(action))
    }

    /// The selector's name cardinality exceeded one: the family's
    /// `ambiguous` — the bounded same-resolution candidate ids plus the true
    /// total, capped like every other ambiguity list.
    fn profile_ambiguous_failure(
        action: &WorkbenchAction,
        candidate_ids: &[LaunchProfileId],
    ) -> Failure {
        launch_profile_ambiguous(resolved_profile_selector(action), candidate_ids)
    }

    /// Any post-submission outcome the transport could not settle: the
    /// command's effect is undetermined, the session is already retired, and
    /// the request identity is reported so operators can investigate. The CLI
    /// never replays it.
    fn unknown_failure(request_id: WorkbenchRequestId, reason: &'static str) -> Failure {
        Failure::new(FailureKind::OutcomeUnknown).details(Map::from_iter([
            ("stage".to_owned(), json!("command")),
            ("requestId".to_owned(), json!(request_id.as_str())),
            ("reason".to_owned(), json!(reason)),
        ]))
    }

    fn rejection_reason(reason: WorkbenchRejectionReason) -> &'static str {
        match reason {
            WorkbenchRejectionReason::InvalidNavigationConfiguration => {
                "invalid-navigation-configuration"
            }

            WorkbenchRejectionReason::SessionMismatch => "session-mismatch",
            WorkbenchRejectionReason::RevisionMismatch => "revision-mismatch",
            WorkbenchRejectionReason::ProjectUnavailable => "project-unavailable",
            WorkbenchRejectionReason::WorkspaceUnavailable => "workspace-unavailable",
            WorkbenchRejectionReason::WorkspaceGroupCloseRequired => {
                "workspace-group-close-required"
            }
            WorkbenchRejectionReason::WorkspaceDirectoryUnavailable => {
                "workspace-directory-unavailable"
            }
            WorkbenchRejectionReason::WorkspaceDirectoryConflict => "workspace-directory-conflict",
            WorkbenchRejectionReason::TerminalContextUnavailable => "terminal-context-unavailable",
            WorkbenchRejectionReason::TabUnavailable => "tab-unavailable",
            WorkbenchRejectionReason::TabGroupUnavailable => "tab-group-unavailable",
            WorkbenchRejectionReason::TabMoveIndexOutOfBounds => "tab-move-index-out-of-bounds",
            WorkbenchRejectionReason::TabMoveOrderConflict => "tab-move-order-conflict",
            WorkbenchRejectionReason::WorkspaceMoveIndexOutOfBounds => {
                "workspace-move-index-out-of-bounds"
            }
            WorkbenchRejectionReason::WorkspaceMoveTargetInBlock => {
                "workspace-move-target-in-block"
            }
            WorkbenchRejectionReason::PanelUnavailable => "panel-unavailable",
            WorkbenchRejectionReason::SplitUnavailable => "split-unavailable",
            WorkbenchRejectionReason::SameTab => "same-tab",
            WorkbenchRejectionReason::ResourceLimit => "resource-limit",
            WorkbenchRejectionReason::IdentityExhausted => "identity-exhausted",
            WorkbenchRejectionReason::RevisionExhausted => "revision-exhausted",
            WorkbenchRejectionReason::RequestIdentityConflict => "request-identity-conflict",
            WorkbenchRejectionReason::ConfirmationRequired => "confirmation-required",
            WorkbenchRejectionReason::LaunchRequestTooLarge => "launch-request-too-large",
            WorkbenchRejectionReason::ContentUnavailable => "content-unavailable",
            WorkbenchRejectionReason::AreaUnavailable => "area-unavailable",
            WorkbenchRejectionReason::ContentUnsaved => "content-unsaved",
            WorkbenchRejectionReason::LastDockedArea => "last-docked-area",
            WorkbenchRejectionReason::PageUnsaved => "page-unsaved",
            WorkbenchRejectionReason::ProfileUnavailable => "profile-unavailable",
            WorkbenchRejectionReason::ProfileInUse => "profile-in-use",
            WorkbenchRejectionReason::ProfileNameTaken => "profile-name-taken",
            WorkbenchRejectionReason::UrlInvalid => "url-invalid",
            WorkbenchRejectionReason::AgentPagesDisabled => "agent-pages-disabled",
        }
    }

    fn unavailable_reason(reason: WorkbenchCommandUnavailableReason) -> &'static str {
        match reason {
            WorkbenchCommandUnavailableReason::RequestLedgerFull => "request-ledger-full",
            WorkbenchCommandUnavailableReason::NoCompatibleWorker => "no-compatible-worker",
            WorkbenchCommandUnavailableReason::TerminalBusy => "terminal-busy",
            WorkbenchCommandUnavailableReason::TerminalRuntimeUnavailable => {
                "terminal-runtime-unavailable"
            }
            WorkbenchCommandUnavailableReason::ServerBusy => "server-busy",
            WorkbenchCommandUnavailableReason::TerminalLimitReached => "terminal-limit-reached",
            WorkbenchCommandUnavailableReason::MachineDisconnected => "machine-disconnected",
            WorkbenchCommandUnavailableReason::ServiceUnavailable => "service-unavailable",
            // The CLI's closed failure vocabulary keeps one directory reason; the Server's named
            // causes reach interactive Clients, which show them beside the typed path.
            WorkbenchCommandUnavailableReason::DirectoryUnavailable
            | WorkbenchCommandUnavailableReason::DirectoryMissing
            | WorkbenchCommandUnavailableReason::NotADirectory
            | WorkbenchCommandUnavailableReason::DirectoryInaccessible => "directory-unavailable",
        }
    }

    fn tab_direction(direction: WorkbenchTabMoveDirection) -> &'static str {
        match direction {
            WorkbenchTabMoveDirection::Previous => "previous",
            WorkbenchTabMoveDirection::Next => "next",
            WorkbenchTabMoveDirection::First => "first",
            WorkbenchTabMoveDirection::Last => "last",
        }
    }

    fn panel_direction(direction: WorkbenchPanelSplitDirection) -> &'static str {
        match direction {
            WorkbenchPanelSplitDirection::Above => "above",
            WorkbenchPanelSplitDirection::Below => "below",
            WorkbenchPanelSplitDirection::Left => "left",
            WorkbenchPanelSplitDirection::Right => "right",
        }
    }

    fn terminal_fact(outcome: &WorkbenchTerminalOutcome) -> TerminalFact {
        match outcome {
            WorkbenchTerminalOutcome::Started { geometry } => TerminalFact {
                outcome: "started",
                reason: None,
                geometry: Some(*geometry),
            },
            WorkbenchTerminalOutcome::Unavailable { reason } => TerminalFact {
                outcome: "unavailable",
                reason: Some(match reason {
                    WorkbenchTerminalUnavailableReason::TerminalRuntimeUnavailable => {
                        "terminal-runtime-unavailable"
                    }
                    WorkbenchTerminalUnavailableReason::ServerBusy => "server-busy",
                }),
                geometry: None,
            },
            WorkbenchTerminalOutcome::Failed { reason } => TerminalFact {
                outcome: "failed",
                reason: Some(match reason {
                    WorkbenchTerminalFailureReason::TerminalCreateFailed => {
                        "terminal-create-failed"
                    }
                }),
                geometry: None,
            },
            WorkbenchTerminalOutcome::OutcomeUnknown {} => TerminalFact {
                outcome: "unknown",
                reason: None,
                geometry: None,
            },
            // No command of this binary creates a draft, which holds no terminal.
            WorkbenchTerminalOutcome::Held {} => TerminalFact {
                outcome: "held",
                reason: None,
                geometry: None,
            },
        }
    }

    pub(in crate::cli) fn success_output(
        receipt: &Receipt,
        format: OutputFormat,
        locale: Locale,
    ) -> Output {
        let source = receipt.source();
        let too_large = || {
            failure_output(
                Failure::new(FailureKind::OutputTooLarge)
                    .details(Map::from_iter([(
                        "limitBytes".to_owned(),
                        json!(output::LIMIT),
                    )]))
                    .source(source),
                Some(format),
                locale,
            )
        };
        match format {
            OutputFormat::Json => match output::encode_document(&receipt.document()) {
                Ok(stdout) => Output {
                    status: 0,
                    stdout,
                    stderr: String::new(),
                    finalization: None,
                },
                Err(output::TooLarge) => too_large(),
            },
            OutputFormat::Text => match output::render_text(|out| receipt.render(out, locale)) {
                Ok(stdout) => Output {
                    status: 0,
                    stdout,
                    stderr: String::new(),
                    finalization: None,
                },
                Err(output::TooLarge) => too_large(),
            },
        }
    }

    #[cfg(test)]
    mod tests;
}
