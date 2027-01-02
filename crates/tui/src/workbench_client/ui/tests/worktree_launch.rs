use super::super::*;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_state::worktree_launch::test_support::{cat_repository, request, survey};
use crate::workbench_state::worktree_launch::{
    ANOTHER_FIELD, Confirmed, FIRST_BASE_FIELD, FormFocus, Plan, WorktreeEdit, WorktreeStage,
    WorktreeToken, WorktreeWork,
};
use crate::{
    tui_hit_map::{FrameHitMap, HitMapBuilder, HitTarget, ModalControl},
    tui_theme::Role,
};
use orchbee_workbench_protocol::{
    SurveyedRepository, WorkbenchDirectoryPath, WorkbenchRequestId, WorktreeSource,
};
use ratatui::{Terminal, backend::TestBackend, buffer::Buffer, style::Modifier};

/// A checkout path as the forms show it: Windows with its own separator, POSIX as reported.
fn shown(path: &str) -> String {
    if cfg!(windows) {
        path.replace('/', "\\")
    } else {
        path.to_owned()
    }
}

/// The form of a new branch over the shown Workspace, while nobody knows yet where its Panel is.
fn preparing() -> WorkbenchClientUi {
    let (mut ui, _, clock, _) = super::workspace_setup::ready(true);
    let preparation = ui
        .state
        .as_ref()
        .unwrap()
        .worktree_preparation(
            1,
            WorktreeToken::for_test(0),
            OperationDeadlines::from_sample(clock.now()).unwrap(),
        )
        .unwrap();
    assert!(ui.worktrees.launcher.open(preparation, None));
    ui
}
/// Says that the Panel is in its Workspace's own folder, which Git is asked about next.
fn place(ui: &mut WorkbenchClientUi) {
    let preparation = ui.worktrees.launcher.preparation().unwrap().clone();
    let workspaces = &preparation
        .origin
        .cache
        .canonical_snapshot()
        .navigation
        .workspaces;
    let source = WorktreeSource::Workspace {
        workspace_id: workspaces[0].workspace_id.clone(),
    };
    assert!(ui.worktrees.launcher.prepared(&preparation, Some(source)));
}
/// Answers what Git found there.
fn answer(ui: &mut WorkbenchClientUi, found: Result<Vec<SurveyedRepository>, WorktreeNotice>) {
    let addressed = ui
        .worktrees
        .launcher
        .survey_wanted()
        .unwrap()
        .addressed
        .clone();
    let found = found.map(|found| survey(addressed.cache.canonical_snapshot(), found));
    assert!(ui.worktrees.launcher.surveyed(&addressed, found));
}
/// The form in the repository `C:/repo`, not drawn yet.
pub(in crate::workbench_client::ui) fn ready() -> WorkbenchClientUi {
    let mut ui = preparing();
    place(&mut ui);
    answer(&mut ui, Ok(vec![cat_repository()]));
    ui
}
/// Names the branch in the drawn form, draws that and confirms what it starts.
pub(in crate::workbench_client::ui) fn submitted(ui: &mut WorkbenchClientUi, name: &str) -> Plan {
    draw(ui, crate::localization::Locale::EnUs, 80, 24);
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Paste(name)));
    draw(ui, crate::localization::Locale::EnUs, 80, 24);
    let token = ui.worktrees.launcher.token().unwrap();
    let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
    match ui.worktrees.launcher.confirm(token, request(90), &origin) {
        Some(Confirmed::Start(plan)) => *plan,
        _ => panic!("the form starts an operation"),
    }
}
/// The name in the form.
fn name(ui: &WorkbenchClientUi) -> String {
    ui.worktrees
        .launcher
        .view()
        .unwrap()
        .form()
        .unwrap()
        .name()
        .to_owned()
}
fn draw(
    ui: &mut WorkbenchClientUi,
    locale: crate::localization::Locale,
    width: u16,
    height: u16,
) -> String {
    draw_with_theme(
        ui,
        locale,
        width,
        height,
        &crate::tui_theme::Theme::rgb_test_dark(),
    )
}
fn draw_with_theme(
    ui: &mut WorkbenchClientUi,
    locale: crate::localization::Locale,
    width: u16,
    height: u16,
    theme: &crate::tui_theme::Theme,
) -> String {
    draw_frame_with_theme(ui, locale, width, height, theme).text
}

struct DrawnWorktree {
    text: String,
    buffer: Buffer,
    hits: FrameHitMap,
}

fn visible_row(buffer: &Buffer, width: u16, y: u16) -> String {
    let mut row = String::new();
    let mut x = 0;
    while x < width {
        let symbol = buffer[(x, y)].symbol();
        row.push_str(symbol);
        let columns = crate::terminal_text::display_width(symbol).max(1);
        x = x.saturating_add(u16::try_from(columns).unwrap_or(u16::MAX));
    }
    row
}

fn draw_frame_with_theme(
    ui: &mut WorkbenchClientUi,
    locale: crate::localization::Locale,
    width: u16,
    height: u16,
    theme: &crate::tui_theme::Theme,
) -> DrawnWorktree {
    let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
    let mut receipt = DrawReceipt::default();
    let mut hits = HitMapBuilder::new();
    terminal
        .draw(|frame| {
            receipt = crate::tui_render::render_terminal_shell(
                frame,
                &crate::client_view::ClientView::new(width),
                locale,
                Some(ui.view()),
                theme,
                &mut hits,
            );
        })
        .unwrap();
    let buffer = terminal.backend().buffer().clone();
    let text = terminal
        .backend()
        .buffer()
        .content()
        .iter()
        .map(|cell| cell.symbol())
        .collect::<String>();
    ui.after_close_draw(receipt);
    DrawnWorktree {
        text: text.replace(' ', ""),
        buffer,
        hits: hits.finish(),
    }
}

