pub(in crate::workbench_client::ui) use super::super::test_support::quick_workspace::empty_ui;
use super::super::test_support::quick_workspace::{no_workspace, rendered_area, rendered_rows};
use super::super::test_support::workspace_setup::finish_project;
use super::super::tests::workspace_setup::{
    finish_preparation, finish_preparation_with_directory, ready,
};
use super::super::*;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_state::workspace_setup::{SetupEdit, SetupStage};
use orchbee_workbench_protocol::Snapshot;

#[test]
fn ordinary_workspace_entry_launches_the_prepared_directory_without_a_review() {
    use orchbee_workbench_protocol::WorkbenchAction;
    let (mut ui, mailbox, clock, snapshot) = no_workspace();
    ui.apply_client_action(ClientAction::RequestQuickWorkspace);
    finish_preparation(&mut ui, &mailbox, &clock, &snapshot, false);
    assert!(
        ui.view().setup_draft().is_none(),
        "quick creation never presents a review"
    );
    assert!(ui.view().workspace_creation_preview().unwrap().current);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("single Workspace launch")
    };
    let expected = "C:/项目 space";
    assert!(
        matches!(&marker.0.command.action, WorkbenchAction::WorkspaceLaunch { options, .. }
        if options.cwd.as_ref().unwrap().as_str() == expected)
    );
    assert!(mailbox.try_recv().unwrap().is_none());
}

/// A Project made by its name alone has no Workspace to start beside, and the one in front belongs to
/// other work: its first one starts in this computer's home folder.
#[test]
fn the_first_workspace_of_a_new_project_starts_in_the_home_folder() {
    use crate::workbench_state::workspace_setup::quick::QuickPlace;
    let (mut ui, mailbox, clock, mut snapshot) = ready(false);
    ui.host.home_environment = vec![("USERPROFILE".into(), r"C:\Users\ada".into())];
    ui.apply_client_action(ClientAction::RequestProjectCreate);
    let project_id = finish_project(&mut ui, &mailbox, &clock, &mut snapshot);

    ui.apply_client_action(ClientAction::RequestFirstWorkspace(project_id.clone()));
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("read-only preparation")
    };
    let target = marker.quick_preparation().unwrap().target.as_ref().unwrap();
    assert_eq!(target.project_id(), Some(&project_id));
    let Some(QuickPlace::Folder(home)) = target.place() else {
        panic!("a folder, not the Workspace in front")
    };
    assert_eq!(
        (home.path.as_str(), &home.machine),
        (r"C:\Users\ada", &None)
    );
}

#[test]
fn directory_review_prepares_without_launching_and_submits_only_the_visible_edited_path() {
    use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchDirectoryPath};
    let (mut ui, mailbox, clock, snapshot) = no_workspace();
    assert_eq!(
        ui.apply_client_action(ClientAction::RequestWorkspaceAtDirectory),
        ClientActionDisposition::LayoutChanged
    );
    finish_preparation_with_directory(
        &mut ui,
        &mailbox,
        &clock,
        &snapshot,
        false,
        Some(WorkbenchDirectoryPath::parse("C:/旧目录 项目").unwrap()),
    );
    assert!(mailbox.try_recv().unwrap().is_none());
    let draft = ui.view().setup_draft().unwrap();
    assert_eq!(draft.stage(), SetupStage::QuickDirectory);
    assert_eq!(draft.text(), "C:/旧目录 项目");
    let token = draft.token();
    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    ui.edit_setup_draft(
        token,
        SetupEdit::Line(crate::terminal_text::line_editor::LineKey::KillToStart),
    );
    ui.edit_setup_draft(token, SetupEdit::Paste("C:/第二个 项目"));
    ui.submit_setup_draft(token);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("single Workspace launch")
    };
    assert!(
        matches!(&marker.0.command.action, WorkbenchAction::WorkspaceLaunch { options, .. }
        if options.cwd.as_ref().unwrap().as_str() == "C:/第二个 项目")
    );
    assert!(ui.view().workspace_creation_preview().unwrap().current);
    assert!(ui.view().setup_draft().is_none());
}

