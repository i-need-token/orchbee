//! Bounded Unicode fields and stable-ID Project/checkout choices for one Worktree confirmation.
use super::removal::{Decision, DecisionKey};
use super::{
    Discovery, Origin, Phase, Plan, WorktreeMode, WorktreeNotice, WorktreeToken, WorktreeView,
};
pub(crate) use crate::localization::WorktreeStage;
use crate::tui_presentation::PresentationPhase;
use crate::workbench_state::field_window::{FieldWindow, field_window};
use crate::workbench_state::line_editor::{LengthLimit, LineEditor, LineKey};
use orchbee_workbench_protocol::{
    WorkbenchRequestId, WorkbenchTerminalGeometry, WorktreeEntryText, WorktreeFileCount,
    WorktreeIntent, WorktreeReference, WorktreeSelector, WorktreeSource,
};
/// Single-line edits and choice movement; never interpreted as terminal input.
pub enum WorktreeEdit<'a> {
    /// The retained removal's Stop Tracking button, the same as its `x` key.
    Abandon,
    /// A press on the removal decision's box or the form's, which turns it over wherever the keys
    /// are.
    Toggle,
    /// The next of the form's fields, or the box it shows.
    NextField,
    /// One of the form's [`FIELDS`].
    Field(usize),
    Append(&'a str),
    Paste(&'a str),
    Backspace,
    Left,
    Right,
    Home,
    End,
    Delete,
    /// A shared readline key (`Ctrl+U`/`K`/`W`/`Y`, `Alt+B`/`F`/`D`).
    Line(LineKey),
    Fault,
    Completeness(bool),
    Previous,
    Next,
    ScrollChoices {
        up: bool,
        lines: usize,
    },
}
/// The fields of the New Worktree form, by their places.
const FIELDS: [WorktreeStage; 2] = [WorktreeStage::Branch, WorktreeStage::Base];

pub(super) struct Draft {
    pub(crate) removal: Option<super::Removal>,
    pub(crate) sidebar: Option<Box<super::addressed::SidebarDiscovery>>,
    pub(crate) token: WorktreeToken,
    pub(crate) origin: Origin,
    source: WorktreeSource,
    discovery: Discovery,
    mode: WorktreeMode,
    stage: WorktreeStage,
    selected_checkout: usize,
    branch: LineEditor,
    base: LineEditor,
    /// The form's box is ticked: the base becomes the repository's own default.
    keeps_base: bool,
    pub(crate) complete: bool,
    fault: bool,
    /// The Agent the new Workspace's first shell runs, for a create the Start Agent picker opened.
    agent: Option<&'static str>,
    /// A removal's own answers: what it would discard, the branch it deletes, its keys.
    pub(super) decision: Decision,
}
impl Draft {
    pub(super) fn stage(&self) -> WorktreeStage {
        self.stage
    }
    pub(super) fn choose_checkout(&mut self, index: usize) -> bool {
        if self.stage != WorktreeStage::Checkout || !self.complete || self.fault {
            return false;
        }
        let Some(entry) = self.discovery.entries.get(index) else {
            return false;
        };
        if entry.checkout.bare
            || !matches!(&entry.checkout.path, WorktreeEntryText::Utf8(path)
            if orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(path).is_ok())
        {
            return false;
        }
        self.selected_checkout = index;
        true
    }

    pub(crate) fn new(
        origin: Origin,
        source: WorktreeSource,
        discovery: Discovery,
        mode: WorktreeMode,
    ) -> Self {
        let stage = match mode {
            WorktreeMode::Create => WorktreeStage::Branch,
            WorktreeMode::Open => WorktreeStage::Checkout,
            WorktreeMode::Remove => WorktreeStage::Remove,
        };
        Self {
            removal: None,
            sidebar: None,
            token: WorktreeToken(0),
            origin,
            source,
            discovery,
            mode,
            stage,
            selected_checkout: 0,
            branch: LineEditor::new(String::new(), LengthLimit::Bytes(1024)),
            base: LineEditor::new(String::new(), LengthLimit::Bytes(1024)),
            keeps_base: false,
            complete: true,
            fault: false,
            agent: None,
            decision: Decision::default(),
        }
    }
    /// A create the Start Agent picker opened: the branch starts as `agent/<provider>`, which the
    /// person may edit under the form's own rules, and the plan names the Agent. Other modes start
    /// no Agent.
    #[must_use]
    pub(super) fn starting(mut self, agent: Option<&'static str>) -> Self {
        let Some(agent) = agent.filter(|_| self.mode == WorktreeMode::Create) else {
            return self;
        };
        self.branch = LineEditor::new(format!("agent/{agent}"), LengthLimit::Bytes(1024));
        self.agent = Some(agent);
        self
    }
    pub(super) fn is_checkout(&self) -> bool {
        self.stage == WorktreeStage::Checkout
    }
    pub(super) const fn keeps_base(&self) -> bool {
        self.keeps_base
    }
    /// The field that holds the keys, or the one whose box does.
    fn field(&self) -> &LineEditor {
        if matches!(self.stage, WorktreeStage::Base | WorktreeStage::KeepBase) {
            &self.base
        } else {
            &self.branch
        }
    }
    fn field_mut(&mut self) -> &mut LineEditor {
        if self.stage == WorktreeStage::Base {
            &mut self.base
        } else {
            &mut self.branch
        }
    }
    /// `boxed` says whether the New Worktree form shows its box, which takes the keys and presses
    /// only then.
    pub(crate) fn edit(
        &mut self,
        edit: WorktreeEdit<'_>,
        boxed: bool,
    ) -> Result<bool, WorktreeNotice> {
        if self.stage == WorktreeStage::Remove {
            let key = match edit {
                WorktreeEdit::NextField => DecisionKey::Next,
                WorktreeEdit::Left => DecisionKey::Left,
                WorktreeEdit::Right => DecisionKey::Right,
                WorktreeEdit::Append(" ") => DecisionKey::Space,
                WorktreeEdit::Toggle => DecisionKey::Press,
                _ => return Ok(false),
            };
            return Ok(self.decision.edit(key));
        }
        match edit {
            WorktreeEdit::Completeness(complete) => {
                self.complete = complete;
                return Ok(false);
            }
            WorktreeEdit::Fault => {
                self.fault = true;
                return Err(WorktreeNotice::InvalidInput);
            }
            _ => {}
        }
        if self.stage == WorktreeStage::Checkout {
            let (selected, count) = (&mut self.selected_checkout, self.discovery.entries.len());
            let old = *selected;
            match edit {
                WorktreeEdit::ScrollChoices { up: true, lines } => {
                    *selected = selected.saturating_sub(lines)
                }
                WorktreeEdit::ScrollChoices { up: false, lines } => {
                    *selected = selected.saturating_add(lines).min(count.saturating_sub(1))
                }
                WorktreeEdit::Previous | WorktreeEdit::Left => {
                    *selected = selected.saturating_sub(1)
                }
                WorktreeEdit::Next | WorktreeEdit::Right | WorktreeEdit::NextField => {
                    *selected = selected.saturating_add(1).min(count.saturating_sub(1))
                }
                WorktreeEdit::Home => *selected = 0,
                WorktreeEdit::End => *selected = count.saturating_sub(1),
                _ => {}
            }
            return Ok(old != *selected);
        }
        if self.stage == WorktreeStage::KeepBase && !boxed {
            self.stage = WorktreeStage::Base;
        }
        let changed = match edit {
            WorktreeEdit::NextField => {
                self.stage = match self.stage {
                    WorktreeStage::Branch => WorktreeStage::Base,
                    WorktreeStage::Base if boxed => WorktreeStage::KeepBase,
                    _ => WorktreeStage::Branch,
                };
                true
            }
            WorktreeEdit::Field(index) => {
                let stage = FIELDS.get(index).copied().unwrap_or(self.stage);
                std::mem::replace(&mut self.stage, stage) != stage
            }
            WorktreeEdit::Toggle => {
                self.keeps_base ^= boxed;
                boxed
            }
            // The box takes Space and no other text.
            WorktreeEdit::Append(text) if self.stage == WorktreeStage::KeepBase => {
                let turned = text == " ";
                self.keeps_base ^= turned;
                turned
            }
            _ if self.stage == WorktreeStage::KeepBase => false,
            WorktreeEdit::Append(text) | WorktreeEdit::Paste(text) => {
                if text.chars().any(char::is_control) {
                    self.fault = true;
                    return Err(WorktreeNotice::InvalidInput);
                }
                self.field_mut()
                    .insert(text)
                    .map_err(|_| WorktreeNotice::InputLimit)?;
                true
            }
            WorktreeEdit::Backspace => self.field_mut().backspace(),
            WorktreeEdit::Left => self.field_mut().left(),
            WorktreeEdit::Right => self.field_mut().right(),
            WorktreeEdit::Home => self.field_mut().home(),
            WorktreeEdit::End => self.field_mut().end(),
            WorktreeEdit::Delete => self.field_mut().delete(),
            WorktreeEdit::Line(key) => self
                .field_mut()
                .apply(key)
                .map_err(|_| WorktreeNotice::InputLimit)?,
            _ => false,
        };
        if changed {
            self.fault = false;
        }
        Ok(changed)
    }
    /// The operation this draft asks for. `folder` is the one a Server without `worktrees-path`
    /// names, under which this Client places a create without a path itself.
    pub(crate) fn plan(
        &self,
        operation_id: WorkbenchRequestId,
        folder: Option<&orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    ) -> Option<Plan> {
        if !self.complete || self.fault {
            return None;
        }
        let g = self.origin.geometry;
        let geometry = WorkbenchTerminalGeometry::new(
            g.columns(),
            g.rows(),
            g.cell_pixel_width(),
            g.cell_pixel_height(),
        )
        .ok()?;
        let generated_branch = format!("worktree/{}", operation_id.as_str());
        let intent = match self.mode {
            WorktreeMode::Create => WorktreeIntent::Create {
                source: self.source.clone(),
                branch: if self.branch.text().is_empty() {
                    None
                } else {
                    Some(WorktreeReference::parse(self.branch.text()).ok()?)
                },
                base: if self.base.text().is_empty() {
                    None
                } else {
                    Some(WorktreeReference::parse(self.base.text()).ok()?)
                },
                // A Server with `worktrees-path` places the checkout by `worktrees.path`.
                path: match folder {
                    Some(folder) => Some(
                        crate::worktree_destination::destination(
                            folder,
                            &self.discovery.source.repository_root,
                            if self.branch.text().is_empty() {
                                &generated_branch
                            } else {
                                self.branch.text()
                            },
                        )
                        .ok()?,
                    ),
                    None => None,
                },
                label: None,
                geometry,
                trust_repository: false,
                agent_start: match self.agent {
                    Some(agent) => Some(orchbee_workbench_protocol::AgentStartSelector::parse(
                        agent,
                    )?),
                    None => None,
                },
                agent_choices: None,
                agent_message: None,
            },
            WorktreeMode::Open => {
                let selected = self.discovery.entries.get(self.selected_checkout)?;
                if selected.checkout.bare {
                    return None;
                }
                let WorktreeEntryText::Utf8(path) = &selected.checkout.path else {
                    return None;
                };
                WorktreeIntent::Open {
                    source: self.source.clone(),
                    selector: WorktreeSelector::Path {
                        path: orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(path)
                            .ok()?,
                    },
                    label: None,
                    geometry,
                    trust_repository: false,
                }
            }
            WorktreeMode::Remove => WorktreeIntent::Remove {
                workspace_id: self.removal.as_ref()?.workspace_id.clone(),
                force: self.decision.force(),
                trust_repository: false,
                delete_branch: self.decision.branch_deletion(),
                leave_confirmed: false,
            },
        };
        Some(Plan {
            removal: self.removal.clone(),
            sidebar: self.sidebar.clone(),
            operation_id,
            origin: self.origin.clone(),
            source: self.source.clone(),
            discovery: self.discovery.clone(),
            new_default: None,
            project: self
                .sidebar
                .as_ref()
                .filter(|_| self.mode != WorktreeMode::Remove)
                .filter(|_| matches!(self.source, WorktreeSource::Directory { .. }))
                .and_then(|source| source.addressed.cache.project_id().cloned()),
            intent,
        })
    }
}
impl<'a> WorktreeView<'a> {
    /// Rows with no usable checkout identity remain visible but cannot open.
    pub(crate) fn choice_openable(&self, index: usize) -> bool {
        let Phase::Draft(draft) = &self.launcher.phase else {
            return false;
        };
        draft.discovery.entries.get(index).is_some_and(|entry| {
            !entry.checkout.bare
                && matches!(&entry.checkout.path, WorktreeEntryText::Utf8(path)
                if orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(path).is_ok())
        })
    }

    pub(crate) fn token(&self) -> WorktreeToken {
        WorktreeToken(self.launcher.last_token)
    }
    pub(crate) const fn presentation(&self) -> PresentationPhase {
        self.launcher.presentation
    }
    pub(crate) fn stage(&self) -> WorktreeStage {
        match &self.launcher.phase {
            Phase::Preparing(_) | Phase::Querying { .. } => WorktreeStage::Preparing,
            // Another Client may have given the repository this base while the box held the keys.
            Phase::Draft(d)
                if d.stage == WorktreeStage::KeepBase && self.new_default().is_none() =>
            {
                WorktreeStage::Base
            }
            Phase::Draft(d) => d.stage,
            Phase::Confirm(_, super::Recovery::Resume) => WorktreeStage::ResumeRemove,
            Phase::Confirm(_, super::Recovery::Abandon) => WorktreeStage::AbandonRemove,
            Phase::Starting(_) | Phase::Observing(_) | Phase::Resuming(_) => WorktreeStage::Waiting,
            _ => WorktreeStage::Result,
        }
    }
    pub(crate) fn mode(&self) -> WorktreeMode {
        match &self.launcher.phase {
            Phase::Preparing(p) | Phase::Querying { preparation: p, .. } => p.mode,
            Phase::Draft(d) => d.mode,
            Phase::Starting(plan) => intent_mode(&plan.intent),
            _ => self
                .launcher
                .operation()
                .map_or(self.launcher.requested, |op| intent_mode(&op.plan.intent)),
        }
    }
    pub(crate) fn stated_notice(&self) -> Option<WorktreeNotice> {
        self.launcher.stated_notice()
    }
    /// How many of the checkout's files the running operation has written or deleted.
    pub(crate) fn files(&self) -> Option<(WorktreeMode, WorktreeFileCount)> {
        self.launcher.files()
    }
    pub(crate) fn text(&self) -> &'a str {
        match &self.launcher.phase {
            Phase::Draft(d) => d.field().text(),
            _ => "",
        }
    }
    pub(crate) fn remaining_bytes(&self) -> usize {
        1024usize.saturating_sub(self.text().len())
    }
    pub(crate) fn field_window(&self, cells: usize) -> Option<FieldWindow<'_>> {
        match &self.launcher.phase {
            Phase::Draft(d) => field_window(d.field(), cells),
            _ => None,
        }
    }
    pub(crate) fn branch(&self) -> &'a str {
        match &self.launcher.phase {
            Phase::Draft(d) => d.branch.text(),
            _ => "",
        }
    }
    pub(crate) fn base(&self) -> &'a str {
        match &self.launcher.phase {
            Phase::Draft(d) => d.base.text(),
            _ => "",
        }
    }
    /// The settings of the repository the draft creates in, where it has its own.
    fn repository(&self) -> Option<&'a super::WorktreeRepositorySettings> {
        let Phase::Draft(d) = &self.launcher.phase else {
            return None;
        };
        self.launcher
            .repositories
            .find(d.discovery.source.repository_root.as_str())
    }
    /// What the typed base would change for the repository, which the form's box offers to keep:
    /// nothing while it is blank, invalid or what a create there takes anyway, and nothing where
    /// the repository's settings cannot be changed.
    pub(crate) fn new_default(&self) -> Option<super::RepositoryDefault> {
        use super::WorktreeDefaultBase as Base;
        let Phase::Draft(d) = &self.launcher.phase else {
            return None;
        };
        if d.mode != WorktreeMode::Create || !self.launcher.repositories.changeable() {
            return None;
        }
        let base = WorktreeReference::parse(d.base.text()).ok()?;
        let present = match self.default_base() {
            Base::Unknown => return None,
            Base::Head => "HEAD".to_owned(),
            Base::Named(base) | Base::Own(base) => base,
        };
        (base.as_str() != present).then(|| super::RepositoryDefault {
            repository: d.discovery.source.repository_root.clone(),
            base,
        })
    }
    /// Whether the form's box is ticked.
    pub(crate) fn keeps_base(&self) -> bool {
        matches!(&self.launcher.phase, Phase::Draft(d) if d.keeps_base)
    }
    /// What a blank Base takes.
    pub(crate) fn default_base(&self) -> super::WorktreeDefaultBase {
        self.repository()
            .and_then(|own| own.base.as_ref())
            .map_or_else(
                || self.launcher.default_base.clone(),
                |base| super::WorktreeDefaultBase::Own(base.as_str().to_owned()),
            )
    }
    pub(crate) fn source_path(&self) -> Option<&'a str> {
        match &self.launcher.phase {
            Phase::Draft(d) => Some(d.discovery.source.requested_path.as_str()),
            _ => None,
        }
    }
    /// Where the Server will create the checkout, by the repository's own rule or else by
    /// `worktrees.path`, for the form to show: the path, a leading `~` as written, or `None` inside
    /// for a pattern this repository cannot resolve. Absent before the Server's configuration
    /// arrives, and from a Server without `worktrees-path`, which publishes no rule.
    pub(crate) fn location(&self) -> Option<Option<String>> {
        let Phase::Draft(d) = &self.launcher.phase else {
            return None;
        };
        let Some(super::Placement::Rule(rule)) = &self.launcher.placement else {
            return None;
        };
        let own = self.repository().and_then(|own| own.path.as_ref());
        let branch = d.branch.text();
        Some(own.unwrap_or(rule).example(
            &d.discovery.source.repository_root,
            (!branch.is_empty()).then_some(branch),
        ))
    }
    pub(crate) fn choice_count(&self) -> usize {
        match &self.launcher.phase {
            Phase::Draft(d) if d.stage == WorktreeStage::Checkout => d.discovery.entries.len(),
            _ => 0,
        }
    }
    pub(crate) fn selected(&self) -> usize {
        match &self.launcher.phase {
            Phase::Draft(d) => d.selected_checkout,
            _ => 0,
        }
    }
    pub(crate) fn choice(&self, index: usize) -> Option<(String, &'a str)> {
        let Phase::Draft(d) = &self.launcher.phase else {
            return None;
        };
        let e = d.discovery.entries.get(index)?;
        let WorktreeEntryText::Utf8(path) = &e.checkout.path else {
            return None;
        };
        let label = match &e.checkout.branch {
            Some(WorktreeEntryText::Utf8(branch)) => branch
                .strip_prefix("refs/heads/")
                .unwrap_or(branch)
                .to_owned(),
            // This operation needs UTF-8 text operands; opaque path bytes cannot supply them.
            _ => String::new(),
        };
        Some((label, path))
    }
    /// The Workspace a known receipt names; the dialog no longer shows it.
    #[cfg(test)]
    pub(crate) fn workspace(&self) -> Option<&'a str> {
        let orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Available { status, .. } =
            self.launcher.operation()?.outcome.as_ref()?
        else {
            return None;
        };
        match status.as_ref() {
            orchbee_workbench_protocol::WorktreeOperationStatus::Opened {
                workspace_id, ..
            } => Some(workspace_id.as_str()),
            orchbee_workbench_protocol::WorktreeOperationStatus::Pending { progress, .. }
            | orchbee_workbench_protocol::WorktreeOperationStatus::Failed { progress, .. } => {
                match &progress.workspace {
                    orchbee_workbench_protocol::WorktreeWorkspaceDisposition::Open {
                        workspace_id,
                    }
                    | orchbee_workbench_protocol::WorktreeWorkspaceDisposition::Closed {
                        workspace_id,
                        ..
                    }
                    | orchbee_workbench_protocol::WorktreeWorkspaceDisposition::Closing {
                        workspace_id,
                        ..
                    } => Some(workspace_id.as_str()),
                    orchbee_workbench_protocol::WorktreeWorkspaceDisposition::Unassociated {
                        ..
                    } => None,
                }
            }
            orchbee_workbench_protocol::WorktreeOperationStatus::Removed { .. } => None,
        }
    }
    /// A Branch or Base value's error, shown as soon as an edit makes it invalid. A rejected
    /// insertion reports the active field's limit or invalid text until that field changes.
    pub(crate) fn field_error(
        &self,
        base: bool,
    ) -> Option<crate::localization::WorktreeFieldError> {
        use crate::localization::WorktreeFieldError;
        let Phase::Draft(d) = &self.launcher.phase else {
            return None;
        };
        if d.mode != WorktreeMode::Create {
            return None;
        }
        let field = if base {
            WorktreeStage::Base
        } else {
            WorktreeStage::Branch
        };
        if d.stage == field {
            match self.launcher.notice {
                WorktreeNotice::InputLimit => return Some(WorktreeFieldError::TooLong),
                WorktreeNotice::InvalidInput if d.fault => {
                    return Some(WorktreeFieldError::Invalid);
                }
                _ => {}
            }
        }
        let text = if base { d.base.text() } else { d.branch.text() };
        (!text.is_empty() && WorktreeReference::parse(text).is_err())
            .then_some(WorktreeFieldError::Invalid)
    }
    /// The first field whose error blocks submission, by its place in the form.
    pub(crate) fn first_invalid_field(&self) -> Option<usize> {
        [false, true]
            .into_iter()
            .position(|base| self.field_error(base).is_some())
    }
}
pub(super) fn intent_mode(intent: &WorktreeIntent) -> WorktreeMode {
    match intent {
        WorktreeIntent::Open { .. } => WorktreeMode::Open,
        WorktreeIntent::Create { .. } => WorktreeMode::Create,
        WorktreeIntent::Remove { .. } => WorktreeMode::Remove,
    }
}
