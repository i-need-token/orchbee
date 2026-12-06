//! The client half of the Tab rename editor's scenarios: a host's tests run it over their own
//! composition while their fake Server answers the one rename as a [`RenameResponse`] says and
//! keeps a [`RenameRecord`] of what it receives.

use super::super::DrawReceipt;
use super::{ComposedClient, RenameResponse, TestResult, spin, spin_with_draw};
use crate::{
    client_view::{ClientAction, ClientView},
    localization::{DisplayPhase, Locale, RefreshStatus, TerminalStatus},
    terminal_input::{DispatchOutcome, InputDispatcher},
    tui_hit_map::HitMapBuilder,
    tui_render::render_terminal_shell,
    tui_theme::Theme,
};
use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchCommand, WorkbenchRevision};
use ratatui::{Terminal, backend::TestBackend};
use std::{
    io,
    sync::{
        Mutex,
        atomic::{AtomicBool, AtomicU8, Ordering},
    },
    time::{Duration, Instant},
};

/// What a host's fake Server records while it serves a rename scenario.
pub(in crate::workbench_client) struct RenameRecord<'a> {
    /// The Workbench commands it received.
    pub(in crate::workbench_client) commands: &'a Mutex<Vec<WorkbenchCommand>>,
    /// The terminal input it received.
    pub(in crate::workbench_client) inputs: &'a Mutex<Vec<u8>>,
    /// How many Workbench reads it answered after the rename.
    pub(in crate::workbench_client) snapshots: &'a AtomicU8,
    /// Whether the Client detached from the renamed Tab's terminal.
    pub(in crate::workbench_client) detached: &'a AtomicBool,
    /// Whether the Client acknowledged its first drawn frame of the successor's terminal.
    pub(in crate::workbench_client) successor_ready: &'a AtomicBool,
}

fn input(
    dispatcher: &mut InputDispatcher,
    workbench_client: &mut impl ComposedClient,
    view: &mut ClientView,
    bytes: &[u8],
    now: Instant,
) {
    assert_eq!(
        dispatcher
            .dispatch(
                view,
                bytes,
                workbench_client,
                now,
                |_, _| Ok::<bool, io::Error>(false),
                &mut |_| Ok(())
            )
            .unwrap(),
        DispatchOutcome::Continue
    );
}

fn draw(
    workbench_client: &mut impl ComposedClient,
    view: &ClientView,
    locale: Locale,
    width: u16,
    height: u16,
) -> Result<String, Box<dyn std::error::Error>> {
    draw_frame(workbench_client, view, locale, width, height, None)
}

fn draw_frame(
    workbench_client: &mut impl ComposedClient,
    view: &ClientView,
    locale: Locale,
    width: u16,
    height: u16,
    dispatcher: Option<&mut InputDispatcher>,
) -> Result<String, Box<dyn std::error::Error>> {
    let mut terminal = Terminal::new(TestBackend::new(width, height))?;
    let mut receipt = DrawReceipt::default();
    let mut hits = HitMapBuilder::new();
    terminal.draw(|frame| {
        receipt = render_terminal_shell(
            frame,
            view,
            locale,
            Some(workbench_client.ui().view()),
            &Theme::terminal_native(),
            &mut hits,
        )
    })?;
    // A presented text field places the terminal cursor inside the modal; every
    // other surface leaves it hidden.
    assert_eq!(
        terminal.backend().cursor_visible(),
        receipt.editing_cursor_shown()
    );
    if let Some(dispatcher) = dispatcher {
        dispatcher.publish_hit_map(hits.finish());
    }
    workbench_client.after_close_draw(receipt);
    Ok(terminal
        .backend()
        .buffer()
        .content
        .chunks(usize::from(width))
        .map(|row| {
            let mut line: String = row.iter().map(|cell| cell.symbol()).collect();
            line.push('\n');
            line
        })
        .collect())
}