/// The Worker names why it refused a directory, so the review reopens with the typed fields and
/// shows that cause beside the directory until the text changes, without blocking a retry.
#[test]
fn refused_directory_reopens_the_review_with_the_typed_text_and_the_server_cause() {
    use crate::localization::FieldError;
    use crate::workbench_state::workspace_setup::SetupResult;
    use orchbee_workbench_protocol::WorkbenchDirectoryPath;
    let (mut ui, mailbox, clock, snapshot) = no_workspace();
    ui.apply_client_action(ClientAction::RequestWorkspaceAtDirectory);
    finish_preparation_with_directory(
        &mut ui,
        &mailbox,
        &clock,
        &snapshot,
        false,
        Some(WorkbenchDirectoryPath::parse("C:/旧目录 项目").unwrap()),
    );
    let token = ui.view().setup_draft().unwrap().token();
    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    ui.edit_setup_draft(
        token,
        SetupEdit::Line(crate::terminal_text::line_editor::LineKey::KillToStart),
    );
    ui.edit_setup_draft(token, SetupEdit::Paste("C:/missing"));
    ui.submit_setup_draft(token);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("single Workspace launch")
    };
    let operation = marker.0.clone();
    assert!(ui.view().setup_draft().is_none());
    assert_eq!(
        mailbox.mark_setup_in_flight(&operation).unwrap(),
        MutationResult::Applied
    );
    assert!(mailbox.retain_setup_not_applied(&operation));
    let wait = mailbox
        .publish_setup_result_before(
            operation,
            SetupResult::DirectoryRefused(FieldError::DirectoryMissing),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());

    let draft = ui.view().setup_draft().expect("the refused review reopens");
    assert_eq!(draft.stage(), SetupStage::QuickDirectory);
    assert_eq!(draft.quick_text(true), "C:/missing");
    assert_eq!(
        draft.shown_field_errors()[1],
        Some(FieldError::DirectoryMissing)
    );
    assert_eq!(
        draft.field_errors()[1],
        None,
        "the cause never blocks a retry"
    );
    let token = draft.token();
    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    ui.edit_setup_draft(token, SetupEdit::Append("2"));
    assert_eq!(
        ui.view().setup_draft().unwrap().shown_field_errors()[1],
        None
    );
}

#[test]
fn cancelling_directory_review_keeps_the_source_and_submits_nothing() {
    let (mut ui, mailbox, clock, snapshot) = no_workspace();
    let source = ui.state.as_ref().unwrap().cache().clone();
    ui.apply_client_action(ClientAction::RequestWorkspaceAtDirectory);
    finish_preparation(&mut ui, &mailbox, &clock, &snapshot, false);
    let token = ui.view().setup_draft().unwrap().token();
    ui.cancel_setup_draft(token);
    assert!(mailbox.try_recv().unwrap().is_none());
    assert!(ui.view().setup_draft().is_none());
    assert_eq!(ui.state.as_ref().unwrap().cache(), &source);
}

#[test]
fn empty_compatibility_create_tab_uses_workspace_launch_and_cancel_never_resurrects_a_terminal() {
    for cancelled in [false, true] {
        let (mut ui, mailbox, clock, snapshot) = no_workspace();
        ui.apply_client_action(ClientAction::CreateTab);
        finish_preparation(&mut ui, &mailbox, &clock, &snapshot, cancelled);
        if cancelled {
            assert!(ui.view().no_current_workspace());
            assert!(mailbox.try_recv().unwrap().is_none());
        } else {
            let lease = mailbox.try_recv().unwrap().unwrap();
            assert!(
                matches!(lease.record(), QueuedCommand::WorkspaceSetup(marker)
                if matches!(marker.0.command.action, WorkbenchAction::WorkspaceLaunch { .. }))
            );
        }
        assert_eq!(
            ui.state.as_ref().unwrap().cache().canonical_snapshot(),
            &snapshot
        );
        mailbox.close(CarrierFailure::Closed);
    }
}

