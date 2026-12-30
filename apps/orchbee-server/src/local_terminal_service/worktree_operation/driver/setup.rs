//! One Session setting for the main checkout, shared by all its linked worktrees. The setup
//! shell runs under the regular Tab owner, never in the Git job or the Agent's input stream.

use super::{Driver, LocalTerminalService, identity};
use crate::local_terminal_service::{configured_commands, create_reference, lease_expiry};
use crate::localization::Locale;
use crate::terminal_coordinator::CreateInputs;
use orchbee_local_runtime::WorktreeRepository;
use orchbee_workbench_protocol::{
    LaunchOptions, ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchTerminalOutcome, WorktreeCheckoutFacts,
    WorktreeIntent, WorktreeWorkspaceDisposition, same_directory_spelling,
};

pub(super) struct Repository {
    pub(super) defaults: WorktreeRepository,
    common: WorkbenchDirectoryPath,
    locale: Locale,
}

pub(super) fn repository(
    service: &LocalTerminalService,
    source: &WorktreeCheckoutFacts,
) -> Option<Repository> {
    let (defaults, preference) = service.configuration.with_settings(|settings| {
        let defaults = settings
            .worktree_repositories
            .iter()
            .find(|entry| same_directory_spelling(entry.root(), source.repository_root.as_str()))?;
        Some((defaults.clone(), settings.values.locale))
    })??;
    Some(Repository {
        defaults,
        common: source.common_directory.clone(),
        locale: Locale::configured(
            preference,
            |key| std::env::var_os(key),
            orchbee_local_runtime::read_windows_display_language,
        ),
    })
}

impl Driver<'_> {
    pub(super) fn start_setup(&self) {
        let Some(repository) = &self.repository else {
            return;
        };
        let Some(line) = repository.defaults.setup_line() else {
            return;
        };
        if self.launch_setup(repository, &line).is_none() {
            // The terminal carries any program output. Never put a command or path in diagnostics.
            eprintln!(
                "orchbee-server diagnostic component=worktree operation=setup stage=launch cause=unconfirmed"
            );
        }
    }

    /// Recheck the exact checkout and local Worker under the same gates that admit the Tab.
    /// Once admitted, a missing reply can never cause a second launch.
    fn launch_setup(&self, repository: &Repository, line: &str) -> Option<()> {
        let WorktreeIntent::Create { geometry, .. } = &self.plan.intent else {
            return None;
        };
        let WorktreeWorkspaceDisposition::Open { workspace_id } = &self.plan.progress.workspace
        else {
            return None;
        };
        let checkout = self.plan.progress.checkout.as_ref()?;
        if checkout.common_directory != repository.common
            || !same_directory_spelling(
                repository.defaults.root(),
                checkout.repository_root.as_str(),
            )
        {
            return None;
        }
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
                || authority.worktree_checkout(workspace_id).as_ref() != Some(checkout)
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
                    label: WorkbenchLabel::parse(repository.locale.worktree_setup()).ok()?,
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
