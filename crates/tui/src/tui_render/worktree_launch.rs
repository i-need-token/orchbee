//! Draw the complete Worktree decision before arming its input token: the form of a new branch, the
//! question before a removal, and the progress and the result of an operation.
use super::controls::ActionKind;
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog,
};
use super::{Frame, Locale, ModalPresentation, Rect, Theme};
use crate::action_projection::ActionTone;
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::terminal_text::{PathText, native_path, native_path_in, sanitize_terminal_text};
use crate::tui_hit_map::{HitMapBuilder, HitTarget, ModalControl};
use crate::tui_theme::Role;
use crate::workbench_state::worktree_launch::{
    Removal, WorktreeNotice, WorktreeStage, WorktreeTarget, WorktreeToken, WorktreeView,
};
use orchbee_workbench_protocol::{WorktreeBranchOutcome, WorktreeOperationFailure};
use std::borrow::Cow;

mod form;
mod removal;

/// What a frame showed of the worktree surface.
pub(super) struct WorktreeDraw {
    pub(super) area: Rect,
    pub(super) presentation: ModalPresentation<WorktreeToken>,
    /// The form had no room for the box it offers.
    pub(super) box_cut: bool,
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    view: WorktreeView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> WorktreeDraw {
    let mut box_cut = false;
    let area = if let Some(fields) = view.form() {
        let drawn = form::render(frame, locale, &view, fields, theme, hits);
        box_cut = drawn.box_cut;
        drawn.area
    } else if matches!(
        view.stage(),
        WorktreeStage::Remove | WorktreeStage::ResumeRemove | WorktreeStage::AbandonRemove
    ) {
        removal::render(frame, locale, &view, theme, hits)
    } else {
        render_task(frame, locale, &view, theme, hits)
    };
    WorktreeDraw {
        area: area.unwrap_or_default(),
        presentation: if area.is_some() {
            ModalPresentation::Presented(view.token())
        } else {
            ModalPresentation::NotPresented
        },
        box_cut,
    }
}

fn notice_role(notice: WorktreeNotice) -> Role {
    match notice {
        WorktreeNotice::Preparing | WorktreeNotice::Pending(_) => Role::StatusPending,
        WorktreeNotice::Opened | WorktreeNotice::Removed => Role::StatusSuccess,
        WorktreeNotice::EntryPending => Role::StatusWorking,
        WorktreeNotice::InvalidInput
        | WorktreeNotice::InputLimit
        | WorktreeNotice::SourceUnavailable
        | WorktreeNotice::ListingUnavailable
        | WorktreeNotice::NotRepository
        | WorktreeNotice::NotSubmitted
        | WorktreeNotice::Failed
        | WorktreeNotice::ClientInCheckout
        | WorktreeNotice::PageUnsaved => Role::StatusError,
        WorktreeNotice::Unknown | WorktreeNotice::SourceChanged => Role::StatusWarning,
        WorktreeNotice::PresentationUnavailable
        | WorktreeNotice::EntryDeferred
        | WorktreeNotice::Busy
        | WorktreeNotice::EntryFailed => Role::StatusInfo,
    }
}

fn worktree_target(view: &WorktreeView<'_>, control: ModalControl) -> HitTarget {
    HitTarget::Worktree {
        token: view.token(),
        control,
    }
}

/// How the surface names the key `code` inside a button.
fn key_label(theme: &Theme, code: KeyCode) -> String {
    modal_key_label(theme, &Binding::new(code, Modifiers::NONE))
}

/// A path as the machine writes it, for a row of its own.
fn path_row<'a>(path: &str) -> DialogRow<'a> {
    DialogRow::TargetPath(Cow::Owned(native_path(path).into_owned()))
}

/// Reading what is in reach, a running operation, and a settled result. A running operation keeps
/// its disabled primary and closes with `Close`; closing never stops it, and its result returns as
/// a status notice.
fn render_task(
    frame: &mut Frame<'_>,
    locale: Locale,
    view: &WorktreeView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let stage = view.stage();
    let removal = view.removal();
    let mut rows = Vec::new();
    let target = match (removal, view.target()) {
        (Some(removal), _) => Some(path_row(removal.folder().as_str())),
        (None, Some(WorktreeTarget::Checkout(path))) => Some(path_row(path)),
        (None, Some(WorktreeTarget::Branch(branch))) => Some(DialogRow::Target(branch.into())),
        (None, None) => None,
    };
    if let Some(target) = target {
        rows.extend([target, DialogRow::Blank]);
    }
    if let Some(notice) = view.stated_notice() {
        rows.extend(notice_rows(locale, view, notice));
    }
    if let Some(progress) = view
        .removal_progress()
        .filter(|_| removal.is_some_and(Removal::closes))
    {
        rows.push(DialogRow::Prose(if view.held_close().is_some() {
            locale.worktree_remove_held_close().into()
        } else {
            locale
                .worktree_remove_workspace_state(&progress.workspace)
                .into()
        }));
        if let Some(text) = progress
            .restoration
            .as_ref()
            .and_then(|restoration| locale.worktree_remove_restoration(restoration))
        {
            rows.push(DialogRow::Prose(text.into()));
        }
    }
    let escape = key_label(theme, KeyCode::Esc);
    let enter = key_label(theme, KeyCode::Enter);
    let abandon = key_label(theme, KeyCode::Char('x'));
    let cancel = ModalAction::new(
        locale.worktree_cancel_label(stage),
        ActionKind::Secondary,
        true,
    )
    .with_shortcut(&escape);
    let mut actions = vec![(cancel, ModalControl::Cancel)];
    match stage {
        // The running operation's primary stays in place, disabled.
        WorktreeStage::Waiting => {
            let label = match removal {
                Some(removal) if removal.closes() => {
                    locale.worktree_remove_submit(WorktreeStage::Remove)
                }
                Some(_) => locale.worktree_delete_submit(false),
                None => locale.worktree_submit_label(view.submits()),
            };
            actions.push((
                ModalAction::new(label, ActionKind::Primary, false).with_shortcut(&enter),
                ModalControl::Submit,
            ));
        }
        WorktreeStage::Result => {
            if view.can_abandon_remove() {
                actions.push((
                    ModalAction::new(
                        locale.worktree_remove_abandon_label(),
                        ActionKind::Secondary,
                        true,
                    )
                    .with_shortcut(&abandon),
                    ModalControl::Abandon,
                ));
            }
            let primary = if view.can_resume_remove() {
                Some(
                    ModalAction::new(
                        locale.worktree_remove_submit(stage),
                        ActionKind::Primary,
                        true,
                    )
                    .with_tone(ActionTone::Destructive),
                )
            } else {
                view.checked_out()
                    .map(|_| ModalAction::new(locale.worktree_open_it(), ActionKind::Primary, true))
            };
            if let Some(primary) = primary {
                let primary = primary.with_shortcut(&enter).focused(true);
                actions.push((primary, ModalControl::Submit));
            } else if let [(only, _)] = actions.as_mut_slice() {
                // A settled notice's only button takes the focus.
                *only = only.focused(true);
            }
        }
        WorktreeStage::Preparing
        | WorktreeStage::Form
        | WorktreeStage::Remove
        | WorktreeStage::ResumeRemove
        | WorktreeStage::AbandonRemove => {}
    }
    let (actions, controls): (Vec<_>, Vec<_>) = actions.into_iter().unzip();
    let targets: Vec<_> = controls
        .into_iter()
        .map(|control| worktree_target(view, control))
        .collect();
    let title = locale.worktree_title(view.subject());
    let dialog = Dialog {
        title: &sanitize_terminal_text(&title),
        class: DialogClass::Narrow,
        rows,
        footer: DialogFooter::Actions(&actions),
    };
    let layout = dialog_layout(frame.area(), &dialog, theme)?;
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: worktree_target(view, ModalControl::Close),
            actions: &targets,
            // A settled result loses nothing; a running operation stays open.
            dismiss_outside: matches!(stage, WorktreeStage::Result | WorktreeStage::Preparing),
            scroll: None,
        },
        theme,
        hits,
    );
    Some(layout.area)
}