#[test]
fn no_workspace_screen_holds_the_two_ways_to_start_and_nothing_else_across_size_tiers() {
    use crate::{
        client_view::ClientView,
        localization::Locale,
        tui_hit_map::{HitMapBuilder, HitTarget},
        tui_theme::Theme,
    };
    use ratatui::{Terminal, backend::TestBackend, layout::Rect};
    let (ui, mailbox, _, _) = no_workspace();
    for available in [false, true] {
        for locale in [Locale::EnUs, Locale::ZhCn] {
            for theme in [Theme::terminal_native(), Theme::rgb_test_dark()] {
                for (width, height) in [(80, 24), (120, 40), (80, 18), (50, 10), (19, 4)] {
                    let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
                    let mut view = ClientView::new(width);
                    view.machines.available = available;
                    let areas = crate::tui_layout::project_shell_areas(
                        Rect::new(0, 0, width, height),
                        view.sidebar_surface(),
                    );
                    let mut hits = HitMapBuilder::new();
                    terminal
                        .draw(|frame| {
                            crate::tui_render::render_terminal_shell(
                                frame,
                                &view,
                                locale,
                                Some(ui.view()),
                                &theme,
                                &mut hits,
                            );
                        })
                        .unwrap();
                    let text = rendered_rows(terminal.backend().buffer());
                    let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
                    let expected: String = locale
                        .no_current_workspace()
                        .chars()
                        .filter(|c| !c.is_whitespace())
                        .collect();
                    assert!(
                        !compact.contains(&expected),
                        "{width}x{height} machines={available}: {text}"
                    );
                    assert!(!text.contains("Standalone terminal"), "{text}");
                    assert!(!text.contains("独立终端"), "{text}");
                    let hits = hits.finish();
                    let presentable = areas.tier != crate::tui_layout::ViewportTier::TooSmall;
                    let has_target = |target: HitTarget| {
                        (0..height)
                            .flat_map(|y| (0..width).map(move |x| (x, y)))
                            .any(|(x, y)| hits.hit_target_at(x, y) == Some(&target))
                    };
                    assert!(!has_target(HitTarget::MenuButton));
                    if available {
                        for target in [
                            HitTarget::CreateMenu(None),
                            HitTarget::SearchButton,
                            HitTarget::SettingsButton,
                        ] {
                            assert_eq!(has_target(target), areas.sidebar.is_some());
                        }
                    }
                    for target in [HitTarget::NewWorkspaceButton, HitTarget::NewProjectButton] {
                        assert_eq!(has_target(target), presentable, "{text}");
                    }
                    if presentable {
                        for y in areas.panel.y..areas.status.y {
                            for x in areas.panel.x..areas.panel.right() {
                                if areas
                                    .sidebar
                                    .is_some_and(|sidebar| sidebar.area.contains((x, y).into()))
                                    || matches!(
                                        hits.hit_target_at(x, y),
                                        Some(
                                            HitTarget::NewWorkspaceButton
                                                | HitTarget::NewProjectButton
                                        )
                                    )
                                {
                                    continue;
                                }
                                assert_eq!(
                                    terminal.backend().buffer()[(x, y)].symbol(),
                                    " ",
                                    "{width}x{height} at ({x},{y}): {text}"
                                );
                                assert!(
                                    hits.hit_target_at(x, y).is_none(),
                                    "empty content cannot expose a stale target"
                                );
                            }
                        }
                    }
                }
            }
        }
    }
    mailbox.close(CarrierFailure::Closed);
}

