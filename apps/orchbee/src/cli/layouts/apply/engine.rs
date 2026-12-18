//! Compose membership and launch owners under exact snapshots and one recovery budget.
mod closing;
mod view;
mod workspace;
use super::{
    error, exchange, launch, ownership,
    receipt::{Change, Receipt},
    targeting::Destination,
};
use crate::{
    cli::{
        Failure, FailureKind,
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        layouts::{export, template, workflow},
        mutation, query, stale_retry,
    },
    invocation::{ClientLayoutTarget, LayoutExportCommand, LayoutExportScope, Target},
    local_client::LocalClient,
};
use orchbee_client_server_protocol::{
    TerminalId, TerminalLaunchReadOutcome, TerminalLaunchReadRequest, TerminalLaunchState,
};
use orchbee_workbench_protocol::{
    ClientSplitIdentity, ClientViewRecord, Snapshot, Tab, TerminalPresentationId, WorkbenchAction,
    WorkbenchCommandOutcome, WorkbenchDirectoryPath, WorkbenchPanelId,
    WorkbenchPanelTerminalTarget, WorkbenchRevision, WorkbenchTerminalContextId,
    WorkbenchTerminalGeometry, WorkbenchTerminalOutcome,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// The terminals one Tab starts, by Panel and place; none where a member stays empty.
pub(super) type Launches = Vec<Vec<Option<launch::Prepared>>>;

pub(super) struct Engine<'a> {
    timeout_ms: u32,
    plans: &'a [template::Plan],
    /// What each of `plans` starts.
    prepared: Vec<Launches>,
    destination: Destination<'a>,
    client: LocalClient,
    snapshot: Snapshot,
    selected: Option<ClientViewRecord>,
    default_directory: Option<WorkbenchDirectoryPath>,
    /// The Tab of each of `plans`, once created as planned.
    owned: Vec<Owned>,
    /// How many reads took into the owned or replaced copies what the Session records on its own: a
    /// launch failure, the view a window names for a file, or the address and title of a page.
    recorded: u32,
    deadline: Instant,
    total_deadline: Instant,
    signals: &'a mut ArmedSignals,
    receipt: &'a mut Receipt,
}

/// A Tab the workflow created: its exact copy as last read, and its Panels and splits by the
/// indexes of its plan.
struct Owned {
    context: WorkbenchTerminalContextId,
    tab: Tab,
    panels: Vec<WorkbenchPanelId>,
    splits: Vec<ClientSplitIdentity>,
}

impl Owned {
    /// Takes `tab` as the workflow's own while it is exactly what `plan` creates.
    fn prove(
        plan: &template::Plan,
        context: &WorkbenchTerminalContextId,
        tab: &Tab,
    ) -> Result<Self, Failure> {
        let (panels, splits) = ownership::materialized(plan, &tab.root)?;
        Ok(Self {
            context: context.clone(),
            tab: tab.clone(),
            panels,
            splits,
        })
    }
}