/// The box never costs the form its window: one too low for both shows the form without it, and
/// the box that nobody sees takes no key.
#[test]
fn a_window_too_low_for_the_box_shows_the_form_without_it() {
    for (height, boxed) in [(24, true), (8, false)] {
        let mut ui = ready();
        let mut settings = crate::workbench_client::ui::settings::test_support::settings_snapshot(
            1,
            &orchbee_workbench_protocol::UserSettingsValues::default(),
        );
        settings.worktree_repositories = Some(vec![]);
        ui.observe_worktree_settings(&settings);
        let locale = crate::localization::Locale::EnUs;
        let edit = |ui: &mut WorkbenchClientUi, edit| {
            draw(ui, locale, 50, height);
            let token = ui.worktrees.launcher.token().unwrap();
            assert!(ui.edit_worktree(token, edit));
        };
        edit(&mut ui, WorktreeEdit::Field(FIRST_BASE_FIELD));
        edit(&mut ui, WorktreeEdit::Paste("develop"));
        let text = draw(&mut ui, locale, 50, height);
        assert!(text.contains("develop"), "{height}: {text}");
        let keeps = locale.worktree_keep_bases(false).replace(' ', "");
        assert_eq!(text.contains(&keeps), boxed, "{height}: {text}");
        edit(&mut ui, WorktreeEdit::NextField);
        draw(&mut ui, locale, 50, height);
        let view = ui.worktrees.launcher.view().unwrap();
        assert_eq!(
            view.form().unwrap().focus(boxed),
            if boxed {
                FormFocus::KeepBases
            } else {
                FormFocus::Name
            }
        );
    }
}

#[test]
fn worktree_complete_draw_arms_one_exact_plan_and_small_first_draw_refuses() {
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        for (width, height, fits) in [
            (120, 40, true),
            (80, 24, true),
            (80, 20, true),
            // A window too low for all of it keeps the field with the keys and the buttons.
            (50, 10, true),
            (40, 6, true),
            (40, 4, false),
            (12, 3, false),
        ] {
            for theme in [
                crate::tui_theme::Theme::terminal_native(),
                crate::tui_theme::Theme::rgb_test_dark(),
                crate::tui_theme::Theme::orchbee_light(),
                crate::tui_theme::Theme::orchbee_dark(),
            ] {
                let mut ui = ready();
                let token = ui.worktrees.launcher.token().unwrap();
                let first = draw_with_theme(&mut ui, locale, width, height, &theme);
                let token = if fits {
                    assert!(ui.edit_worktree(token, WorktreeEdit::Paste("feature/猫")));
                    let token = ui.worktrees.launcher.token().unwrap();
                    let drawn = draw_frame_with_theme(&mut ui, locale, width, height, &theme);
                    assert!(drawn.text.contains("feature/猫"));
                    let cancel_label = locale.worktree_cancel_label(WorktreeStage::Form);
                    let submit_label =
                        locale.worktree_submit_label(crate::localization::WorktreeSubmit::Create);
                    assert!(
                        drawn
                            .text
                            .contains(&format!("{}Esc", cancel_label.replace(' ', "")))
                    );
                    assert!(
                        drawn
                            .text
                            .contains(&format!("{}Enter", submit_label.replace(' ', "")))
                    );

                    let hint_y = (0..height)
                        .find(|&y| {
                            (0..width.saturating_sub(2)).any(|x| {
                                drawn.buffer[(x, y)].symbol() == "E"
                                    && drawn.buffer[(x + 1, y)].symbol() == "s"
                                    && drawn.buffer[(x + 2, y)].symbol() == "c"
                            })
                        })
                        .expect("Worktree cancel button binding");
                    let hint_x = (0..width.saturating_sub(2))
                        .find(|&x| {
                            drawn.buffer[(x, hint_y)].symbol() == "E"
                                && drawn.buffer[(x + 1, hint_y)].symbol() == "s"
                                && drawn.buffer[(x + 2, hint_y)].symbol() == "c"
                        })
                        .unwrap();
                    let footer = visible_row(&drawn.buffer, width, hint_y);
                    assert!(
                        footer.contains(&format!(" {cancel_label}  Esc ")),
                        "{locale:?}: {footer:?}"
                    );
                    assert!(
                        footer.contains(&format!(" {submit_label}  Enter ")),
                        "{locale:?}: {footer:?}"
                    );
                    let secondary_hints = visible_row(&drawn.buffer, width, hint_y - 1);
                    assert!(!secondary_hints.contains("Esc") && !secondary_hints.contains("Enter"));
                    let key_style = drawn.buffer[(hint_x, hint_y)].style();
                    assert_eq!(key_style.fg, theme.style(Role::TextSecondary).fg);
                    assert!(!key_style.add_modifier.contains(Modifier::BOLD));

                    let target_count = |control| {
                        (0..height)
                            .flat_map(|y| (0..width).map(move |x| (x, y)))
                            .filter(|(x, y)| {
                                matches!(
                                    drawn.hits.hit_target_at(*x, *y),
                                    Some(HitTarget::Worktree {
                                        token: painted,
                                        control: painted_control,
                                    }) if *painted == token && *painted_control == control
                                )
                            })
                            .count()
                    };
                    // The button owns its padding, two spaces and Esc; the frame's [x] is its own
                    // Close target with the same effect.
                    assert_eq!(
                        target_count(ModalControl::Cancel),
                        2 + crate::terminal_text::display_width(cancel_label) + 5
                    );
                    assert_eq!(target_count(ModalControl::Close), 3);
                    assert_eq!(
                        target_count(ModalControl::Submit),
                        2 + crate::terminal_text::display_width(submit_label) + 7
                    );
                    // Every control that is drawn and has no keys takes a press.
                    for field in [ANOTHER_FIELD, FIRST_BASE_FIELD] {
                        assert_eq!(target_count(ModalControl::Field(field)) > 0, height >= 10);
                    }
                    assert!(
                        (0..height)
                            .flat_map(|y| (0..width).map(move |x| (x, y)))
                            .all(|(x, y)| {
                                !matches!(
                                    drawn.hits.hit_target_at(x, y),
                                    Some(HitTarget::Worktree { token: painted, .. })
                                        if *painted != token
                                )
                            })
                    );
                    token
                } else {
                    assert!(!first.contains("feature/猫"));
                    assert!(!ui.worktrees.launcher.visible());
                    assert_eq!(
                        ui.worktrees.launcher.notice(),
                        WorktreeNotice::PresentationUnavailable
                    );
                    token
                };
                let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
                let plan = ui.worktrees.launcher.confirm(token, request(90), &origin);
                assert_eq!(plan.is_some(), fits);
                assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
            }
        }
    }
}