/// The Server answers the rename as [`RenameResponse::Denied`] says.
pub(in crate::workbench_client) fn actual_localized_draw_and_exact_token_enter_submit_one_unicode_rename(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
    locale: Locale,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    let token = workbench_client
        .ui_mut()
        .rename_input_context()
        .unwrap()
        .token();
    assert!(record.commands.lock().unwrap().is_empty());
    let rendered = draw(workbench_client, &view, locale, 120, 32)?;
    // TestBackend's wide-cell continuation slots contain spaces between Chinese glyphs.
    assert!(
        rendered.replace(' ', "").contains("initial_workspace"),
        "locale={locale:?}\n{rendered}"
    );
    assert_eq!(
        workbench_client
            .ui_mut()
            .rename_input_context()
            .unwrap()
            .token(),
        token
    );
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        "\x15雪😀e\u{301}".as_bytes(),
        now,
    );
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\r\n\x02q",
        now,
    );
    spin(workbench_client, |_| {
        !record.commands.lock().unwrap().is_empty()
    });
    let commands = record.commands.lock().unwrap();
    assert_eq!(commands.len(), 1);
    let WorkbenchAction::TabRename { label, .. } = &commands[0].action else {
        unreachable!()
    };
    assert_eq!(label.as_str(), "雪😀e\u{301}");
    drop(commands);
    assert!(record.inputs.lock().unwrap().is_empty());
    assert!(workbench_client.ui_mut().rename_input_context().is_none());
    Ok(())
}

/// The Server answers the rename as [`RenameResponse::Denied`] says.
pub(in crate::workbench_client) fn input_fault_survives_valid_edits_until_explicit_complete_backspace(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x15\xe2\x08a\x1b[200~B\x1b[201~",
        now,
    );
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft().unwrap().input_fault()
    });
    input(&mut dispatcher, workbench_client, &mut view, b"\r", now);
    assert!(record.commands.lock().unwrap().is_empty());
    input(&mut dispatcher, workbench_client, &mut view, b"\x08", now);
    assert!({
        let view = workbench_client.ui().view();
        !view.rename_draft().unwrap().input_fault()
    });
    input(&mut dispatcher, workbench_client, &mut view, b"\r", now);
    spin(workbench_client, |_| {
        !record.commands.lock().unwrap().is_empty()
    });
    let commands = record.commands.lock().unwrap();
    assert!(
        matches!(&commands[0].action, WorkbenchAction::TabRename {label, ..} if label.as_str() == "a")
    );
    drop(commands);
    assert!(record.inputs.lock().unwrap().is_empty());
    Ok(())
}

