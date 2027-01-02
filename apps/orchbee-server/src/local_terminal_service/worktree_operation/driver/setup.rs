//! One Session setting for the main checkout, shared by all its linked worktrees. The setup
//! shell runs under the regular Tab owner, never in the Git job or the Agent's input stream.

use super::{Driver, creation::Member, identity};
use crate::local_terminal_service::{configured_commands, create_reference, lease_expiry};
use crate::localization::Locale;
use crate::terminal_coordinator::CreateInputs;
use orchbee_local_runtime::WorktreeRepository;
use orchbee_workbench_protocol::{
    LaunchOptions, ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchLabel, WorkbenchTerminalOutcome, WorktreeIntent, WorktreeWorkspaceDisposition,
    repository_name,
};

impl Driver<'_> {
    /// Starts each repository's own set-up in the worktrees this create made.
    pub(super) fn start_setup(&self) {
        let Some(creation) = &self.creation else {
            return;
        };
        for member in creation.members.iter().filter(|member| member.made) {
            let Some(line) = member
                .settings
                .as_ref()
                .and_then(WorktreeRepository::setup_line)
            else {
                continue;
            };
            if self.launch_setup(member, &line).is_none() {
                // The terminal carries any program output. Never put a command or path in diagnostics.
                eprintln!(
                    "orchbee-server diagnostic component=worktree operation=setup stage=launch cause=unconfirmed"
                );
            }
        }
    }

    /// Recheck the exact checkout and local Worker under the same gates that admit the Tab.
    /// Once admitted, a missing reply can never cause a second launch.
    fn launch_setup(&self, member: &Member, line: &str) -> Option<()> {
        let WorktreeIntent::Create { geometry, .. } = &self.plan.intent else {
            return None;
        };
        let WorktreeWorkspaceDisposition::Open { workspace_id } = &self.plan.progress.workspace
        else {
            return None;
        };
        let checkout = member.checkout.as_ref()?;
        if !member
            .settings
            .as_ref()?
            .settings
            .names(checkout.repository_root.as_str())
        {
            return None;
        }
        let preference = self
            .service
            .configuration
            .with_settings(|settings| settings.values.locale)?;
        let locale = Locale::configured(
            preference,
            |key| std::env::var_os(key),
            orchbee_local_runtime::read_windows_display_language,
        );
        let label = if self.is_together() {
            format!(
                "{} · {}",
                locale.worktree_setup(),
                repository_name(&checkout.repository_root)
            )
        } else {
            locale.worktree_setup().to_owned()
        };
        // A name too long for a Tab leaves the plain one.
        let label = WorkbenchLabel::parse(&label)
            .or_else(|_| WorkbenchLabel::parse(locale.worktree_setup()))
            .ok()?;
        let launch = configured_commands::launch(line, &[]).ok()?;
        let request_id = identity().ok()?;
        let candidate = create_reference();
        let expiry = lease_expiry();
        let capture = self.service.launch_capture();
        let (prepared, handle) = {
            let workers = self.service.workers.lock().ok()?;
            let handle = workers.request_handle()?;
            let mut coordinator = self.service.coordinator.lock().ok()?;
            self.check().ok()?;
            let authority = coordinator.worktree_authority()?;
            if !self.matches_worker(&handle)
                || !authority.worktree_workspace_available(workspace_id)
                || !authority
                    .worktree_checkouts(workspace_id)
                    .contains(checkout)
            {
                return None;
            }
            let workspace = authority.snapshot().navigation.workspace(workspace_id)?;
            let command = WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: authority.session_id().clone(),
                expected_revision: authority.snapshot().revision,
                action: WorkbenchAction::TabCreate {
                    placement: None,
                    automatic_label: false,
                    terminal_context_id: workspace.terminal_context_id.clone(),
                    label,
                    geometry: *geometry,
                    launch: Some(launch),
                    profile: None,
                    options: Box::new(LaunchOptions {
                        cwd: Some(checkout.path.with_native_separators()),
                        ..LaunchOptions::default()
                    }),
                },
            };
            let inputs = CreateInputs::admitted_by(candidate, expiry, Some(&handle), capture);
            (
                coordinator.prepare_terminal_tab_create(command, inputs, None),
                handle,
            )
        };
        let result = self
            .service
            .dispatch_terminal_tab_create(prepared, Some(handle))
            .ok()?;
        matches!(
            result.outcome,
            WorkbenchCommandOutcome::TabCreated {
                terminal_outcome: WorkbenchTerminalOutcome::Started { .. },
                ..
            }
        )
        .then_some(())
    }
}