#[test]
fn an_admitted_worktree_surface_suspends_at_small_geometry_and_resumes_in_place() {
    let mut ui = ready();
    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("feature/preserved")));
    let token = ui.worktrees.launcher.token().unwrap();
    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);

    draw(&mut ui, crate::localization::Locale::EnUs, 12, 3);
    assert!(ui.worktrees.launcher.visible());
    assert_eq!(ui.worktrees.launcher.token(), Some(token));
    assert!(ui.worktree_capture_claim());
    assert!(ui.worktree_input_context().is_none());
    assert_eq!(
        ui.view().worktree().unwrap().presentation(),
        crate::tui_presentation::PresentationPhase::Suspended
    );
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("-hidden")));
    assert_eq!(name(&ui), "feature/preserved");
    ui.submit_worktree(token);
    assert!(ui.worktrees.launcher.operation().is_none());

    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("-resumed")));
    assert_eq!(name(&ui), "feature/preserved-resumed");
}

#[test]
fn worktree_capture_claim_tracks_visibility_and_context_keeps_live_frame_continuity() {
    let mut ui = ready();
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.view().worktree_capture_claim());
    assert!(ui.worktree_capture_claim());
    assert!(ui.view().worktree_input_context().is_none());
    assert!(ui.worktree_input_context().is_none());

    ui.worktrees.launcher.draw(Some(token));
    assert_eq!(ui.view().worktree_input_context().unwrap().token, token);
    assert_eq!(ui.worktree_input_context().unwrap().token, token);

    assert!(ui.edit_worktree(token, WorktreeEdit::Append("feature/live")));
    let edited = ui.worktrees.launcher.token().unwrap();
    assert_ne!(edited, token);
    assert!(ui.worktree_capture_claim());
    assert_eq!(ui.worktree_input_context().unwrap().token, edited);

    assert!(ui.edit_worktree(edited, WorktreeEdit::NextField));
    let next_field = ui.worktrees.launcher.token().unwrap();
    assert!(ui.worktree_capture_claim());
    assert!(ui.worktree_input_context().is_none());

    ui.worktrees.launcher.draw(Some(next_field));
    assert_eq!(ui.worktree_input_context().unwrap().token, next_field);
    ui.after_worktree_draw(None);
    assert!(ui.worktree_capture_claim());
    assert!(ui.worktree_input_context().is_none());
    assert_eq!(
        ui.view().worktree().unwrap().presentation(),
        crate::tui_presentation::PresentationPhase::Admitted
    );

    ui.dismiss_worktree(next_field);
    assert!(!ui.worktree_capture_claim());
    assert!(ui.worktree_input_context().is_none());
}

#[test]
fn reading_the_repository_is_stated_only_until_the_form_is_drawn() {
    use crate::localization::Locale;
    for (locale, reading) in [
        (Locale::EnUs, "Reading repository…"),
        (Locale::ZhCn, "正在读取仓库…"),
    ] {
        let mut ui = preparing();
        assert_eq!(ui.view().status(locale, 80).text, reading);
        place(&mut ui);
        assert_eq!(ui.view().status(locale, 80).text, reading);
        answer(&mut ui, Ok(vec![cat_repository()]));
        assert_eq!(ui.view().worktree().unwrap().stage(), WorktreeStage::Form);
        let text = draw(&mut ui, locale, 80, 24);
        let label = locale.worktree_name_label();
        assert!(text.contains(label), "the form is drawn: {text}");
        assert_ne!(ui.view().status(locale, 80).text, reading);
        assert!(!text.contains(&reading.replace(' ', "")));
    }
}
#[test]
fn a_geometry_change_revokes_the_draw_without_submitting_or_changing_source() {
    let mut ui = ready();
    draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("feature/one")));
    draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
    let old = ui.state.as_ref().unwrap().desired().cloned();
    ui.observe_geometry(Geometry::new(100, 24, 8, 16).unwrap());
    let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
    assert!(
        ui.worktrees
            .launcher
            .confirm(ui.worktrees.launcher.token().unwrap(), request(90), &origin)
            .is_none()
    );
    assert_eq!(ui.state.as_ref().unwrap().desired(), old.as_ref());
}