/// The Server answers the rename as [`RenameResponse::Denied`] says.
pub(in crate::workbench_client) fn clipped_draw_suspends_draft_and_cancelled_paste_keeps_its_frame_until_the_boundary(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    let token = workbench_client
        .ui_mut()
        .rename_input_context()
        .unwrap()
        .token();
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft().is_some_and(|draft| {
            draft.token() == token
                && draft.interactive()
                && draft.presentation() == crate::tui_presentation::PresentationPhase::Admitted
        })
    });
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x15changed\x1b[D",
        now,
    );
    // Geometry loss suspends an admitted draft without losing its identity or
    // editor. While hidden, the owner swallows edits and submission.
    draw(workbench_client, &view, Locale::EnUs, 12, 6)?;
    assert!(record.commands.lock().unwrap().is_empty());
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft().is_some_and(|draft| {
            draft.token() == token
                && draft.presentation() == crate::tui_presentation::PresentationPhase::Suspended
                && draft
                    .field_window(80)
                    .is_some_and(|field| field.display() == "changed" && field.cursor_column() == 6)
        })
    });
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"blocked\r",
        now,
    );
    assert_eq!(
        workbench_client
            .ui_mut()
            .rename_input_context()
            .unwrap()
            .token(),
        token
    );
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft().is_some_and(|draft| {
            draft
                .field_window(80)
                .is_some_and(|field| field.display() == "changed" && field.cursor_column() == 6)
        })
    });
    assert!(record.commands.lock().unwrap().is_empty());
    assert!(record.inputs.lock().unwrap().is_empty());
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft().is_some_and(|draft| {
            draft.token() == token
                && draft.interactive()
                && draft.presentation() == crate::tui_presentation::PresentationPhase::Admitted
                && draft
                    .field_window(80)
                    .is_some_and(|field| field.display() == "changed" && field.cursor_column() == 6)
        })
    });
    input(&mut dispatcher, workbench_client, &mut view, b"\x1b", now);
    let cancel_boundary = now + Duration::from_millis(100);
    dispatcher.synchronize(&mut view, workbench_client, cancel_boundary, &mut |_| {
        Ok::<_, io::Error>(())
    })?;
    assert!(workbench_client.ui_mut().rename_input_context().is_none());

    // A later packet can arm a fresh draft after explicit local cancellation.
    let later = cancel_boundary + Duration::from_secs(3600);
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        later,
    );
    let token = workbench_client
        .ui_mut()
        .rename_input_context()
        .unwrap()
        .token();
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x15changed",
        later,
    );
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x1b[200~old",
        later,
    );
    workbench_client.surface_action(crate::terminal_input::SurfaceAction::Rename(
        crate::terminal_input::RenameAction::Cancel(token),
    ));
    let quiet = later + Duration::from_secs(3600);
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02q\r\x1b[201~tail",
        quiet,
    );
    assert!(record.commands.lock().unwrap().is_empty());
    assert!(record.inputs.lock().unwrap().is_empty());
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"new",
        quiet + Duration::from_millis(50),
    );
    spin(workbench_client, |_| {
        !record.inputs.lock().unwrap().is_empty()
    });
    assert_eq!(*record.inputs.lock().unwrap(), b"new");
    Ok(())
}

/// The Server answers the rename as [`RenameResponse::Denied`] says.
pub(in crate::workbench_client) fn maximum_atomic_paste_draws_sanitized_cells_but_submits_trimmed_original_scalars(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    let label = format!("{}\x1b\n", "界".repeat(510));
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    draw(workbench_client, &view, Locale::EnUs, 120, 40)?;
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x15\x1b[200~",
        now,
    );
    for byte in label.as_bytes() {
        input(
            &mut dispatcher,
            workbench_client,
            &mut view,
            std::slice::from_ref(byte),
            now,
        );
    }
    assert!({
        let view = workbench_client.ui().view();
        view.rename_draft()
            .unwrap()
            .field_window(80)
            .unwrap()
            .display()
            .is_empty()
    });
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x1b[201~",
        now,
    );
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let rendered = draw(workbench_client, &view, locale, 120, 40)?;
        let displayed: String = rendered
            .chars()
            .filter(|character| matches!(character, '界' | '\u{fffd}'))
            .collect();
        // The field draws only the cursor's window over the projection — a
        // contiguous run of whole graphemes bounded by the inner width —
        // while the raw draft keeps the full text and a submit sends it trimmed.
        let projected = crate::terminal_text::sanitize_terminal_text(&label);
        let tail: String = projected
            .chars()
            .rev()
            .take(10)
            .collect::<String>()
            .chars()
            .rev()
            .collect();
        assert!(displayed.contains(&tail));
        assert!(displayed.matches('界').count() < projected.matches('界').count());
        assert!(!rendered.contains('\x1b'));
    }
    input(&mut dispatcher, workbench_client, &mut view, b"\r", now);
    spin(workbench_client, |_| {
        !record.commands.lock().unwrap().is_empty()
    });
    let commands = record.commands.lock().unwrap();
    assert!(
        matches!(&commands[0].action, WorkbenchAction::TabRename {label: submitted, ..} if submitted.as_str() == label.trim())
    );
    drop(commands);
    Ok(())
}