#[test]
fn effective_create_binding_invokes_workspace_or_canonical_tab_with_guidance_only_for_the_latter() {
    use crate::{
        client_view::{ClientView, KeyCode, KeyEvent, Modifiers, PrefixInput},
        localization::Locale,
        tui_hit_map::HitMapBuilder,
        tui_theme::Theme,
    };
    use orchbee_user_settings::keys::{KeyChord, KeyOverride, KeySettings, KeyTrigger};
    use orchbee_workbench_protocol::{
        Directory, WorkbenchDirectoryId, WorkbenchDirectoryPath, WorkerId,
    };
    use ratatui::{Terminal, backend::TestBackend};
    let chord = |key: &str, ctrl| KeyChord {
        key: key.into(),
        ctrl,
        alt: false,
        shift: false,
        super_key: false,
    };
    for canonical in [false, true] {
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let mut snapshot = if canonical {
                super::super::tests::membership::canonical_snapshot(0, 1)
            } else {
                super::super::tests::membership::snapshot(0, 1)
            };
            if canonical {
                let directory_id = WorkbenchDirectoryId::parse(&format!("{:032x}", 7100)).unwrap();
                snapshot.navigation.workspaces[0].primary_directory_id = Some(directory_id.clone());
                snapshot.navigation.directories.push(Directory {
                    directory_id,
                    worker_id: WorkerId::parse(&format!("{:032x}", 7101)).unwrap(),
                    path: WorkbenchDirectoryPath::parse("C:/workspace").unwrap(),
                    machine: None,
                });
            } else {
                snapshot.navigation.workspaces.clear();
                snapshot.navigation.workspace_order.clear();
                snapshot.terminal_contexts.clear();
            }
            let (mut ui, mailbox, clock, snapshot) = empty_ui(snapshot);
            assert_eq!(ui.view().no_current_workspace(), !canonical);
            let mut view = ClientView::new(120);
            view.configure_keys(&KeySettings {
                commands: Vec::new(),
                prefix: chord("a", true),
                overrides: vec![KeyOverride {
                    action: "new_tab",
                    triggers: vec![KeyTrigger {
                        prefix: true,
                        chord: chord("n", false),
                    }],
                }],
            });
            let mut terminal = Terminal::new(TestBackend::new(120, 40)).unwrap();
            terminal
                .draw(|frame| {
                    crate::tui_render::render_terminal_shell(
                        frame,
                        &view,
                        locale,
                        Some(ui.view()),
                        &Theme::terminal_native(),
                        &mut HitMapBuilder::new(),
                    );
                })
                .unwrap();
            let buffer = terminal.backend().buffer();
            let text = rendered_rows(buffer);
            let areas = crate::tui_layout::project_shell_areas(buffer.area, view.sidebar_surface());
            // The status overlays the panel's final row; it is not authored empty-state content.
            let main = ratatui::layout::Rect::new(
                areas.panel.x,
                areas.panel.y,
                areas.panel.width,
                areas.status.y.saturating_sub(areas.panel.y),
            );
            let main_text = rendered_area(buffer, main);
            assert_eq!(
                main_text.contains(&format!(
                    "{} {}",
                    crate::terminal_events::keys::host_label("Ctrl+a n"),
                    crate::action_menu::MenuAction::NewTab.title(locale)
                )),
                canonical,
                "{text}"
            );
            if !canonical {
                assert!(!text.contains(locale.status().create_tab), "{text}");
            }
            assert!(
                !text.contains(&crate::terminal_events::keys::host_label("Ctrl+b c")),
                "{text}"
            );
            let prefix = view.decide(PrefixInput::Key(KeyEvent::press(
                KeyCode::Char('a'),
                Modifiers::CTRL,
            )));
            view.commit(prefix, ClientActionDisposition::KeepNavigator);
            let transition = view.decide(PrefixInput::Key(KeyEvent::press(
                KeyCode::Char('n'),
                Modifiers::NONE,
            )));
            let action = transition.action().unwrap();
            assert_eq!(action, ClientAction::CreateTab);
            let disposition = ui.apply_client_action(action);
            view.commit(transition, disposition);
            assert_eq!(view.project_quick_entry_pending(), !canonical);
            if canonical {
                let lease = mailbox.try_recv().unwrap().unwrap();
                let QueuedCommand::Create(marker) = lease.record() else {
                    panic!("empty canonical Tab Create");
                };
                assert_eq!(
                    marker.operation().origin(),
                    crate::workbench_state::CreateOriginKind::Empty
                );
            } else {
                finish_preparation(&mut ui, &mailbox, &clock, &snapshot, false);
                let lease = mailbox.try_recv().unwrap().unwrap();
                assert!(
                    matches!(lease.record(), QueuedCommand::WorkspaceSetup(marker)
                    if matches!(marker.0.command.action, WorkbenchAction::WorkspaceLaunch { .. }))
                );
            }
            mailbox.close(CarrierFailure::Closed);
        }
    }
}

fn prepare(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &TestClock,
    snapshot: &Snapshot,
    cancelled: bool,
) {
    assert!(ui.request_quick_workspace());
    finish_preparation(ui, mailbox, clock, snapshot, cancelled);
}