#[test]
fn hidden_completion_reopens_the_same_receipt_without_new_preparation_or_focus() {
    use orchbee_workbench_protocol::{
        WorkbenchWorkspaceId, WorkbenchWorktreeOutcome, WorktreeCheckoutFacts,
        WorktreeOperationStatus,
    };
    // `W` and `O` both show the receipt before they start anything of their own.
    for again in [
        |ui: &mut WorkbenchClientUi| ui.request_worktree(None, None),
        WorkbenchClientUi::request_branches,
    ] {
        let mut ui = ready();
        let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
        let operation = submitted(&mut ui, "feature/one").operation_id;
        ui.dismiss_worktree(ui.worktrees.launcher.token().unwrap());
        assert!(!ui.worktrees.launcher.visible());
        let directory = |path| WorkbenchDirectoryPath::parse(path).unwrap();
        assert!(ui.worktrees.launcher.start_settled(
            &operation,
            Ok(WorkbenchWorktreeOutcome::Available {
                project_id: None,
                attempt: 1,
                status: Box::new(WorktreeOperationStatus::Opened {
                    checkout: WorktreeCheckoutFacts {
                        repository_root: directory("C:/repo"),
                        common_directory: directory("C:/repo/.git"),
                        path: directory("C:/trees/feature-one"),
                        branch: None,
                        dirty: false,
                    },
                    workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap(),
                    reused: true,
                    terminal_outcome: None,
                    members: vec![],
                }),
            }),
        ));
        assert_eq!(again(&mut ui), ClientActionDisposition::DismissNavigator);
        let retained = ui.worktrees.launcher.operation().unwrap();
        assert_eq!(retained.plan.operation_id, operation);
        assert!(!retained.focus_allowed);
        assert_eq!(
            ui.worktrees.launcher.notice(),
            WorktreeNotice::EntryDeferred
        );
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::Result
        );
        assert_eq!(
            ui.state.as_ref().unwrap().worktree_origin().unwrap(),
            origin
        );
        assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
    }
}

#[test]
fn unknown_worktree_result_retains_one_operation_and_can_be_hidden_without_replay() {
    let mut ui = ready();
    let operation = submitted(&mut ui, "feature/one").operation_id;
    assert!(ui.worktrees.launcher.start_settled(&operation, Err(true)));
    assert_eq!(ui.worktrees.launcher.notice(), WorktreeNotice::Unknown);
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        let text = draw(&mut ui, locale, 80, 24);
        assert!(!text.contains(operation.as_str()));
    }
    let token = ui.worktrees.launcher.token().unwrap();
    ui.dismiss_worktree(token);
    assert!(ui.worktree_input_context().is_none());
    assert_eq!(
        ui.worktrees.launcher.operation().unwrap().plan.operation_id,
        operation
    );
    assert!(ui.worktrees.launcher.reopen());
    assert!(!ui.worktrees.launcher.operation().unwrap().focus_allowed);
    assert_eq!(
        ui.worktrees.launcher.begin_read().unwrap().operation_id,
        operation
    );
    assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
}

#[test]
fn a_result_without_an_operation_offers_only_close() {
    use crate::localization::Locale;
    let targets = |drawn: &DrawnWorktree, wanted: ModalControl| {
        (0..24)
            .flat_map(|y| (0..80).map(move |x| (x, y)))
            .filter(|(x, y)| {
                matches!(
                    drawn.hits.hit_target_at(*x, *y),
                    Some(HitTarget::Worktree { control, .. }) if *control == wanted
                )
            })
            .count()
    };
    for notice in [
        WorktreeNotice::SourceUnavailable,
        WorktreeNotice::ListingUnavailable,
        WorktreeNotice::NotRepository,
    ] {
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let mut ui = preparing();
            if notice == WorktreeNotice::SourceUnavailable {
                let preparation = ui.worktrees.launcher.preparation().unwrap().clone();
                assert!(ui.worktrees.launcher.prepared(&preparation, None));
            } else {
                place(&mut ui);
                answer(&mut ui, Err(notice));
            }
            assert_eq!(ui.worktrees.launcher.notice(), notice);
            assert!(ui.worktrees.launcher.operation().is_none());
            assert_eq!(
                ui.worktrees.launcher.view().unwrap().stage(),
                WorktreeStage::Result
            );
            let drawn = draw_frame_with_theme(
                &mut ui,
                locale,
                80,
                24,
                &crate::tui_theme::Theme::rgb_test_dark(),
            );
            let close = locale.worktree_cancel_label(WorktreeStage::Result);
            assert!(drawn.text.contains(&format!("{close}Esc")), "{notice:?}");
            assert_eq!(targets(&drawn, ModalControl::Abandon), 0, "{notice:?}");
            assert_eq!(targets(&drawn, ModalControl::Submit), 0, "{notice:?}");
            assert!(targets(&drawn, ModalControl::Cancel) > 0, "{notice:?}");
        }
    }

    // An unknown result names the status command as its only recovery.
    let mut ui = ready();
    let operation = submitted(&mut ui, "feature/one").operation_id;
    assert!(ui.worktrees.launcher.start_settled(&operation, Err(true)));
    let drawn = draw_frame_with_theme(
        &mut ui,
        Locale::EnUs,
        80,
        24,
        &crate::tui_theme::Theme::rgb_test_dark(),
    );
    // The outcome is still observed: the primary stays disabled and Cancel reads Close.
    assert_eq!(
        ui.view().worktree().unwrap().stage(),
        WorktreeStage::Waiting
    );
    let close = Locale::EnUs.worktree_cancel_label(WorktreeStage::Waiting);
    assert!(drawn.text.contains(&format!("{close}Esc")));
}

