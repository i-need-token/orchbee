use super::super::*;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_state::worktree_launch::WorktreeStage;
use crate::workbench_state::worktree_launch::test_support::discovery;
use crate::workbench_state::worktree_launch::{WorktreeEdit, WorktreeMode, WorktreeToken};
use crate::{
    tui_hit_map::{FrameHitMap, HitMapBuilder, HitTarget, ModalControl},
    tui_theme::Role,
};
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchRequestId, WorktreeSource};
use ratatui::{Terminal, backend::TestBackend, buffer::Buffer, style::Modifier};

/// A checkout path as the forms show it: Windows with its own separator, POSIX as reported.
fn shown(path: &str) -> String {
    if cfg!(windows) {
        path.replace('/', "\\")
    } else {
        path.to_owned()
    }
}

pub(in crate::workbench_client::ui) fn ready(mode: WorktreeMode) -> WorkbenchClientUi {
    ready_with_project(mode, true)
}
fn ready_with_project(mode: WorktreeMode, with_project: bool) -> WorkbenchClientUi {
    let (mut ui, _, clock, _) = super::super::tests::workspace_setup::ready(with_project);
    let p = ui
        .state
        .as_ref()
        .unwrap()
        .worktree_preparation(
            mode,
            1,
            WorktreeToken::for_test(0),
            OperationDeadlines::from_sample(clock.now()).unwrap(),
        )
        .unwrap();
    assert!(ui.worktrees.launcher.open(p));
    let p = ui.worktrees.launcher.preparation().unwrap().clone();
    assert!(ui.worktrees.launcher.prepared(
        &p,
        Some(WorktreeSource::Directory {
            path: WorkbenchDirectoryPath::parse("C:/repo").unwrap()
        })
    ));
    let mut listing = discovery();
    listing.worker = p.origin.primary_binding().unwrap().worker_id().clone();
    assert!(
        ui.worktrees
            .launcher
            .discovered(ui.worktrees.launcher.token().unwrap(), Ok(listing))
    );
    ui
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

/// The box never costs the form its window: one too low for both shows the form alone, and the box
/// that nobody sees takes no key.
#[test]
fn a_window_too_low_for_the_box_shows_the_form_without_it() {
    for (height, boxed) in [(24, true), (8, false)] {
        let mut ui = ready(WorktreeMode::Create);
        let mut settings = crate::workbench_client::ui::settings::test_support::settings_snapshot(
            1,
            &orchbee_workbench_protocol::UserSettingsValues::default(),
        );
        settings.worktree_repositories = Some(vec![]);
        ui.observe_worktree_settings(&settings);
        let locale = crate::localization::Locale::EnUs;
        let theme = crate::tui_theme::Theme::rgb_test_dark();
        for edit in [
            WorktreeEdit::NextField,
            WorktreeEdit::Paste("develop"),
            WorktreeEdit::NextField,
        ] {
            draw(&mut ui, locale, 50, height);
            let token = ui.worktrees.launcher.token().unwrap();
            assert!(ui.edit_worktree(token, edit));
        }
        let drawn = draw_frame_with_theme(&mut ui, locale, 50, height, &theme);
        assert!(drawn.text.contains("develop"));
        assert_eq!(
            drawn.text.contains("Setasdefaultforthisrepository"),
            boxed,
            "{height}"
        );
        assert_eq!(
            ui.worktrees.launcher.view().unwrap().stage(),
            if boxed {
                WorktreeStage::KeepBase
            } else {
                WorktreeStage::Branch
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
            // A small window drops the margin and spacing before it refuses.
            (50, 10, true),
            (40, 6, false),
            (12, 3, false),
        ] {
            for theme in [
                crate::tui_theme::Theme::terminal_native(),
                crate::tui_theme::Theme::rgb_test_dark(),
                crate::tui_theme::Theme::orchbee_light(),
                crate::tui_theme::Theme::orchbee_dark(),
            ] {
                let mut ui = ready(WorktreeMode::Create);
                let token = ui.worktrees.launcher.token().unwrap();
                let first = draw_with_theme(&mut ui, locale, width, height, &theme);
                let token = if fits {
                    assert!(ui.edit_worktree(token, WorktreeEdit::Paste("feature/猫")));
                    let token = ui.worktrees.launcher.token().unwrap();
                    let drawn = draw_frame_with_theme(&mut ui, locale, width, height, &theme);
                    assert!(drawn.text.contains("feature/猫"));
                    let cancel_label = locale.worktree_cancel_label(WorktreeStage::Branch);
                    let submit_label = locale.worktree_submit_label(WorktreeMode::Create);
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
                    assert!(target_count(ModalControl::Field(1)) > 0);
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
                let plan = ui.worktrees.launcher.confirm(
                    token,
                    WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap(),
                    &origin,
                    crate::localization::Locale::EnUs,
                );
                assert_eq!(plan.is_some(), fits);
                assert!(ui.mailbox.as_ref().unwrap().try_recv().unwrap().is_none());
            }
        }
    }
}

#[test]
fn an_admitted_worktree_surface_suspends_at_small_geometry_and_resumes_in_place() {
    let mut ui = ready(WorktreeMode::Create);
    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("feature/preserved")));
    let token = ui.worktrees.launcher.token().unwrap();
    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    let before = ui.worktrees.launcher.view().unwrap().branch().to_owned();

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
    assert_eq!(ui.worktrees.launcher.view().unwrap().branch(), before);
    ui.submit_worktree(token);
    assert!(ui.worktrees.launcher.operation().is_none());

    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    assert!(ui.edit_worktree(token, WorktreeEdit::Append("-resumed")));
    assert_eq!(
        ui.worktrees.launcher.view().unwrap().branch(),
        "feature/preserved-resumed"
    );
}

#[test]
fn worktree_capture_claim_tracks_visibility_and_context_keeps_live_frame_continuity() {
    let mut ui = ready(WorktreeMode::Create);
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
fn worktree_checkout_picker_windows_selection_and_disambiguates_duplicate_branches_by_path() {
    let mut ui = ready(WorktreeMode::Open);
    draw(&mut ui, crate::localization::Locale::ZhCn, 80, 24);
    let token = ui.worktrees.launcher.token().unwrap();
    assert!(ui.edit_worktree(token, WorktreeEdit::Next));
    let text = draw(&mut ui, crate::localization::Locale::ZhCn, 80, 24);
    assert!(text.contains(&shown("C:/trees/猫")));
    let view = ui.view();
    assert_eq!(view.worktree().unwrap().selected(), 1);
}

#[test]
fn reading_the_repository_is_stated_only_until_the_checkout_picker_is_drawn() {
    use crate::localization::Locale;
    for (locale, reading) in [
        (Locale::EnUs, "Reading repository…"),
        (Locale::ZhCn, "正在读取仓库…"),
    ] {
        let (mut ui, _, clock, _) = super::super::tests::workspace_setup::ready(true);
        let p = ui
            .state
            .as_ref()
            .unwrap()
            .worktree_preparation(
                WorktreeMode::Open,
                1,
                WorktreeToken::for_test(0),
                OperationDeadlines::from_sample(clock.now()).unwrap(),
            )
            .unwrap();
        assert!(ui.worktrees.launcher.open(p));
        assert_eq!(ui.view().status(locale, 80).text, reading);
        let p = ui.worktrees.launcher.preparation().unwrap().clone();
        assert!(ui.worktrees.launcher.prepared(
            &p,
            Some(WorktreeSource::Directory {
                path: WorkbenchDirectoryPath::parse("C:/repo").unwrap()
            })
        ));
        assert_eq!(ui.view().status(locale, 80).text, reading);
        let mut listing = discovery();
        listing.worker = p.origin.primary_binding().unwrap().worker_id().clone();
        assert!(
            ui.worktrees
                .launcher
                .discovered(ui.worktrees.launcher.token().unwrap(), Ok(listing))
        );
        assert_eq!(
            ui.view().worktree().unwrap().stage(),
            WorktreeStage::Checkout
        );
        let text = draw(&mut ui, locale, 80, 24);
        assert!(
            text.contains(&shown("C:/trees/猫")),
            "the picker list is drawn"
        );
        assert_ne!(ui.view().status(locale, 80).text, reading);
        assert!(!text.contains(&reading.replace(' ', "")));
    }
}
#[test]
fn a_geometry_change_revokes_the_draw_without_submitting_or_changing_source() {
    let mut ui = ready(WorktreeMode::Create);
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
            .confirm(
                ui.worktrees.launcher.token().unwrap(),
                WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap(),
                &origin,
                crate::localization::Locale::EnUs,
            )
            .is_none()
    );
    assert_eq!(ui.state.as_ref().unwrap().desired(), old.as_ref());
}

#[test]
fn hidden_completion_reopens_the_same_receipt_without_new_preparation_or_focus() {
    for mode in [WorktreeMode::Create, WorktreeMode::Open] {
        let mut ui = ready(WorktreeMode::Open);
        draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
        let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
        let operation = WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap();
        let token = ui.worktrees.launcher.token().unwrap();
        let plan = ui
            .worktrees
            .launcher
            .confirm(
                token,
                operation.clone(),
                &origin,
                crate::localization::Locale::EnUs,
            )
            .unwrap();
        ui.dismiss_worktree(token);
        assert!(!ui.worktrees.launcher.visible());
        assert!(
            ui.worktrees.launcher.start_settled(
                &operation,
                Ok(
                    orchbee_workbench_protocol::WorkbenchWorktreeOutcome::Available {
                        project_id: plan.project,
                        attempt: 1,
                        status: Box::new(
                            orchbee_workbench_protocol::WorktreeOperationStatus::Opened {
                                checkout: orchbee_workbench_protocol::WorktreeCheckoutFacts {
                                    repository_root: WorkbenchDirectoryPath::parse("C:/repo")
                                        .unwrap(),
                                    common_directory: WorkbenchDirectoryPath::parse("C:/repo/.git")
                                        .unwrap(),
                                    path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
                                    branch: None,
                                    dirty: false,
                                },
                                workspace_id:
                                    orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                                        &format!("{:032x}", 80),
                                    )
                                    .unwrap(),
                                reused: true,
                                terminal_outcome: None,
                            }
                        ),
                    }
                ),
            )
        );
        assert_eq!(
            ui.request_worktree(mode),
            ClientActionDisposition::DismissNavigator
        );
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
    let mut ui = ready_with_project(WorktreeMode::Open, false);
    draw(&mut ui, crate::localization::Locale::EnUs, 80, 24);
    let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
    let operation = WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap();
    let token = ui.worktrees.launcher.token().unwrap();
    let plan = ui
        .worktrees
        .launcher
        .confirm(
            token,
            operation.clone(),
            &origin,
            crate::localization::Locale::EnUs,
        )
        .unwrap();
    assert!(plan.project.is_none());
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
            let (mut ui, _, clock, _) = super::super::tests::workspace_setup::ready(true);
            let p = ui
                .state
                .as_ref()
                .unwrap()
                .worktree_preparation(
                    WorktreeMode::Open,
                    1,
                    WorktreeToken::for_test(0),
                    OperationDeadlines::from_sample(clock.now()).unwrap(),
                )
                .unwrap();
            assert!(ui.worktrees.launcher.open(p));
            let p = ui.worktrees.launcher.preparation().unwrap().clone();
            if notice == WorktreeNotice::SourceUnavailable {
                assert!(ui.worktrees.launcher.prepared(&p, None));
            } else {
                assert!(ui.worktrees.launcher.prepared(
                    &p,
                    Some(WorktreeSource::Directory {
                        path: WorkbenchDirectoryPath::parse("C:/repo").unwrap()
                    })
                ));
                let token = ui.worktrees.launcher.token().unwrap();
                assert!(ui.worktrees.launcher.discovered(token, Err(notice)));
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
    let mut ui = ready_with_project(WorktreeMode::Open, false);
    draw(&mut ui, Locale::EnUs, 80, 24);
    let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
    let operation = WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap();
    let token = ui.worktrees.launcher.token().unwrap();
    ui.worktrees
        .launcher
        .confirm(
            token,
            operation.clone(),
            &origin,
            crate::localization::Locale::EnUs,
        )
        .unwrap();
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
            "Keeps branch same.",
            "Cancel",
            "Remove",
        ),
        (
            crate::localization::Locale::ZhCn,
            "移除工作树？",
            "保留分支 same。",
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
                let (launcher, origin, _) =
                    crate::workbench_state::worktree_launch::test_support::removal::fixture();
                let mut ui = ready(WorktreeMode::Open);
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
                    assert!(!ui.worktrees.launcher.sidebar_open_ready());
                    assert!(
                        ui.worktrees
                            .launcher
                            .confirm(
                                token,
                                WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap(),
                                &origin,
                                crate::localization::Locale::EnUs
                            )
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
            ui.request_worktree(WorktreeMode::Open),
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
                    "Git 不认得这个目录是工作树，"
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
                    "app.exe 正在使用这个工作树中的文件。"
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
        ui.request_worktree(WorktreeMode::Open),
        ClientActionDisposition::DismissNavigator
    );
    assert_eq!(
        ui.worktrees.launcher.operation().unwrap().plan.operation_id,
        plan.operation_id
    );

    // After the Workspace closed elsewhere, Close and W both discard the stale receipt.
    let target = plan.removal.as_ref().unwrap().workspace_id.clone();
    for hidden in [false, true] {
        let (launcher, ..) = failed_removal(removal::failure(1, true));
        let mut ui = ready(WorktreeMode::Open);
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
            ui.request_worktree(WorktreeMode::Open);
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
        assert_eq!(ui.worktrees.launcher.notice(), WorktreeNotice::Pending);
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

/// The worktree rows of every Workspace's menu, W and O all start from this origin. They were gray
/// and refused for as long as the Panel in front showed an ended terminal, a file or a page.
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
fn worktree_keys_in_a_workspace_without_a_ready_view_say_why_and_start_nothing() {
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
    for mode in [WorktreeMode::Create, WorktreeMode::Open] {
        assert_eq!(
            ui.request_worktree(mode),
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
}