#[test]
fn quick_workspace_late_preparation_after_escape_preserves_the_original_terminal_without_mutation()
{
    let (mut ui, mailbox, clock, snapshot) = super::super::tests::workspace_setup::ready(false);
    let old = ui.state.as_ref().unwrap().desired().cloned();
    prepare(&mut ui, &mailbox, &clock, &snapshot, true);
    assert!(ui.view().setup_draft().is_none());
    assert_eq!(ui.state.as_ref().unwrap().desired(), old.as_ref());
    assert!(ui.state.as_ref().unwrap().cache().projects().is_empty());
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn workspace_create_and_quick_launch_submit_one_ungrouped_shell_without_a_project_form() {
    for with_project in [false, true] {
        for action in [
            ClientAction::RequestWorkspaceCreate,
            ClientAction::RequestQuickWorkspace,
        ] {
            let (mut ui, mailbox, clock, snapshot) =
                super::super::tests::workspace_setup::ready(with_project);
            ui.apply_client_action(action);
            finish_preparation(&mut ui, &mailbox, &clock, &snapshot, false);
            let lease = mailbox.try_recv().unwrap().unwrap();
            let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
                panic!("WorkspaceLaunch")
            };
            assert_eq!(marker.0.command.expected_revision, snapshot.revision);
            assert!(matches!(&marker.0.command.action,
                WorkbenchAction::WorkspaceLaunch { placement: orchbee_workbench_protocol::WorkspacePlacement::Ungrouped {}, label, options, launch: None, profile: None, .. }
                if label.as_str() == "项目 space" && options.cwd.as_ref().unwrap().as_str() == "C:/项目 space"));
            assert_eq!(
                ui.state.as_ref().unwrap().cache().canonical_snapshot(),
                &snapshot
            );
            assert!(ui.view().setup_draft().is_none());
            assert!(!ui.request_quick_workspace());
            assert!(mailbox.try_recv().unwrap().is_none());
            assert!(ui.state.as_ref().unwrap().invariant_holds());
            mailbox.close(CarrierFailure::WorkerExited);
        }
    }
}