/// The Server answers the rename as `response` says.
pub(in crate::workbench_client) fn actual_rename_outcomes_install_recover_or_retire_without_replay(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
    response: RenameResponse,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    if !matches!(response, RenameResponse::Unchanged) {
        input(
            &mut dispatcher,
            workbench_client,
            &mut view,
            "\x15 exact 雪 \u{301}".as_bytes(),
            now,
        );
    }
    input(&mut dispatcher, workbench_client, &mut view, b"\r", now);
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        !record.commands.lock().unwrap().is_empty()
            && (workbench_client.ui().rename_receipts_for_test().0.is_none()
                || !workbench_client.connected())
    }));
    let command = record.commands.lock().unwrap()[0].clone();
    assert_eq!(command.expected_revision, WorkbenchRevision::new(1));
    let (_, known, uncertain) = workbench_client.ui().rename_receipts_for_test();
    match response {
        RenameResponse::Unchanged | RenameResponse::TabUnavailable => {
            assert!(known.is_none() && uncertain.is_none());
            assert_eq!(record.snapshots.load(Ordering::SeqCst), 0);
            assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
        }
        RenameResponse::Unknown => {
            assert!(known.is_none());
            assert_eq!(uncertain.unwrap().request_id(), &command.request_id);
            assert!(!workbench_client.connected());
            assert_eq!(record.snapshots.load(Ordering::SeqCst), 0);
        }
        _ => {
            let known = known.unwrap();
            assert_eq!(known.operation().request_id(), &command.request_id);
            assert_eq!(known.revision(), WorkbenchRevision::new(2));
            assert_eq!(record.snapshots.load(Ordering::SeqCst), 1);
            assert!(uncertain.is_none());
            if matches!(
                response,
                RenameResponse::WrongLabel | RenameResponse::LostSnapshot
            ) {
                assert!(!workbench_client.connected());
            } else if matches!(response, RenameResponse::Successor) {
                assert!(spin_with_draw(workbench_client, |workbench_client| {
                    let view = workbench_client.ui().view();
                    view.phase() == DisplayPhase::RetryableAttachUnavailable
                }));
                assert!(record.detached.load(Ordering::SeqCst));
                assert!({
                    let view = workbench_client.ui().view();
                    view.active_position() == Some(1)
                });
            } else if matches!(response, RenameResponse::Removed) {
                assert!(record.detached.load(Ordering::SeqCst));
                assert!({
                    let view = workbench_client.ui().view();
                    view.phase() == DisplayPhase::Empty && view.active_position().is_none()
                });
            } else {
                assert!(!record.detached.load(Ordering::SeqCst));
                assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
            }
        }
    }
    if matches!(response, RenameResponse::Recover) {
        assert!({
            let view = workbench_client.ui().view();
            view.phase() == DisplayPhase::RenameProjectionUnavailable
        });
        assert!(workbench_client.ui_mut().rename_input_context().is_none());
        workbench_client.apply_client_action(ClientAction::OpenWorkbenchNavigator.into());
        assert!(spin_with_draw(workbench_client, |workbench_client| {
            let view = workbench_client.ui().view();
            view.phase() == DisplayPhase::Ready
        }));
        assert_eq!(record.snapshots.load(Ordering::SeqCst), 2);
        assert_eq!(
            workbench_client
                .ui()
                .rename_receipts_for_test()
                .1
                .unwrap()
                .operation()
                .request_id(),
            &command.request_id
        );
    }
    assert_eq!(record.commands.lock().unwrap().len(), 1);
    Ok(())
}