#[test]
fn removal_confirmation_shows_full_target_scope_and_retained_branch_without_auto_submitting() {
    for (locale, title, branch, cancel, remove) in [
        (
            crate::localization::Locale::EnUs,
            "Remove Worktree?",
            "Keeps branch 猫.",
            "Cancel",
            "Remove",
        ),
        (
            crate::localization::Locale::ZhCn,
            "移除 worktree？",
            "保留分支 猫。",
            "取消",
            "移除",
        ),
    ] {
        for theme in [
            crate::tui_theme::Theme::terminal_native(),
            crate::tui_theme::Theme::rgb_test_dark(),
        ] {
            for (width, height, fits) in [
                (120, 40, true),
                (80, 24, true),
                (80, 20, true),
                (50, 18, true),
                // A small window drops the margin and spacing before it refuses.
                (50, 10, true),
                (40, 5, false),
                (12, 3, false),
            ] {
                let (mut launcher, origin, _) =
                    crate::workbench_state::worktree_launch::test_support::removal::fixture();
                let (_, workspace, _) = launcher.removal_facts_wanted().unwrap();
                assert!(launcher.settle_removal_facts(workspace.as_ref(), None, None, true));
                let mut ui = ready();
                ui.worktrees.launcher = launcher;
                let token = ui.worktrees.launcher.token().unwrap();
                let drawn = draw_frame_with_theme(&mut ui, locale, width, height, &theme);
                if fits {
                    assert!(
                        drawn.text.contains(&title.replace(' ', "")),
                        "{locale:?} {width}x{height}: {}",
                        drawn.text
                    );
                    assert!(drawn.text.contains(&shown("C:/trees/猫")));
                    assert!(drawn.text.contains(&branch.replace(' ', "")));
                    assert!(drawn.text.contains(&format!("{cancel}Esc")));
                    assert!(drawn.text.contains(&format!("{remove}Enter")));
                    assert_eq!(
                        ui.worktrees.launcher.view().unwrap().stage(),
                        WorktreeStage::Remove
                    );
                    assert!(ui.worktrees.launcher.operation().is_none());
                    assert!(
                        ui.worktrees
                            .launcher
                            .confirm(token, request(90), &origin)
                            .is_some()
                    );
                } else {
                    assert!(ui.worktree_input_context().is_none());
                    assert!(ui.worktrees.launcher.operation().is_none());
                    assert_eq!(
                        ui.worktrees.launcher.notice(),
                        WorktreeNotice::PresentationUnavailable
                    );
                    for y in 0..height {
                        for x in 0..width {
                            assert!(!matches!(
                                drawn.hits.hit_target_at(x, y),
                                Some(HitTarget::Worktree { .. })
                            ));
                        }
                    }
                }
            }
        }
    }
}

#[test]
fn dirty_removal_offers_resume_and_canceling_resume_restores_the_retained_result() {
    use crate::workbench_state::worktree_launch::test_support::{confirm, removal};
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        let (mut launcher, origin, _) = removal::fixture();
        let plan = confirm(&mut launcher, &origin).unwrap();
        assert!(launcher.start_settled(&plan.operation_id, Ok(removal::failure(1, true))));
        // The removal target is still a canonical Workspace, so its receipt stays recoverable.
        let (mut ui, ..) =
            super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
        ui.worktrees.launcher = launcher;
        let text = draw(&mut ui, locale, 120, 40);
        let expected = match locale {
            crate::localization::Locale::EnUs => "Checkout has changes or untracked files.",
            crate::localization::Locale::ZhCn => "检出目录含修改或未跟踪文件。",
        };
        assert!(text.contains(&expected.replace(' ', "")));
        let token = ui.worktrees.launcher.token().unwrap();
        ui.submit_worktree(token);
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::ResumeRemove
        );
        let token = ui.worktrees.launcher.token().unwrap();
        draw(&mut ui, locale, 120, 40);
        ui.dismiss_worktree(token);
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::Result
        );
        assert_eq!(
            ui.worktrees.launcher.operation().unwrap().outcome,
            Some(removal::failure(1, true))
        );
        let restored = ui.worktrees.launcher.token().unwrap();
        assert_ne!(restored, token);
        ui.dismiss_worktree(restored);
        assert!(ui.worktree_input_context().is_none());
        assert_eq!(
            ui.request_worktree(None, None),
            ClientActionDisposition::DismissNavigator
        );
        assert_eq!(
            ui.worktrees.launcher.operation().unwrap().plan.operation_id,
            plan.operation_id
        );
        assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
    }
}

/// A failed removal of the fixture Workspace, accepted from a drawn confirmation.
fn failed_removal(
    outcome: orchbee_workbench_protocol::WorkbenchWorktreeOutcome,
) -> (
    crate::workbench_state::worktree_launch::Launcher,
    crate::workbench_state::worktree_launch::Origin,
    crate::workbench_state::worktree_launch::Plan,
) {
    use crate::workbench_state::worktree_launch::test_support::{confirm, removal};
    let (mut launcher, origin, _) = removal::fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(outcome)));
    (launcher, origin, plan)
}