#[test]
fn quick_workspace_missing_prepared_directory_refuses_without_creating_or_leaving_the_source() {
    let (mut ui, mailbox, clock, snapshot) = super::super::tests::workspace_setup::ready(false);
    let source = ui.state.as_ref().unwrap().desired().cloned();
    assert!(ui.request_quick_workspace());
    finish_preparation_with_directory(&mut ui, &mailbox, &clock, &snapshot, false, None);
    assert!(ui.view().setup_draft().is_none());
    assert_eq!(ui.view().setup_status(), Some(SetupStatus::NotApplied));
    assert_eq!(ui.state.as_ref().unwrap().desired(), source.as_ref());
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn workspace_at_directory_launches_only_from_a_drawn_review_in_either_locale() {
    use crate::{
        client_view::ClientView, localization::Locale, tui_hit_map::HitMapBuilder, tui_theme::Role,
    };
    use orchbee_workbench_protocol::{
        Directory, WorkbenchDirectoryId, WorkbenchDirectoryPath, WorkerId,
    };
    use ratatui::{Terminal, backend::TestBackend};
    // A second known Workspace directory lists below the prepared one.
    let mut known = super::super::tests::membership::snapshot(1, 1);
    let directory_id = WorkbenchDirectoryId::parse(&format!("{:032x}", 7200)).unwrap();
    known.navigation.workspaces[0].primary_directory_id = Some(directory_id.clone());
    known.navigation.directories.push(Directory {
        directory_id,
        worker_id: WorkerId::parse(&format!("{:032x}", 7201)).unwrap(),
        path: WorkbenchDirectoryPath::parse("C:/Desktop").unwrap(),
        machine: None,
    });
    let theme = crate::tui_theme::Theme::rgb_test_dark();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        // A host too small for the review creates nothing; Enter cannot accept unseen defaults.
        for (width, height, drawn) in [(120, 40, true), (80, 24, true), (16, 8, false)] {
            let (mut ui, mailbox, clock, snapshot) =
                super::super::tests::workspace_setup::ready_snapshot(known.clone());
            ui.apply_client_action(ClientAction::RequestWorkspaceAtDirectory);
            finish_preparation(&mut ui, &mailbox, &clock, &snapshot, false);
            assert!(
                mailbox.try_recv().unwrap().is_none(),
                "the review creates nothing before it is accepted"
            );
            let token = ui.view().setup_draft().unwrap().token();
            let choices: Vec<_> = ui
                .view()
                .setup_draft()
                .unwrap()
                .directory_choices()
                .iter()
                .map(|path| path.as_str().to_owned())
                .collect();
            let mut hits = HitMapBuilder::new();
            let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
            let mut receipt = DrawReceipt::default();
            terminal
                .draw(|frame| {
                    receipt = crate::tui_render::render_terminal_shell(
                        frame,
                        &ClientView::new(width),
                        locale,
                        Some(ui.view()),
                        &theme,
                        &mut hits,
                    );
                })
                .unwrap();
            assert_eq!(
                receipt.editing_cursor_shown(),
                drawn,
                "{locale:?} {width}x{height}: the directory field is editable only when drawn"
            );
            let map = hits.finish();
            if drawn {
                use crate::tui_hit_map::HitTarget;
                use crate::tui_hit_map::ModalControl;
                let submit_y = (0..height)
                    .find(|y| {
                        (0..width).any(|x| {
                            matches!(
                                map.hit_target_at(x, *y),
                                Some(HitTarget::Setup {
                                    control: ModalControl::Submit,
                                    ..
                                })
                            )
                        })
                    })
                    .unwrap();
                assert_eq!(choices, ["C:/项目 space", "C:/Desktop"]);
                let buffer = terminal.backend().buffer();
                for (index, path) in choices.iter().enumerate() {
                    let (x, y) = (0..height)
                        .flat_map(|y| (0..width).map(move |x| (x, y)))
                        .find(|(x, y)| matches!(
                            map.hit_target_at(*x, *y), Some(HitTarget::Setup { control: ModalControl::Choice(choice), .. }) if *choice == index
                        ))
                        .expect("every displayed candidate retains its own hit row");
                    assert!(
                        y + 1 < submit_y,
                        "candidate and action rows must be disjoint"
                    );
                    let mut line = String::new();
                    let mut column = 0;
                    while column < width {
                        let symbol = buffer[(column, y)].symbol();
                        line.push_str(symbol);
                        column += u16::try_from(crate::terminal_text::display_width(symbol).max(1))
                            .unwrap();
                    }
                    // The row names its folder and leaves the whole path to the field.
                    let folder = path.rsplit('/').next().unwrap();
                    assert!(
                        line.contains(folder) && !line.contains(path.as_str()),
                        "{line}"
                    );
                    // Only the folder the field holds carries the cursor and selection fill.
                    let selected = index == 0;
                    assert_eq!(
                        buffer[(x, y)].symbol() == theme.glyphs.navigation_marker,
                        selected,
                        "{line}"
                    );
                    assert_eq!(
                        buffer[(x, y)].bg == theme.style(Role::SurfaceSelection).bg.unwrap(),
                        selected,
                        "{line}"
                    );
                }
            }
            ui.after_close_draw(receipt);
            assert!(mailbox.try_recv().unwrap().is_none());
            ui.submit_setup_draft(token);
            if !drawn {
                assert!(mailbox.try_recv().unwrap().is_none());
                mailbox.close(CarrierFailure::WorkerExited);
                continue;
            }
            assert!(ui.view().setup_draft().is_none());
            let lease = mailbox.try_recv().unwrap().unwrap();
            assert!(
                matches!(lease.record(), QueuedCommand::WorkspaceSetup(marker)
                if matches!(marker.0.command.action, WorkbenchAction::WorkspaceLaunch { .. }))
            );
            assert!(mailbox.try_recv().unwrap().is_none());
            mailbox.close(CarrierFailure::WorkerExited);
        }
    }
}

// The empty-location Create Tab fallback must refuse before it queues directory preparation.
#[test]
fn unsupported_directory_entry_never_queues_preparation_or_creates_a_draft() {
    use crate::tui_capabilities::{Capabilities, Capability};
    for action in [ClientAction::RequestQuickWorkspace, ClientAction::CreateTab] {
        let (mut ui, mailbox, _, _) = no_workspace();
        ui.capabilities = Capabilities::none();
        assert_eq!(
            ui.apply_client_action(action),
            ClientActionDisposition::KeepNavigator
        );
        assert_eq!(
            ui.view().notice(),
            Some(WorkbenchClientNotice::Unsupported(
                Capability::DirectoryInput
            ))
        );
        assert!(ui.view().setup_draft().is_none());
        assert!(ui.view().workspace_creation_preview().is_none());
        assert!(mailbox.try_recv().unwrap().is_none());
    }
}
