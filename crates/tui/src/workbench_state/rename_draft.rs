//! Owns one identity-bound rename draft, bounded edits, and draw acknowledgement before
//! producing an admissible rename intent. It does not persist a label or let a hidden or stale
//! draft authorize submission.

use super::field_window::{FieldWindow, field_window};
use super::line_editor::{LengthLimit, LineEditor, LineKey};
use super::{AttachmentKey, ClientContextTabs, ClientPhase, PaneKey, WorkbenchClientState};
use crate::tui_presentation::{GeometrySettlement, PresentationPhase};
use crate::workbench_projection::{ClientPanel, ClientPresentation, ShownContent};
use orchbee_workbench_protocol::{
    MAXIMUM_LABEL_LENGTH, PanelLabelUpdate, TerminalPresentationId, WorkbenchLabel,
    WorkbenchPanelId,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct DraftToken(u64);

#[derive(Default)]
pub(super) struct RenameDraftState {
    last_token: u64,
    draft: Option<RenameDraft>,
}

struct RenameDraft {
    token: DraftToken,
    baseline: ClientContextTabs,
    target: AttachmentKey,
    target_index: usize,
    panel: Option<WorkbenchPanelId>,
    /// The terminal content a Panel rename names by its main terminal, where the Session serves
    /// the Area commands.
    content: Option<TerminalPresentationId>,
    editor: LineEditor,
    presentation: PresentationPhase,
    shown: bool,
    input_fault: bool,
    /// Whether an edit or a refused submission has exposed the field's error.
    touched: bool,
    complete: bool,
}

/// The typed edit vocabulary the rename draft applies to its line editor —
/// the same contract U5's typed-input bridge delivers for text fields.
pub(crate) enum RenameDraftEdit<'a> {
    Append(&'a str),
    Paste(&'a str),
    Backspace,
    Left,
    Right,
    Home,
    End,
    Delete,
    Line(LineKey),
    Fault,
    Completeness(bool),
}

pub(crate) struct RenameDraftView<'a> {
    draft: &'a RenameDraft,
}

impl<'a> RenameDraftView<'a> {
    pub(crate) fn panel(&self) -> Option<&'a WorkbenchPanelId> {
        self.draft.panel.as_ref()
    }
    /// The terminal content a Panel rename names, by its main terminal.
    pub(crate) fn content(&self) -> Option<&'a TerminalPresentationId> {
        self.draft.content.as_ref()
    }
    pub(crate) const fn token(&self) -> DraftToken {
        self.draft.token
    }
    /// The draft's exact raw text; a Tab submit sends its trimmed form.
    pub(crate) fn text(&self) -> &'a str {
        self.draft.editor.text()
    }
    /// Pure display-space projection of the draft inside a `field_width`-cell
    /// field; `None` when the field has no drawable width.
    pub(crate) fn field_window(&self, field_width: usize) -> Option<FieldWindow<'a>> {
        field_window(&self.draft.editor, field_width)
    }
    pub(crate) fn target_label(&self) -> std::borrow::Cow<'a, str> {
        let tab = &self.draft.baseline.tabs()[self.draft.target_index];
        match self.panel() {
            Some(panel) => tab
                .panel_index(panel)
                .and_then(|index| tab.panel(index))
                .and_then(|panel| panel.renamed_primary(self.content()))
                .map(|primary| std::borrow::Cow::Borrowed(primary.presentation_label().as_str()))
                .unwrap_or_default(),
            None => tab.display_label(self.draft.target_index),
        }
    }
    pub(crate) fn automatic_label(&self) -> bool {
        self.panel().is_some()
            || self.draft.baseline.tabs()[self.draft.target_index].automatic_label()
    }
    pub(crate) fn position(&self) -> usize {
        self.draft.target_index + 1
    }
    pub(crate) fn label_valid(&self) -> bool {
        if self.panel().is_some() {
            PanelLabelUpdate::parse(Some(self.draft.editor.text())).is_ok()
        } else {
            WorkbenchLabel::parse(self.draft.editor.text().trim()).is_ok()
        }
    }
    pub(crate) const fn input_fault(&self) -> bool {
        self.draft.input_fault
    }
    pub(crate) const fn touched(&self) -> bool {
        self.draft.touched
    }
    /// The field's current error, exposed or not; a rejected insertion reports the limit.
    pub(crate) fn field_error(&self) -> Option<crate::localization::FieldError> {
        use crate::localization::FieldError;
        if self.input_fault() {
            Some(FieldError::NameTooLong)
        } else if self.label_valid() {
            None
        } else if self.draft.editor.text().trim().is_empty() {
            Some(FieldError::NameRequired)
        } else {
            Some(FieldError::NameTooLong)
        }
    }
    pub(crate) const fn interactive(&self) -> bool {
        self.draft.shown && self.draft.presentation.interactive()
    }
    pub(crate) const fn presentation(&self) -> PresentationPhase {
        self.draft.presentation
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RenameDraftIntent {
    token: DraftToken,
    baseline: ClientContextTabs,
    target: AttachmentKey,
    update: RenameUpdate,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum RenameUpdate {
    Tab(WorkbenchLabel),
    Panel {
        panel: WorkbenchPanelId,
        /// The terminal content it names by its main terminal; without one, the Panel's only
        /// content, a terminal.
        content: Option<TerminalPresentationId>,
        label: PanelLabelUpdate,
    },
}

impl RenameDraftIntent {
    pub(crate) const fn token(&self) -> DraftToken {
        self.token
    }
    pub(crate) const fn baseline(&self) -> &ClientContextTabs {
        &self.baseline
    }
    pub(crate) const fn target(&self) -> &AttachmentKey {
        &self.target
    }
    pub(crate) const fn update(&self) -> &RenameUpdate {
        &self.update
    }
}

impl WorkbenchClientState {
    fn rename_authority_available(&self) -> bool {
        self.pending_refresh.is_none()
            && !self.mutation_blocks_structure()
            && self.pending_membership.is_none()
            && self.close.confirmation().is_none()
            && self.panel_close.confirmation().is_none()
            && matches!(
                self.phase,
                ClientPhase::Ready(_)
                    | ClientPhase::SelectedWithoutAttachment(_)
                    | ClientPhase::RetryableAttachUnavailable(_)
            )
    }

    fn current_rename_draft(&self) -> Option<&RenameDraft> {
        let draft = self.rename.draft.as_ref()?;
        (self.rename_authority_available()
            && self.cache == draft.baseline
            && self.desired.as_ref().map(PaneKey::anchor) == Some(&draft.target)
            && draft.panel.as_ref().is_none_or(|panel| {
                self.desired
                    .as_ref()
                    .is_some_and(|key| key.panel() == panel)
            })
            && self
                .active()
                .is_some_and(|selected| selected.key().anchor() == &draft.target))
        .then_some(draft)
    }

    pub(crate) fn rename_draft(&self) -> Option<RenameDraftView<'_>> {
        self.current_rename_draft()
            .map(|draft| RenameDraftView { draft })
    }

    pub(crate) fn rename_draft_blocks_structure(&self) -> bool {
        self.rename.draft.is_some()
    }

    pub(crate) fn open_rename_draft(&mut self) -> Option<DraftToken> {
        self.open_label_draft(false, false)
    }

    /// Opens the focused Panel's name; `areas` is whether the Session serves the Area commands,
    /// where the name goes to one terminal content of a Panel that holds several.
    pub(crate) fn open_panel_rename_draft(&mut self, areas: bool) -> Option<DraftToken> {
        self.open_label_draft(true, areas)
    }

    /// The main terminal Rename of `panel` names. Where the Session serves the Area commands, that
    /// is the terminal content this Client shows there, else the Panel's only terminal content;
    /// elsewhere the Panel's only content, a terminal.
    pub(crate) fn panel_rename_target<'a>(
        &self,
        panel: &'a ClientPanel,
        areas: bool,
    ) -> Option<&'a ClientPresentation> {
        if !areas {
            return panel.sole_primary();
        }
        if let Some(ShownContent::Terminal { terminal, .. }) = self.shown_content(panel) {
            return Some(terminal.primary());
        }
        let mut terminals = panel.terminals();
        let only = terminals.next()?;
        terminals.next().is_none().then(|| only.primary())
    }

    fn open_label_draft(&mut self, panel_name: bool, areas: bool) -> Option<DraftToken> {
        if self.rename.draft.is_some()
            || !self.rename_authority_available()
            || !self.invariant_holds()
        {
            return None;
        }
        let target = self.desired.as_ref()?.anchor().clone();
        let target_index = self.active()?.index();
        let tab = self.cache.tabs().get(target_index)?;
        if tab.tab_id() != target.tab_id() {
            return None;
        }
        let next = self.rename.last_token.checked_add(1)?;
        let token = DraftToken(next);
        let panel = panel_name
            .then(|| self.desired.as_ref().map(|key| key.panel().clone()))
            .flatten();
        let mut content = None;
        let text = if let Some(panel) = &panel {
            let primary = self.panel_rename_target(tab.panel(tab.panel_index(panel)?)?, areas)?;
            // Where the Session serves the Area commands the name says which terminal content it
            // goes to, so it reaches that one wherever it stands when submitted.
            content = areas.then(|| primary.presentation_id().clone());
            primary.custom_label().unwrap_or_default().to_owned()
        } else if tab.automatic_label() {
            String::new()
        } else {
            tab.display_label(target_index).into_owned()
        };
        self.rename.draft = Some(RenameDraft {
            token,
            baseline: self.cache.clone(),
            target,
            target_index,
            panel,
            content,
            // Automatic positions are presentation-only, so keep the editor
            // empty and let the modal show the localized display name as a
            // placeholder. Fixed labels remain exact and open wholly selected, so typing
            // replaces them.
            editor: LineEditor::new(text, LengthLimit::Scalars(MAXIMUM_LABEL_LENGTH)).select_all(),
            presentation: PresentationPhase::Pending,
            shown: false,
            input_fault: false,
            touched: false,
            complete: true,
        });
        self.rename.last_token = next;
        Some(token)
    }

    pub(crate) fn cancel_rename_draft(&mut self) {
        self.rename.draft = None;
    }

    /// Refuses a new draft whose first draw is geometry-blocked, or suspends an
    /// admitted draft while preserving its editor, cursor, and target.
    pub(crate) fn settle_rename_draft_not_presented(&mut self) -> Option<GeometrySettlement> {
        let draft = self.rename.draft.as_mut()?;
        draft.shown = false;
        let settlement = draft.presentation.geometry_blocked();
        if settlement == GeometrySettlement::Refused {
            self.rename.draft = None;
            self.set_notice(super::WorkbenchClientNotice::DialogRefused);
        }
        Some(settlement)
    }

    pub(crate) fn acknowledge_rename_draw(&mut self, token: Option<DraftToken>) {
        if self.current_rename_draft().is_none() {
            self.cancel_rename_draft();
        } else if let Some(draft) = self.rename.draft.as_mut() {
            draft.shown = token == Some(draft.token);
            if draft.shown {
                draft.presentation.presented();
            }
        }
    }

    /// A submission refused for an invalid name exposes its error. Returns whether it was invalid.
    pub(crate) fn reveal_rename_errors(&mut self, token: DraftToken) -> bool {
        if self
            .rename_draft()
            .is_none_or(|draft| draft.token() != token || draft.field_error().is_none())
        {
            return false;
        }
        if let Some(draft) = self.rename.draft.as_mut() {
            draft.touched = true;
        }
        true
    }

    pub(crate) fn rename_draft_input_ready(&self, token: DraftToken) -> bool {
        self.current_rename_draft().is_some_and(|draft| {
            draft.token == token && draft.shown && draft.presentation.interactive()
        })
    }

    pub(crate) fn edit_rename_draft(
        &mut self,
        token: DraftToken,
        edit: RenameDraftEdit<'_>,
    ) -> bool {
        if self.current_rename_draft().is_none() {
            self.cancel_rename_draft();
            return false;
        }
        let Some(draft) = self
            .rename
            .draft
            .as_mut()
            .filter(|draft| draft.token == token)
        else {
            return false;
        };
        if (matches!(
            edit,
            RenameDraftEdit::Append(_)
                | RenameDraftEdit::Paste(_)
                | RenameDraftEdit::Backspace
                | RenameDraftEdit::Delete
        ) || matches!(edit, RenameDraftEdit::Line(key) if key.edits_text()))
            && draft.complete
        {
            draft.touched = true;
        }
        match edit {
            // Typed input and paste share the editor's one atomic insert path;
            // a rejected insertion faults the draft without touching its text.
            RenameDraftEdit::Append(text) | RenameDraftEdit::Paste(text) if draft.complete => {
                if draft.editor.insert(text).is_err() {
                    draft.input_fault = true;
                }
            }
            RenameDraftEdit::Backspace if draft.complete => {
                draft.editor.backspace();
                draft.input_fault = false;
            }
            RenameDraftEdit::Delete if draft.complete => {
                draft.editor.delete();
                draft.input_fault = false;
            }
            // A yank shares insertion's atomic budget and faults the same way; a
            // kill clears the fault, as Backspace does.
            RenameDraftEdit::Line(key) if draft.complete => match draft.editor.apply(key) {
                Err(_) => draft.input_fault = true,
                Ok(_) if key.deletes_text() => draft.input_fault = false,
                Ok(_) => {}
            },
            RenameDraftEdit::Left if draft.complete => {
                draft.editor.left();
            }
            RenameDraftEdit::Right if draft.complete => {
                draft.editor.right();
            }
            RenameDraftEdit::Home if draft.complete => {
                draft.editor.home();
            }
            RenameDraftEdit::End if draft.complete => {
                draft.editor.end();
            }
            RenameDraftEdit::Fault => draft.input_fault = true,
            RenameDraftEdit::Completeness(complete) => draft.complete = complete,
            _ => return false,
        }
        true
    }

    pub(crate) fn plan_rename_draft(&self, token: DraftToken) -> Option<RenameDraftIntent> {
        let draft = self.current_rename_draft()?;
        if draft.token != token
            || !draft.shown
            || draft.input_fault
            || !draft.complete
            || !self.invariant_holds()
        {
            return None;
        }
        Some(RenameDraftIntent {
            token,
            baseline: draft.baseline.clone(),
            target: draft.target.clone(),
            update: match &draft.panel {
                Some(panel) => RenameUpdate::Panel {
                    panel: panel.clone(),
                    content: draft.content.clone(),
                    label: PanelLabelUpdate::parse(Some(draft.editor.text())).ok()?,
                },
                // The name is trimmed of leading and trailing whitespace on submit, as the GUI
                // commit does. A trimmed copy of a fixed Tab's current name still reaches the
                // Server, which answers it as unchanged.
                None => RenameUpdate::Tab(WorkbenchLabel::parse(draft.editor.text().trim()).ok()?),
            },
        })
    }
}

impl<'a> super::WorkbenchClientView<'a> {
    pub(crate) fn rename_draft(&self) -> Option<RenameDraftView<'a>> {
        self.state.rename_draft()
    }
}

/// The rename draft token that leaves the Workbench Client for paint and input dispatch.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RenameDraftToken(pub(crate) DraftToken);