/// The Server answers the rename as [`RenameResponse::SuccessorReady`] says.
pub(in crate::workbench_client) fn renamed_removed_target_successor_finishes_setup_feedback_and_accepts_input(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    draw(workbench_client, &view, Locale::EnUs, 120, 32)?;
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x15renamed",
        now,
    );
    input(&mut dispatcher, workbench_client, &mut view, b"\r", now);
    assert!(
        spin_with_draw(workbench_client, |workbench_client| {
            record.successor_ready.load(Ordering::SeqCst)
                && workbench_client.ui().status() == TerminalStatus::Controlling
        }),
        "successor must complete setup Poll and accepted draw feedback before Ready"
    );
    assert!(record.detached.load(Ordering::SeqCst));
    assert!({
        let view = workbench_client.ui().view();
        view.active_position() == Some(1)
    });
    assert_eq!(record.snapshots.load(Ordering::SeqCst), 1);
    assert_eq!(record.commands.lock().unwrap().len(), 1);
    let (pending, known, unknown) = workbench_client.ui().rename_receipts_for_test();
    assert!(pending.is_none() && unknown.is_none());
    assert_eq!(known.unwrap().revision(), WorkbenchRevision::new(2));
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"successor-input",
        now + Duration::from_secs(1),
    );
    spin(workbench_client, |_| {
        !record.inputs.lock().unwrap().is_empty()
    });
    assert_eq!(*record.inputs.lock().unwrap(), b"successor-input");
    Ok(())
}

/// The Server answers the rename as [`RenameResponse::Denied`] says.
pub(in crate::workbench_client) fn actual_navigator_to_rename_entry_dismisses_overlay_and_qualifies_only_the_editor(
    workbench_client: &mut impl ComposedClient,
    record: &RenameRecord<'_>,
) -> TestResult {
    assert!(spin_with_draw(
        workbench_client,
        |workbench_client| workbench_client.ui().status() == TerminalStatus::Controlling
    ));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let now = Instant::now();
    input(&mut dispatcher, workbench_client, &mut view, b"\x02w", now);
    assert_eq!(
        view.overlay(),
        Some(crate::client_view::Overlay::WorkbenchNavigator)
    );
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        let view = workbench_client.ui().view();
        matches!(view.refresh_status(), Some(RefreshStatus::Success))
    }));
    {
        // Reconcile the completed refresh, then publish the actual navigator draw.
        input(&mut dispatcher, workbench_client, &mut view, b"", now);
        let rendered = draw_frame(
            workbench_client,
            &view,
            Locale::EnUs,
            120,
            32,
            Some(&mut dispatcher),
        )?;
        assert!(rendered.contains(Locale::EnUs.shell().navigator_title));
    }
    // A global prefix action is routed through the Navigator owner and replaces
    // it with the native rename editor instead of leaving the shortcut swallowed.
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\x02\x1bOQ",
        now,
    );
    assert_eq!(view.overlay(), None);
    assert!(record.commands.lock().unwrap().is_empty());
    assert!(record.inputs.lock().unwrap().is_empty());
    let token = workbench_client
        .ui_mut()
        .rename_input_context()
        .expect("Navigator action creates the rename editor capture")
        .token();
    let rendered = draw_frame(
        workbench_client,
        &view,
        Locale::EnUs,
        120,
        32,
        Some(&mut dispatcher),
    )?;
    assert!(
        rendered.replace(' ', "").contains("initial_workspace"),
        "{rendered}"
    );
    assert_eq!(
        workbench_client
            .ui_mut()
            .rename_input_context()
            .unwrap()
            .token(),
        token
    );
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        "\x15雪😀e\u{301}".as_bytes(),
        now,
    );
    input(
        &mut dispatcher,
        workbench_client,
        &mut view,
        b"\r\n\x02q",
        now,
    );
    spin(workbench_client, |_| {
        !record.commands.lock().unwrap().is_empty()
    });
    let commands = record.commands.lock().unwrap();
    assert_eq!(commands.len(), 1);
    let WorkbenchAction::TabRename { label, .. } = &commands[0].action else {
        unreachable!()
    };
    assert_eq!(label.as_str(), "雪😀e\u{301}");
    drop(commands);
    assert!(record.inputs.lock().unwrap().is_empty());
    assert!(workbench_client.ui_mut().rename_input_context().is_none());
    Ok(())
}