/// Replaces the fixture failure reason and resumability, with the Workspace close held.
fn removal_failure(
    reason: orchbee_workbench_protocol::WorktreeOperationFailure,
    resumable: bool,
) -> orchbee_workbench_protocol::WorkbenchWorktreeOutcome {
    use orchbee_workbench_protocol::{
        WorkbenchWorkspaceId, WorkbenchWorktreeOutcome, WorktreeOperationStatus,
        WorktreeWorkspaceDisposition,
    };
    let mut outcome =
        crate::workbench_state::worktree_launch::test_support::removal::failure(1, resumable);
    let WorkbenchWorktreeOutcome::Available { status, .. } = &mut outcome else {
        unreachable!("fixture failure is available")
    };
    let WorktreeOperationStatus::Failed {
        reason: actual,
        progress,
        ..
    } = status.as_mut()
    else {
        unreachable!("fixture failure is failed")
    };
    *actual = reason;
    progress.workspace = WorktreeWorkspaceDisposition::Closing {
        workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap(),
        close_request_id: WorkbenchRequestId::parse(&format!("{:032x}", 81)).unwrap(),
    };
    outcome
}

#[test]
fn removal_failures_name_their_cause_and_point_to_the_held_close() {
    use orchbee_workbench_protocol::{
        WorktreeGitError, WorktreeGitStage, WorktreeOperationFailure,
    };
    let git = |stage, error| WorktreeOperationFailure::Git {
        stage,
        error,
        status: None,
        diagnostics: Vec::new(),
    };
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        let english = locale == crate::localization::Locale::EnUs;
        // The held close names where to close the Workspace in its first sentence.
        let close = locale
            .worktree_remove_held_close()
            .split_inclusive(['.', '。'])
            .next()
            .unwrap()
            .replace(' ', "");
        for (reason, resumable, expected) in [
            (
                git(WorktreeGitStage::Select, WorktreeGitError::CheckoutNotFound),
                false,
                if english {
                    "Git doesn't recognize this folder"
                } else {
                    "Git 不认得这个目录是 worktree，"
                },
            ),
            (
                git(WorktreeGitStage::Mutate, WorktreeGitError::Io),
                true,
                if english {
                    "The checkout directory is in use"
                } else {
                    "检出目录正被占用或无法删除。"
                },
            ),
            (
                git(WorktreeGitStage::Mutate, WorktreeGitError::GitFailed),
                true,
                if english {
                    "Git could not remove the checkout."
                } else {
                    "Git 未能移除检出目录。"
                },
            ),
            (
                WorktreeOperationFailure::FileInUse {
                    path: Some("target/debug/app.exe".to_owned()),
                    program: Some("app.exe".to_owned()),
                },
                true,
                if english {
                    "app.exe is using a file"
                } else {
                    "app.exe 正在使用这个 worktree 中的文件。"
                },
            ),
        ] {
            let file = match &reason {
                WorktreeOperationFailure::FileInUse { path, .. } => path.clone(),
                _ => None,
            };
            let (launcher, origin, _) = failed_removal(removal_failure(reason, resumable));
            let (mut ui, ..) =
                super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
            ui.worktrees.launcher = launcher;
            let text = draw(&mut ui, locale, 120, 40);
            assert!(
                text.contains(&expected.replace(' ', "")),
                "{locale:?}: {text}"
            );
            assert!(!text.contains("Gitrefused") && !text.contains("Git拒绝移除"));
            assert!(text.contains(&close), "{locale:?}: {text}");
            assert!(
                file.is_none_or(|file| text.contains(&shown(&file))),
                "{locale:?}: {text}"
            );
        }
    }
}

#[test]
fn a_failed_removal_whose_workspace_closed_never_blocks_the_launcher() {
    use crate::workbench_state::worktree_launch::test_support::removal;
    // While the Workspace exists, Close keeps the recoverable receipt and W reopens it.
    let (launcher, origin, plan) = failed_removal(removal::failure(1, true));
    let (mut ui, ..) =
        super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
    ui.worktrees.launcher = launcher;
    draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
    ui.dismiss_worktree(ui.worktrees.launcher.token().unwrap());
    assert!(!ui.worktrees.launcher.visible());
    assert_eq!(
        ui.request_worktree(None, None),
        ClientActionDisposition::DismissNavigator
    );
    assert_eq!(
        ui.worktrees.launcher.operation().unwrap().plan.operation_id,
        plan.operation_id
    );

    // After the Workspace closed elsewhere, Close and W both discard the stale receipt.
    let target = plan.removal.as_ref().unwrap().workspace_id.clone().unwrap();
    for hidden in [false, true] {
        let (launcher, ..) = failed_removal(removal::failure(1, true));
        let mut ui = ready();
        assert!(
            ui.state
                .as_ref()
                .unwrap()
                .cache()
                .canonical_snapshot()
                .navigation
                .workspace(&target)
                .is_none()
        );
        ui.worktrees.launcher = launcher;
        draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
        if hidden {
            ui.worktrees.launcher.dismiss();
            ui.request_worktree(None, None);
        } else {
            ui.dismiss_worktree(ui.worktrees.launcher.token().unwrap());
        }
        assert!(
            ui.worktrees.launcher.operation().is_none(),
            "hidden {hidden}"
        );
        assert!(!ui.worktrees.launcher.reopen());
        assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
    }
}