/// What `notice` says of the operation, or of the read before it.
fn notice_rows<'a>(
    locale: Locale,
    view: &WorktreeView<'_>,
    notice: WorktreeNotice,
) -> Vec<DialogRow<'a>> {
    let removal = view.removal();
    let closes = removal.is_some_and(Removal::closes);
    let mut role = notice_role(notice);
    let text: PathText = match notice {
        WorktreeNotice::Removed => match (view.kept_folder(), view.removed_branch()) {
            (Some(folder), _) => {
                role = Role::StatusWarning;
                locale.worktree_folder_kept(closes, folder)
            }
            (None, branch) => {
                // A branch the removal could not delete as asked is the part that did not go as
                // planned.
                if branch.is_some_and(|(_, outcome)| {
                    !matches!(outcome, WorktreeBranchOutcome::Deleted {})
                }) {
                    role = Role::StatusWarning;
                }
                let branch =
                    branch.map(|(branch, outcome)| (sanitize_terminal_text(branch), outcome));
                locale
                    .worktree_removed(
                        closes,
                        removal.is_some_and(Removal::several),
                        branch
                            .as_ref()
                            .map(|(branch, outcome)| (branch.as_ref(), *outcome)),
                    )
                    .into()
            }
        },
        WorktreeNotice::Failed => match view.removal_failure() {
            Some(WorktreeOperationFailure::LaunchRequestTooLarge {}) => {
                locale.launch_request_too_large().into()
            }
            Some(reason) if removal.is_some() => locale
                .worktree_remove_failure(reason, closes)
                .as_ref()
                .into(),
            Some(reason) => locale
                .worktree_refused(reason, view.attempt())
                .unwrap_or_else(|| locale.worktree_notice(notice).into()),
            None => locale.worktree_notice(notice).into(),
        },
        WorktreeNotice::Pending(_) => view.files().map_or_else(
            || locale.worktree_notice(notice).into(),
            |files| locale.worktree_files(&files).into(),
        ),
        _ => locale.worktree_notice(notice).into(),
    };
    let mut rows = vec![DialogRow::PathStatus(text, role)];
    if let Some(WorktreeOperationFailure::FileInUse {
        path: Some(path), ..
    }) = view.removal_failure()
        && notice == WorktreeNotice::Failed
    {
        let folder = removal.map_or(path.as_str(), |removal| removal.folder().as_str());
        let file = native_path_in(folder, path).into_owned();
        rows.push(DialogRow::TargetPath(file.into()));
    }
    rows
}