impl<'a> Engine<'a> {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn new(
        timeout_ms: u32,
        plans: &'a [template::Plan],
        prepared: Vec<Launches>,
        destination: Destination<'a>,
        client: LocalClient,
        snapshot: Snapshot,
        selected: Option<ClientViewRecord>,
        deadline: Instant,
        total_deadline: Instant,
        signals: &'a mut ArmedSignals,
        receipt: &'a mut Receipt,
    ) -> Self {
        Self {
            timeout_ms,
            plans,
            prepared,
            destination,
            client,
            snapshot,
            selected,
            default_directory: None,
            owned: vec![],
            recorded: 0,
            deadline,
            total_deadline,
            signals,
            receipt,
        }
    }
    fn check(&mut self) -> Result<(), Failure> {
        self.signals.check_before(self.deadline)
    }
    fn refresh(&mut self, minimum: WorkbenchRevision) -> Result<(), Failure> {
        self.snapshot = query::refresh_snapshot(
            &mut self.client,
            &self.snapshot.session_id,
            minimum,
            self.deadline,
            self.signals,
        )?;
        self.fence()
    }
    /// Compares only the replaced Tab and the workflow's own: whatever else the Session changes
    /// never stops the workflow.
    fn fence(&mut self) -> Result<(), Failure> {
        let mut recorded = false;
        if let Destination::Tab(tab) = &mut self.destination
            && let Some(old) = &mut tab.old
        {
            let fresh = ownership::unchanged(&self.snapshot, &tab.context, old)?;
            recorded |= &fresh != old;
            *old = fresh;
        }
        for owned in &mut self.owned {
            let fresh = ownership::unchanged_owned(&self.snapshot, &owned.context, &owned.tab)?;
            recorded |= fresh != owned.tab;
            owned.tab = fresh;
        }
        if recorded {
            self.recorded = self.recorded.wrapping_add(1);
        }
        Ok(())
    }
    /// Whether to go on after the Session outran a step that applied nothing, given the count of
    /// `recorded` reads before the fresh one: always when that read took what the workflow's own
    /// Tabs recorded, which windows and pages keep doing while a layout loads, and otherwise at
    /// most `stale_retry::RETRIES` times in one step.
    fn outrun(&self, recorded: u32, retries: &mut u8) -> bool {
        if self.recorded != recorded {
            return true;
        }
        *retries += 1;
        *retries <= stale_retry::RETRIES
    }
    /// Takes the step `phase` through `send` at the current revision, and again at a fresh one each
    /// time the Server refuses it only because the Session moved on, which applied nothing.
    fn step<T>(
        &mut self,
        phase: &'static str,
        mut send: impl FnMut(&mut Self) -> Result<T, Failure>,
    ) -> Result<T, Failure> {
        self.receipt.stage = phase;
        let mut retries = 0;
        let mut refused = None;
        loop {
            self.check()?;
            let recorded = self.recorded;
            self.refresh(self.snapshot.revision)?;
            if let Some(failure) = refused.take()
                && !self.outrun(recorded, &mut retries)
            {
                return Err(failure);
            }
            match send(self) {
                Err(failure) if stale_retry::stale(&failure) => refused = Some(failure),
                result => return result,
            }
        }
    }
    /// Sends `action` as the step `phase`.
    fn submit(
        &mut self,
        phase: &'static str,
        action: WorkbenchAction,
    ) -> Result<mutation::Receipt, Failure> {
        self.step(phase, |engine| {
            let result = mutation::submit_action(
                &mut engine.client,
                &engine.snapshot,
                action.clone(),
                engine.deadline,
                engine.signals.poll_fd(),
            );
            match &result {
                Ok(receipt) => engine.receipt.record(phase, receipt.document()),
                Err(failure) => engine.receipt.record(phase, failure.document()),
            }
            result
        })
    }
    fn directory(
        &mut self,
        panel: &WorkbenchPanelId,
        member: usize,
    ) -> Result<Option<WorkbenchDirectoryPath>, Failure> {
        let presentation = self
            .snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .find_map(|tab| ownership::member(&tab.root, panel, member))
            .ok_or_else(ownership::changed)?;
        let Some(binding) = &presentation.binding else {
            return Ok(None);
        };
        let target = Target::Id(binding.terminal_id.to_string());
        let result = query::read_terminal_processes_cancellable(
            &mut self.client,
            self.deadline,
            &self.snapshot,
            &target,
            self.signals.poll_fd(),
        );
        self.check()?;
        match result {
            Ok((_, sample)) => Ok(sample
                .info
                .processes
                .iter()
                .find(|process| process.pid == sample.info.root_pid)
                .and_then(|process| process.current_directory.as_ref())
                .filter(|path| std::path::Path::new(path).is_absolute())
                .and_then(|path| WorkbenchDirectoryPath::parse(path).ok())),
            // A terminal that ended, or never started, has none to pass on.
            Err(failure)
                if matches!(
                    failure.kind,
                    FailureKind::ServiceUnavailable | FailureKind::Rejected | FailureKind::NotFound
                ) =>
            {
                Ok(None)
            }
            Err(failure) => Err(failure),
        }
    }
    /// Reads the directory the new Tab's first Panel starts in when the layout names none. A
    /// Workspace's new Tabs start in the Workspace's own.
    pub(super) fn prepare_directory(&mut self) -> Result<(), Failure> {
        let Destination::Tab(tab) = &self.destination else {
            return Ok(());
        };
        let (context, old, source) = (tab.context.clone(), tab.old.clone(), tab.source.clone());
        let launches = &self.prepared[0];
        if launches.iter().flatten().all(Option::is_none) {
            return Ok(());
        }
        if launches[0]
            .first()
            .and_then(Option::as_ref)
            .is_some_and(|prepared| prepared.options.cwd.is_some())
        {
            return Ok(());
        }
        // A replaced Tab's focused or first terminal; a file or page has no directory.
        let panel = if let Some(old) = old {
            if self.selected.is_some() {
                self.read_layout(&context, &old)?
                    .focused_panel_id
                    .filter(|panel| ownership::member(&old.root, panel, 0).is_some())
            } else {
                crate::cli::results::panel_ids_in(&old.root)
                    .into_iter()
                    .find(|panel| ownership::member(&old.root, panel, 0).is_some())
                    .cloned()
            }
        } else {
            source
        };
        if let Some(panel) = panel {
            self.default_directory = self.directory(&panel, 0)?;
        }
        Ok(())
    }
    fn pause(&self) {
        std::thread::sleep(
            Duration::from_millis(30).min(self.deadline.saturating_duration_since(Instant::now())),
        );
    }
}
fn internal() -> Failure {
    error(FailureKind::InternalFailure, "invalid-receipt")
}
fn geometry() -> Result<WorkbenchTerminalGeometry, Failure> {
    WorkbenchTerminalGeometry::new(80, 24, 0, 0).map_err(|_| internal())
}
impl Engine<'_> {
    fn inherited_directory(
        &mut self,
        tab: usize,
        panel: usize,
        member: usize,
    ) -> Result<Option<WorkbenchDirectoryPath>, Failure> {
        if member > 0 {
            let id = self.owned[tab].panels[panel].clone();
            if let Some(path) = self.directory(&id, 0)? {
                return Ok(Some(path));
            }
            if let Some(path) = self.prepared[tab][panel][0]
                .as_ref()
                .and_then(|prepared| prepared.options.cwd.clone())
            {
                return Ok(Some(path));
            }
            return self.inherited_directory(tab, panel, 0);
        }
        if panel == 0 {
            return Ok(self.default_directory.clone());
        }
        let plan = &self.plans[tab];
        let source = plan
            .splits
            .iter()
            .find(|split| split.created == panel)
            .ok_or_else(internal)?
            .source;
        // A file or page Panel passes on the directory it was split from.
        if matches!(plan.leaves[source], template::Leaf::Terminal { .. }) {
            let id = self.owned[tab].panels[source].clone();
            if let Some(path) = self.directory(&id, 0)? {
                return Ok(Some(path));
            }
            if let Some(path) = self.prepared[tab][source][0]
                .as_ref()
                .and_then(|prepared| prepared.options.cwd.clone())
            {
                return Ok(Some(path));
            }
        }
        self.inherited_directory(tab, source, 0)
    }
    /// [`Self::submit`] for the layout-specific commands.
    fn layout_command(
        &mut self,
        phase: &'static str,
        action: WorkbenchAction,
    ) -> Result<WorkbenchCommandOutcome, Failure> {
        self.step(phase, |engine| {
            let (document, result) = exchange::submit(
                &mut engine.client,
                &engine.snapshot,
                action.clone(),
                engine.deadline,
                engine.signals.poll_fd(),
            )?;
            engine.receipt.record(phase, document);
            result
        })
    }
    /// Reads the launch acknowledged at `revision` and binds its member in the owned copy, with the
    /// failure the Server may already have recorded on that binding.
    fn launched(
        &mut self,
        revision: WorkbenchRevision,
        tab: usize,
        panel: &WorkbenchPanelId,
        presentation: &TerminalPresentationId,
    ) -> Result<(), Failure> {
        self.snapshot = query::refresh_snapshot(
            &mut self.client,
            &self.snapshot.session_id,
            revision,
            self.deadline,
            self.signals,
        )?;
        let owned = &mut self.owned[tab];
        let fresh = ownership::tab(&self.snapshot, &owned.context, &owned.tab.tab_id)?;
        owned.tab = ownership::bind(&owned.tab, fresh, panel, presentation)?;
        self.fence()
    }
    fn create_tab(&mut self) -> Result<(), Failure> {
        let Destination::Tab(new) = &self.destination else {
            return Err(internal());
        };
        let (context, label, automatic) = (new.context.clone(), new.label.clone(), new.automatic);
        let outcome = self.layout_command(
            "create",
            WorkbenchAction::TabCreateLayout {
                terminal_context_id: context.clone(),
                label: label.clone(),
                automatic_label: automatic,
                layout: self.plans[0].layout.clone(),
            },
        )?;
        let WorkbenchCommandOutcome::TabLayoutCreated {
            revision, tab_id, ..
        } = outcome
        else {
            return Err(internal());
        };
        if let Change::Tab { new, .. } = &mut self.receipt.change {
            *new = Some(tab_id.clone());
        }
        self.receipt.recovery = json!({"outcome":"preserved"});
        self.refresh(revision)?;
        let tab = ownership::tab(&self.snapshot, &context, &tab_id)?;
        if !ownership::plain(tab, &label, automatic) {
            return Err(ownership::changed());
        }
        self.owned
            .push(Owned::prove(&self.plans[0], &context, tab)?);
        self.check()
    }
    /// Exports what was applied: the new Tab, as the selected Client shows it, or the Workspace.
    fn exported(&mut self) -> Result<Value, Failure> {
        let scope = match &self.destination {
            Destination::Tab(_) => LayoutExportScope::Tab(ClientLayoutTarget::Tab(Target::Id(
                self.owned[0].tab.tab_id.to_string(),
            ))),
            Destination::Workspace { workspace_id, .. } => {
                LayoutExportScope::Workspace(Target::Id(workspace_id.to_string()))
            }
        };
        export::from_snapshot(
            &LayoutExportCommand {
                scope,
                client: self
                    .selected
                    .as_ref()
                    .map(|client| client.client_id.clone()),
                timeout_ms: self.timeout_ms,
            },
            &mut self.client,
            &self.snapshot,
            self.deadline,
            self.signals,
        )
    }
    /// Whether `layout`, an export at the current revision, is what the input describes.
    fn applied(&self, layout: &Value) -> Result<bool, Failure> {
        let roots = match &self.destination {
            Destination::Tab(_) => vec![&layout["root"]],
            Destination::Workspace { .. } => {
                self.still_placed()?;
                ownership::exported_tabs(layout)
            }
        };
        Ok(roots.len() == self.plans.len()
            && self.owned.len() == self.plans.len()
            && self
                .plans
                .iter()
                .zip(&self.owned)
                .zip(roots)
                .all(|((plan, owned), root)| {
                    ownership::matches_template(plan, &owned.panels, root)
                }))
    }
}
impl workflow::Port for Engine<'_> {
    fn create(&mut self) -> Result<(), Failure> {
        match &self.destination {
            Destination::Tab(_) => self.create_tab(),
            Destination::Workspace { .. } => self.replace_layout(),
        }
    }
    fn launch(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure> {
        let owned = &self.owned[tab];
        let id = owned.panels[panel].clone();
        let presentation = ownership::member(&owned.tab.root, &id, member)
            .ok_or_else(internal)?
            .presentation_id
            .clone();
        let cwd = if self.prepared[tab][panel][member]
            .as_ref()
            .ok_or_else(internal)?
            .options
            .cwd
            .is_none()
        {
            self.inherited_directory(tab, panel, member)?
        } else {
            None
        };
        let owned = &self.owned[tab];
        let prepared = self.prepared[tab][panel][member]
            .as_mut()
            .ok_or_else(internal)?;
        if prepared.options.cwd.is_none() {
            prepared.options.cwd = cwd;
        }
        let action = WorkbenchAction::PanelCreateTerminal {
            terminal_context_id: owned.context.clone(),
            tab_id: owned.tab.tab_id.clone(),
            panel_id: id.clone(),
            target: WorkbenchPanelTerminalTarget::Unbound {
                presentation_id: presentation.clone(),
            },
            geometry: geometry()?,
            launch: prepared.launch.clone(),
            profile: None,
            options: Box::new(prepared.options.clone()),
        };
        let outcome = self.layout_command("launch", action)?;
        let (revision, failure) = match outcome {
            WorkbenchCommandOutcome::PanelTerminalPending { revision, .. } => (revision, None),
            WorkbenchCommandOutcome::PanelTerminalCreated {
                revision,
                terminal_outcome,
                ..
            } => (
                revision,
                match terminal_outcome {
                    WorkbenchTerminalOutcome::Started { .. } => None,
                    WorkbenchTerminalOutcome::Unavailable { .. } => {
                        Some(FailureKind::ServiceUnavailable)
                    }
                    WorkbenchTerminalOutcome::Failed { .. } => Some(FailureKind::Rejected),
                    // A layout's terminal never holds a draft.
                    WorkbenchTerminalOutcome::OutcomeUnknown {}
                    | WorkbenchTerminalOutcome::Held {} => Some(FailureKind::OutcomeUnknown),
                },
            ),
            // This step consumes its specific mutation receipt; other command results cannot confirm the requested postcondition.
            _ => return Err(internal()),
        };
        let observation = self.launched(revision, tab, &id, &presentation);
        if failure == Some(FailureKind::OutcomeUnknown) {
            return Err(error(FailureKind::OutcomeUnknown, "launch-unavailable"));
        }
        observation?;
        match failure {
            Some(FailureKind::Rejected) => Err(error(FailureKind::Rejected, "launch-failed")),
            Some(kind) => Err(error(kind, "launch-unavailable")),
            None => self.check(),
        }
    }
    fn settle(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure> {
        self.receipt.stage = "launch";
        let owned = &self.owned[tab];
        let launched = ownership::member(&owned.tab.root, &owned.panels[panel], member)
            .ok_or_else(internal)?;
        let binding = launched.binding.clone().ok_or_else(internal)?;
        let presentation = launched.presentation_id.clone();
        loop {
            self.check()?;
            let request = TerminalLaunchReadRequest::new(
                query::obcs_request_id()?,
                TerminalId::parse(binding.terminal_id.as_str()).map_err(|_| internal())?,
            );
            let read = self.client.submit_terminal_launch_read_cancellable(
                request,
                self.deadline,
                self.signals.poll_fd(),
            );
            self.check()?;
            let read = read.map_err(query::classify_launch_read)?;
            let TerminalLaunchReadOutcome::Found {
                session_id,
                terminal,
                launch,
                ..
            } = read.outcome()
            else {
                return Err(error(FailureKind::ServiceUnavailable, "launch-unavailable"));
            };
            let route = terminal.bound_to();
            let owned = &self.owned[tab];
            if session_id.as_str() != self.snapshot.session_id.as_str()
                || terminal.worker_id().as_str() != binding.worker_id.as_str()
                || terminal.terminal_id().as_str() != binding.terminal_id.as_str()
                || route.presentation_id().as_str() != presentation.as_str()
                || route.panel_id().as_str() != owned.panels[panel].as_str()
                || route.tab_id().as_str() != owned.tab.tab_id.as_str()
                || route.terminal_context_id().as_str() != owned.context.as_str()
            {
                return Err(ownership::changed());
            }
            match launch.state() {
                TerminalLaunchState::Started => return Ok(()),
                TerminalLaunchState::Unavailable => {
                    return Err(error(FailureKind::Rejected, "launch-failed"));
                }
                TerminalLaunchState::Unknown => {
                    return Err(error(FailureKind::OutcomeUnknown, "launch-unavailable"));
                }
                TerminalLaunchState::NotTracked => {
                    return Err(error(FailureKind::ServiceUnavailable, "launch-unavailable"));
                }
                TerminalLaunchState::Creating
                | TerminalLaunchState::AwaitingStart
                | TerminalLaunchState::Starting => self.pause(),
            }
        }
    }
    fn ratio(&mut self, tab: usize, split: usize) -> Result<(), Failure> {
        self.set_ratio(tab, split)
    }
    fn ready(&mut self) -> Result<(), Failure> {
        self.receipt.stage = "ready";
        self.refresh(self.snapshot.revision)?;
        for tab in 0..self.prepared.len() {
            for panel in 0..self.prepared[tab].len() {
                for member in 0..self.prepared[tab][panel].len() {
                    if self.prepared[tab][panel][member].is_some() {
                        self.settle(tab, panel, member)?;
                    }
                }
            }
        }
        self.refresh(self.snapshot.revision)?;
        self.receipt.stage = "ready";
        Ok(())
    }
    fn focus(&mut self) -> Result<(), Failure> {
        self.select_created()
    }
    fn replace(&mut self) -> Result<(), Failure> {
        self.close_old()
    }
    fn observe(&mut self) -> Result<(), Failure> {
        self.receipt.stage = "observation";
        self.refresh(self.snapshot.revision)?;
        let scope = match &self.destination {
            Destination::Tab(_) => "layout",
            Destination::Workspace { .. } => "workspace",
        };
        let mut retries = 0;
        loop {
            if self.selected.is_some() {
                self.current_view()?;
            }
            let revision = self.snapshot.revision;
            let exported = self
                .exported()
                .map(|mut document| document["result"][scope].take());
            if let Ok(layout) = &exported {
                self.receipt.layout = Some(layout.clone());
            }
            let recorded = self.recorded;
            self.refresh(revision)?;
            if self.snapshot.revision == revision {
                if !self.applied(&exported?)? {
                    return Err(ownership::changed());
                }
                self.receipt.stage = "complete";
                return Ok(());
            }
            // The Session outran the observation, which is taken again, also where the export
            // refused what it read for that reason alone.
            if !self.outrun(recorded, &mut retries) {
                return Err(ownership::changed());
            }
            self.check()?;
        }
    }
    fn rollback(&mut self) {
        self.recover();
    }
}