#[test]
fn abandoning_a_retained_removal_needs_a_drawn_confirmation_and_frees_the_launcher() {
    use crate::workbench_state::worktree_launch::test_support::removal;
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        // The abandon step is a secondary button whose ellipsis promises a confirmation.
        let (hint, confirm, notice) = match locale {
            // The notice's first line; the rest wraps.
            crate::localization::Locale::EnUs => (
                "StopTracking…x",
                "StopTrackingEnter",
                "The removal continues;",
            ),
            crate::localization::Locale::ZhCn => {
                ("停止跟踪…x", "停止跟踪Enter", "移除会继续进行，")
            }
        };
        let (launcher, origin, _) = failed_removal(removal::failure(1, true));
        let (mut ui, ..) =
            super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
        ui.worktrees.launcher = launcher;
        let text = draw(&mut ui, locale, 120, 40);
        assert!(text.contains(hint), "{locale:?}: {text}");
        let token = ui.worktrees.launcher.token().unwrap();
        assert!(ui.edit_worktree(token, WorktreeEdit::Append("x")));
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::AbandonRemove
        );
        // Esc returns to the retained receipt instead of abandoning it.
        let token = ui.worktrees.launcher.token().unwrap();
        let text = draw(&mut ui, locale, 120, 40);
        assert!(
            text.contains(confirm) && text.contains(&notice.replace(' ', "")),
            "{locale:?}: {text}"
        );
        ui.dismiss_worktree(token);
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::Result
        );
        draw(&mut ui, locale, 120, 40);
        let token = ui.worktrees.launcher.token().unwrap();
        assert!(ui.edit_worktree(token, WorktreeEdit::Append("x")));
        let token = ui.worktrees.launcher.token().unwrap();
        ui.submit_worktree(token);
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            WorktreeStage::AbandonRemove,
            "an undrawn confirmation cannot abandon"
        );
        draw(&mut ui, locale, 120, 40);
        ui.submit_worktree(token);
        assert!(ui.worktrees.launcher.operation().is_none());
        assert!(!ui.worktrees.launcher.visible());
        assert!(!ui.worktrees.launcher.reopen());
        assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
    }

    // A failure that Close already releases offers no abandon step.
    let (launcher, origin, _) = failed_removal(removal::failure(1, false));
    let (mut ui, ..) =
        super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
    ui.worktrees.launcher = launcher;
    let text = draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
    assert!(!text.contains("xAbandon"));
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("x")));
    assert_eq!(
        ui.worktrees.launcher.view().unwrap().stage(),
        WorktreeStage::Result
    );
}

#[test]
fn pending_removal_status_is_read_again_with_bounded_backoff_until_it_settles() {
    use crate::workbench_client::ui::tests::no_server::NoServer;
    use crate::workbench_client::worktree_port::{Action, Exchange, Job, Reply, WorktreeLane};
    use crate::workbench_state::worktree_launch::test_support::removal;
    use orchbee_workbench_protocol::{
        WorkbenchWorktreeOutcome, WorktreeOperationPhase, WorktreeOperationStatus,
    };
    use std::cell::RefCell;
    use std::collections::VecDeque;
    use std::sync::{atomic::Ordering, mpsc};
    use std::time::Duration;

    /// A Worktree lane over a Server that answers each read of `operation` with its next status.
    struct Scripted {
        operation: WorkbenchRequestId,
        statuses: RefCell<VecDeque<WorkbenchWorktreeOutcome>>,
        reply: RefCell<Option<Reply>>,
        reads: mpsc::Sender<()>,
    }
    impl WorktreeLane for Scripted {
        fn idle(&self) -> bool {
            self.reply.borrow().is_none()
        }
        fn submit(&self, job: Job) -> bool {
            if self.reply.borrow().is_some() {
                return false;
            }
            let Action::Read(plan) = job.action else {
                panic!("observation sends only Worktree reads")
            };
            assert_eq!(plan.operation_id, self.operation);
            let status = self.statuses.borrow_mut().pop_front();
            let _observed = self.reads.send(());
            *self.reply.borrow_mut() = Some(Reply::Operation {
                operation: plan.operation_id,
                exchange: Exchange::Read,
                result: Ok(status.expect("each read has a scripted status")),
                snapshot: None,
            });
            true
        }
        fn take(&self) -> Option<Reply> {
            self.reply.borrow_mut().take()
        }
        fn failed(&self) -> bool {
            false
        }
        fn close(&mut self) -> bool {
            true
        }
        fn request_stop(&mut self) {}
        fn stop_before(&mut self, _deadline: std::time::Instant) -> std::io::Result<()> {
            Ok(())
        }
    }
    let pending = |phase| {
        let WorkbenchWorktreeOutcome::Available {
            project_id,
            attempt,
            status,
        } = removal::failure(1, true)
        else {
            unreachable!("fixture failure is available")
        };
        let WorktreeOperationStatus::Failed { progress, .. } = *status else {
            unreachable!("fixture failure is failed")
        };
        WorkbenchWorktreeOutcome::Available {
            project_id,
            attempt,
            status: Box::new(WorktreeOperationStatus::Pending { phase, progress }),
        }
    };
    let deleting = |done| {
        let mut outcome = pending(WorktreeOperationPhase::Removing);
        if let WorkbenchWorktreeOutcome::Available { status, .. } = &mut outcome
            && let WorktreeOperationStatus::Pending { progress, .. } = status.as_mut()
        {
            progress.files = Some(orchbee_workbench_protocol::WorktreeFileCount {
                done,
                total: 10_000,
            });
        }
        outcome
    };
    // Git's own removal fails once the Workspace is closing, so its close stays held for Resume.
    let replies = vec![
        pending(WorktreeOperationPhase::Closing),
        pending(WorktreeOperationPhase::Removing),
        deleting(4_000),
        deleting(8_000),
        removal_failure(
            orchbee_workbench_protocol::WorktreeOperationFailure::Git {
                stage: orchbee_workbench_protocol::WorktreeGitStage::Mutate,
                error: orchbee_workbench_protocol::WorktreeGitError::GitFailed,
                status: None,
                diagnostics: Vec::new(),
            },
            true,
        ),
    ];
    let expected = replies.clone();
    let (launcher, origin, plan) =
        failed_removal(pending(WorktreeOperationPhase::InspectingRemove));
    let (reads, observed) = mpsc::channel();
    let (mut ui, _mailbox, _, elapsed) =
        super::ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
    let lane = Scripted {
        operation: plan.operation_id.clone(),
        statuses: RefCell::new(VecDeque::from(replies)),
        reply: RefCell::new(None),
        reads,
    };
    ui.worktrees.set_origin(std::rc::Rc::new(
        NoServer::new(true).with_worktree_lane(Box::new(lane)),
    ));
    ui.worktrees.launcher = launcher;
    let applied = |ui: &mut WorkbenchClientUi, outcome: &WorkbenchWorktreeOutcome| {
        let until = std::time::Instant::now() + Duration::from_secs(3);
        while ui.worktrees.launcher.operation().unwrap().outcome.as_ref() != Some(outcome) {
            assert!(std::time::Instant::now() < until, "bounded read reply");
            ui.drive_worktree();
            std::thread::sleep(Duration::from_millis(1));
        }
    };
    // A new change subscription reads once; the Server publishes no change for Pending.
    ui.drive_worktree();
    observed.recv_timeout(Duration::from_secs(3)).unwrap();
    applied(&mut ui, &expected[0]);
    let read = |ui: &mut WorkbenchClientUi, delay, reply| {
        elapsed.fetch_add(delay, Ordering::SeqCst);
        ui.drive_worktree();
        observed.recv_timeout(Duration::from_secs(3)).unwrap();
        applied(ui, reply);
    };
    elapsed.fetch_add(249, Ordering::SeqCst);
    ui.drive_worktree();
    assert!(
        observed.recv_timeout(Duration::from_millis(50)).is_err(),
        "read before 250 ms"
    );
    read(&mut ui, 1, &expected[1]);
    // Large checkouts take minutes: as long as the Server answers that it runs, it is followed.
    for (percent, reply) in [(40, &expected[2]), (80, &expected[3])] {
        read(&mut ui, 100_000, reply);
        assert_eq!(
            ui.worktrees.launcher.notice(),
            WorktreeNotice::Pending(WorktreeWork::Removing)
        );
        let text = draw(&mut ui, crate::localization::Locale::EnUs, 120, 40);
        assert!(
            text.contains(&format!("Deletingfiles…{percent}%")),
            "{text}"
        );
    }
    read(&mut ui, 2_000, &expected[4]);
    assert!(!ui.worktrees.launcher.pending());
    assert_eq!(ui.worktrees.launcher.notice(), WorktreeNotice::Failed);
    assert!(ui.worktrees.launcher.view().unwrap().can_resume_remove());
    // A settled failure is not polled again.
    elapsed.fetch_add(10_000, Ordering::SeqCst);
    ui.drive_worktree();
    assert!(observed.recv_timeout(Duration::from_millis(50)).is_err());
    assert!(ui.worktrees.close());
}

/// `W` and the menus' rows about the shown Workspace start from this origin, whatever the Panel in
/// front shows: an ended terminal, a file or a page.
#[test]
fn a_focused_panel_without_a_live_terminal_is_no_reason_to_refuse_a_worktree() {
    use crate::workbench_state::ClientPhaseKind;
    let (ui, _mailbox) = super::close_impact::stopped_focus_ui();
    let state = ui.state.as_ref().unwrap();
    assert_eq!(
        state.phase_kind(),
        ClientPhaseKind::SelectedWithoutAttachment
    );
    assert!(state.worktree_origin().is_some());
}

#[test]
fn the_worktree_key_in_a_workspace_without_a_ready_view_says_why_and_starts_nothing() {
    use crate::workbench_client::mailbox::EventDeadline;
    use crate::workbench_state::ClientPhaseKind;
    // Bootstrapped but not attached yet.
    let clock = crate::time::TestClock::new(Arc::new(std::sync::atomic::AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clock());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: None,
                cache: crate::workbench_projection::project_preferred_workspace(
                    &super::membership::snapshot(2, 1),
                )
                .unwrap(),
            },
            EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    assert_eq!(
        ui.state.as_ref().unwrap().phase_kind(),
        ClientPhaseKind::Starting
    );
    assert_eq!(
        ui.request_worktree(None, None),
        ClientActionDisposition::KeepNavigator
    );
    assert_eq!(
        ui.view().notice(),
        Some(crate::localization::WorkbenchClientNotice::WorkspaceNotReady)
    );
    assert!(!ui.worktrees.launcher.visible());
    assert!(
        ui.state
            .as_ref()
            .unwrap()
            .pending_refresh_generation()
            .is_none()
    );
}
