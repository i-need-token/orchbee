use super::super::ViewportOutcome;
use super::*;
use crate::{
    client_view::ClientView, localization::Locale, time::TestClock, tui_hit_map::HitMapBuilder,
    tui_theme::Theme, workbench_client::terminal_tail::blank_rows,
};
use orchbee_terminal_protocol::{HistoryAnchorStatus, HistoryChanged, TerminalTextStyle};
use ratatui::{Terminal, backend::TestBackend, style::Color};
use std::{num::NonZeroU64, time::Duration};

fn fixture() -> (WorkbenchClientUi, PaneRef, Arc<CommandMailbox>) {
    let (ui, key, mailbox, _) = clocked_fixture();
    (ui, key, mailbox)
}

fn clocked_fixture() -> (WorkbenchClientUi, PaneRef, Arc<CommandMailbox>, TestClock) {
    let (mut ui, _, clock) =
        super::super::agent_attention::test_support::focused_physical_agent_fixture();
    let key = ui.projections[0].key.clone();
    let mut frame = ui.projections[0].value.frame().unwrap().clone();
    let cell = orchbee_terminal_protocol::TerminalTextCell {
        text: " ".into(),
        width: 0,
        style: TerminalTextStyle {
            foreground: 0x1000000,
            background: 0x1000000,
            underline_color: 0x2000000,
            flags: 0,
            underline: 0,
        },
    };
    for row in &mut frame.rows {
        row.cells = vec![cell.clone(); 80];
    }
    frame.rows[0].cells[0].text = ">".into();
    ui.projections[0].value.install_frame_for_test(frame);
    let mailbox = ui.mailbox.as_ref().unwrap().clone();
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    (ui, key, mailbox, clock)
}

fn install_tail(ui: &mut WorkbenchClientUi, key: &PaneRef, mailbox: &Arc<CommandMailbox>) {
    enter_tail(ui, key, mailbox);
    serve_tail_window(ui, key, mailbox);
}

fn enter_tail(ui: &mut WorkbenchClientUi, key: &PaneRef, mailbox: &Arc<CommandMailbox>) {
    assert!(ui.drive_terminal_tails(mailbox));
    let lease = mailbox.try_recv().unwrap().expect("tail entry");
    assert!(matches!(
        lease.record(),
        QueuedCommand::Viewport(tagged) if tagged.key() == key && tagged.value() == &ViewportStep::EnterTail
    ));
    mailbox.finish_lease(lease).unwrap();
    let frame = ui.projections[0].value.frame().unwrap().clone();
    let core = ui.projections[0].viewport.as_mut().unwrap();
    core.enter_outcome(true);
    core.facts(HistoryChanged {
        attachment_id: frame.route.attachment_id,
        sequence: NonZeroU64::MIN,
        revision: 1,
        generation: frame.route.generation,
        anchor_status: HistoryAnchorStatus::Valid,
        total_rows: frame.scrollback_rows + u64::from(frame.geometry.rows),
    });
}

fn serve_tail_window(ui: &mut WorkbenchClientUi, key: &PaneRef, mailbox: &Arc<CommandMailbox>) {
    let frame = ui.projections[0].value.frame().unwrap().clone();
    serve_window_for(ui, key, mailbox, &frame);
}

/// Serve and acknowledge the pending tail read with rows `frame` described.
fn serve_window_for(
    ui: &mut WorkbenchClientUi,
    key: &PaneRef,
    mailbox: &Arc<CommandMailbox>,
    frame: &TerminalTextFrame,
) {
    serve_window_with(ui, key, mailbox, frame, false);
}

fn serve_window_with(
    ui: &mut WorkbenchClientUi,
    key: &PaneRef,
    mailbox: &Arc<CommandMailbox>,
    frame: &TerminalTextFrame,
    graphics_present: bool,
) {
    let target = ui.projections[0].tail.unwrap();
    let core = ui.projections[0].viewport.as_mut().unwrap();
    let step = if let Some(step) = core.peek_command() {
        core.command_admitted();
        step
    } else {
        let lease = mailbox.try_recv().unwrap().expect("admitted tail read");
        let QueuedCommand::Viewport(tagged) = lease.record() else {
            panic!("viewport read");
        };
        assert_eq!(tagged.key(), key);
        let step = *tagged.value();
        mailbox.finish_lease(lease).unwrap();
        step
    };
    let ViewportStep::Read {
        request_sequence,
        revision,
        ..
    } = step
    else {
        panic!("read");
    };
    assert_eq!(revision, frame.route.revision);
    let mut rows = frame.rows.clone();
    for (index, row) in rows.iter_mut().enumerate() {
        if index < usize::try_from(target.rows_before).unwrap() {
            row.cells[0].text = "h".into();
        } else {
            row.cells = frame.rows[index - usize::try_from(target.rows_before).unwrap()]
                .cells
                .clone();
        }
    }
    let window = ViewportWindow {
        route: orchbee_terminal_protocol::TerminalRowWindowRoute {
            attachment_id: frame.route.attachment_id,
            host_epoch: frame.route.host_epoch,
            sequence: request_sequence,
            revision: frame.route.revision,
            generation: frame.route.generation,
            total_rows: frame.scrollback_rows + u64::from(frame.geometry.rows),
            start_row: frame.scrollback_rows - u64::from(target.rows_before),
            columns: 80,
            row_count: 24,
            detail: orchbee_terminal_protocol::RowWindowDetail::Render,
        },
        foreground: frame.foreground,
        background: frame.background,
        graphics_present,
        graphics: None,
        rows,
    };
    core.window(window, ui.clock.now());
    assert!(
        ui.view().pane_tail_window(key.pane().panel()).is_none(),
        "unacknowledged rows cannot replace live input coordinates"
    );
    let core = ui.projections[0].viewport.as_mut().unwrap();
    assert!(matches!(
        core.peek_command(),
        Some(ViewportStep::Ack { .. })
    ));
    core.command_admitted();
    core.ack_outcome(request_sequence, true);
}

fn paint(ui: &WorkbenchClientUi, locale: Locale, theme: &Theme) -> ratatui::buffer::Buffer {
    let mut terminal = Terminal::new(TestBackend::new(120, 40)).unwrap();
    terminal
        .draw(|frame| {
            crate::tui_render::render_terminal_shell(
                frame,
                &ClientView::new(120),
                locale,
                Some(ui.view()),
                theme,
                &mut HitMapBuilder::new(),
            );
        })
        .unwrap();
    terminal.backend().buffer().clone()
}

#[test]
fn in_place_text_and_color_updates_replace_a_cropped_frame_without_manual_refresh() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for theme in [Theme::terminal_native(), Theme::rgb_test_dark()] {
            let (mut ui, key, mailbox) = fixture();
            let mut frame = ui.projections[0].value.frame().unwrap().clone();
            frame.rows[0].cells[0].text = "2".into();
            frame.rows[0].cells[0].style.foreground = 0xff0000;
            ui.projections[0]
                .value
                .install_frame_for_test(frame.clone());
            install_tail(&mut ui, &key, &mailbox);
            assert!(
                paint(&ui, locale, &theme)
                    .content
                    .iter()
                    .any(|cell| { cell.symbol() == "2" && cell.fg == Color::Rgb(255, 0, 0) })
            );

            frame.route.revision = 2;
            frame.route.sequence = NonZeroU64::new(2).unwrap();
            frame.rows[0].cells[0].text = "3".into();
            frame.rows[0].cells[0].style.foreground = 0x00ff00;
            ui.projections[0]
                .value
                .install_frame_for_test(frame.clone());
            ui.projections[0]
                .viewport
                .as_mut()
                .unwrap()
                .facts(HistoryChanged {
                    attachment_id: frame.route.attachment_id,
                    sequence: NonZeroU64::new(2).unwrap(),
                    revision: frame.route.revision,
                    generation: frame.route.generation,
                    anchor_status: HistoryAnchorStatus::Valid,
                    total_rows: frame.scrollback_rows + u64::from(frame.geometry.rows),
                });
            assert!(ui.view().pane_tail_window(key.pane().panel()).is_none());
            assert!(ui.drive_terminal_tails(&mailbox));
            // Only the old window's retained rows paint while a current crop is being acquired.
            let pending = paint(&ui, locale, &theme);
            assert!(
                pending
                    .content
                    .iter()
                    .any(|cell| { cell.symbol() == "3" && cell.fg == Color::Rgb(0, 255, 0) })
            );
            assert!(
                !pending
                    .content
                    .iter()
                    .any(|cell| { cell.symbol() == "2" && cell.fg == Color::Rgb(255, 0, 0) })
            );

            serve_tail_window(&mut ui, &key, &mailbox);
            assert!(ui.view().pane_tail_window(key.pane().panel()).is_some());
            assert!(
                paint(&ui, locale, &theme)
                    .content
                    .iter()
                    .any(|cell| { cell.symbol() == "3" && cell.fg == Color::Rgb(0, 255, 0) })
            );
        }
    }
}

#[test]
fn a_smaller_live_view_uses_cursor_follow_instead_of_automatic_history_trimming() {
    let (mut ui, _, mailbox) = fixture();
    let mut frame = ui.projections[0].value.frame().unwrap().clone();
    frame.geometry.columns = 104;
    frame.geometry.rows = 36;
    ui.projections[0].value.install_frame_for_test(frame);
    assert!(!ui.drive_terminal_tails(&mailbox));
    assert!(ui.projections[0].viewport.is_none());
    assert!(ui.projections[0].tail.is_none());
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn shared_tail_requires_a_live_agent_and_preserves_presented_rows() {
    let (mut ui, _, mailbox) = fixture();
    let frame = ui.projections[0].value.frame().unwrap();
    assert_eq!(blank_rows(frame), 9);
    let refuse = |mut frame: TerminalTextFrame, change: fn(&mut TerminalTextFrame)| {
        change(&mut frame);
        assert_eq!(blank_rows(&frame), 0);
    };
    for change in [
        (|f: &mut TerminalTextFrame| f.alternate_screen = true) as fn(&mut TerminalTextFrame),
        |f| f.graphics_present = Some(true),
        |f| f.scrollback_rows = 0,
        |f| f.rows.last_mut().unwrap().prompt_class = 1,
        |f| f.rows.last_mut().unwrap().flags = 1,
        |f| f.rows.last_mut().unwrap().cells[0].style.background = 0,
        |f| f.rows.last_mut().unwrap().cells[0].style.flags = 1,
        |f| f.rows.last_mut().unwrap().cells[0].style.underline = 1,
        |f| f.rows.last_mut().unwrap().cells[0].text = "visible".into(),
        |f| f.cursor.row = 23,
    ] {
        refuse(frame.clone(), change);
    }
    ui.attention.close();
    assert!(!ui.drive_terminal_tails(&mailbox));
    assert!(ui.projections[0].viewport.is_none());
}

#[test]
fn tail_waits_for_exact_ack_and_user_scrolling_takes_over_without_a_second_lease() {
    let (mut ui, key, mailbox) = fixture();
    install_tail(&mut ui, &key, &mailbox);
    assert_eq!(ui.view().pane_tail_window(key.pane().panel()).unwrap().1, 9);
    assert!(ui.view().pane_viewport(key.pane().panel()).is_none());
    assert!(!ui.focus_viewport_non_live());
    assert!(!ui.history_key(&crate::client_view::KeyEvent::press(
        crate::client_view::KeyCode::Char('x'),
        crate::client_view::Modifiers::NONE
    )));
    assert!(ui.history_wheel(&key, true));
    assert!(ui.projections[0].tail.is_none());
    assert!(ui.focus_viewport_non_live());
}

#[test]
fn frame_change_never_shows_stale_rows() {
    let (mut ui, key, mailbox) = fixture();
    install_tail(&mut ui, &key, &mailbox);
    let mut frame = ui.projections[0].value.frame().unwrap().clone();
    frame.route.revision = 2;
    frame.route.sequence = NonZeroU64::new(2).unwrap();
    ui.projections[0].value.install_frame_for_test(frame);
    assert!(ui.view().pane_tail_window(key.pane().panel()).is_none());
}

#[test]
fn a_newer_frame_paints_below_retained_rows_and_a_late_window_never_shows_its_live_rows() {
    // Below the retained rows the helper copies from live rows, so only the live row carries it.
    const MARKER_ROW: usize = 10;
    let (mut ui, key, mailbox) = fixture();
    let panel = key.pane().panel().clone();
    let marker_row = |ui: &WorkbenchClientUi, marker: &str| {
        let buffer = paint(ui, Locale::EnUs, &Theme::terminal_native());
        buffer
            .content
            .iter()
            .position(|cell| cell.symbol() == marker)
            .map(|index| index / usize::from(buffer.area.width))
    };
    let next_frame = |ui: &mut WorkbenchClientUi, revision: u64, marker: &str| {
        let mut frame = ui.projections[0].value.frame().unwrap().clone();
        frame.route.revision = revision;
        frame.route.sequence = NonZeroU64::new(revision).unwrap();
        frame.rows[MARKER_ROW].cells[1].text = marker.into();
        ui.projections[0]
            .value
            .install_frame_for_test(frame.clone());
        ui.projections[0]
            .viewport
            .as_mut()
            .unwrap()
            .facts(HistoryChanged {
                attachment_id: frame.route.attachment_id,
                sequence: NonZeroU64::new(revision).unwrap(),
                revision,
                generation: frame.route.generation,
                anchor_status: HistoryAnchorStatus::Valid,
                total_rows: frame.scrollback_rows + u64::from(frame.geometry.rows),
            });
        frame
    };
    let mut frame = ui.projections[0].value.frame().unwrap().clone();
    frame.rows[MARKER_ROW].cells[1].text = "Ω".into();
    ui.projections[0].value.install_frame_for_test(frame);
    install_tail(&mut ui, &key, &mailbox);
    let tail_row = marker_row(&ui, "Ω").expect("exact tail paints the live row");

    let pending = next_frame(&mut ui, 2, "Ψ");
    assert!(ui.drive_terminal_tails(&mailbox));
    assert!(ui.view().pane_tail_window(&panel).is_none());
    assert_eq!(
        ui.view()
            .pane_tail_presentation(&panel)
            .unwrap()
            .rows_before,
        9
    );
    assert_eq!(marker_row(&ui, "Ψ"), Some(tail_row));

    next_frame(&mut ui, 3, "Φ");
    serve_window_for(&mut ui, &key, &mailbox, &pending);
    assert!(ui.drive_terminal_tails(&mailbox));
    assert!(ui.view().pane_tail_window(&panel).is_none());
    assert_eq!(marker_row(&ui, "Φ"), Some(tail_row));
    assert_eq!(marker_row(&ui, "Ψ"), None);

    // Rows pushed into retained history move every retained row: the live grid paints alone.
    let mut grown = ui.projections[0].value.frame().unwrap().clone();
    grown.route.revision = 4;
    grown.route.sequence = NonZeroU64::new(4).unwrap();
    grown.scrollback_rows += 1;
    ui.projections[0].value.install_frame_for_test(grown);
    assert!(ui.view().pane_tail_presentation(&panel).is_none());
    assert_ne!(marker_row(&ui, "Φ"), Some(tail_row));
}

#[test]
fn text_moves_down_only_once_the_rows_below_it_stay_blank() {
    let (mut ui, key, mailbox, clock) = clocked_fixture();
    let panel = key.pane().panel().clone();
    let trimmed = |ui: &WorkbenchClientUi| {
        ui.view()
            .pane_tail_presentation(&panel)
            .map_or(0, |tail| tail.rows_before)
    };
    // The next frame leaves its last `blank` rows blank after `pushed` rows went into history.
    let draw = |ui: &mut WorkbenchClientUi, blank: usize, pushed: u64| {
        let mut frame = ui.projections[0].value.frame().unwrap().clone();
        frame.route.revision += 1;
        frame.route.sequence = NonZeroU64::new(frame.route.revision).unwrap();
        frame.scrollback_rows += pushed;
        let shown = frame.rows.len() - blank;
        for (index, row) in frame.rows.iter_mut().enumerate() {
            row.cells[1].text = if index < shown { "x" } else { " " }.into();
        }
        ui.projections[0].value.install_frame_for_test(frame);
        ui.drive_terminal_tails(&mailbox);
    };
    // The steps on their way to the terminal, which this test alone answers.
    let steps = || {
        std::iter::from_fn(|| {
            let lease = mailbox.try_recv().unwrap()?;
            let QueuedCommand::Viewport(tagged) = lease.record() else {
                panic!("viewport step");
            };
            let step = *tagged.value();
            mailbox.finish_lease(lease).unwrap();
            Some(step)
        })
        .collect::<Vec<_>>()
    };
    install_tail(&mut ui, &key, &mailbox);
    assert_eq!(trimmed(&ui), 9);

    // The area around the input grows, which moves the text up, and shrinks, which leaves it there.
    draw(&mut ui, 6, 0);
    assert_eq!(trimmed(&ui), 6);
    draw(&mut ui, 9, 0);
    assert_eq!(trimmed(&ui), 6);
    clock.advance(Duration::from_millis(900));
    draw(&mut ui, 8, 0);
    clock.advance(Duration::from_millis(900));
    ui.drive_terminal_tails(&mailbox);
    assert_eq!(trimmed(&ui), 6);
    // It moves down once the terminal is quiet.
    clock.advance(Duration::from_millis(100));
    ui.drive_terminal_tails(&mailbox);
    assert_eq!(trimmed(&ui), 8);

    // A row pushed into history moves the text up, and the pane is back at its live grid without
    // another frame.
    steps();
    draw(&mut ui, 9, 1);
    assert_eq!(trimmed(&ui), 0);
    ui.tick_viewports(&mailbox);
    assert!(steps().contains(&ViewportStep::Recover));
    ui.apply_viewport_outcome(&mailbox, key.clone(), ViewportOutcome::Recovered);
    assert!(ui.projections[0].viewport.is_none());
    // Nothing that follows moves it down again until the rows have long stood blank.
    for spin in 0..49 {
        clock.advance(Duration::from_millis(100));
        draw(&mut ui, 9 + spin % 2, 0);
        assert_eq!(steps(), []);
    }
    clock.advance(Duration::from_millis(100));
    ui.drive_terminal_tails(&mailbox);
    assert_eq!(steps(), [ViewportStep::EnterTail]);
}

#[test]
fn an_image_above_the_screen_is_read_once_and_leaves_the_live_grid() {
    let (mut ui, key, mailbox, clock) = clocked_fixture();
    // The next frame, and how many steps the pane asks of the terminal once it stands quiet.
    let draw = |ui: &mut WorkbenchClientUi, pushed: u64| {
        let mut frame = ui.projections[0].value.frame().unwrap().clone();
        frame.route.revision += 1;
        frame.route.sequence = NonZeroU64::new(frame.route.revision).unwrap();
        frame.scrollback_rows += pushed;
        ui.projections[0].value.install_frame_for_test(frame);
        ui.drive_terminal_tails(&mailbox);
        clock.advance(Duration::from_secs(1));
        ui.drive_terminal_tails(&mailbox);
        std::iter::from_fn(|| mailbox.try_recv().unwrap())
            .map(|lease| mailbox.finish_lease(lease).unwrap())
            .count()
    };
    enter_tail(&mut ui, &key, &mailbox);
    let frame = ui.projections[0].value.frame().unwrap().clone();
    serve_window_with(&mut ui, &key, &mailbox, &frame, true);
    ui.drive_terminal_tails(&mailbox);
    ui.tick_viewports(&mailbox);
    ui.apply_viewport_outcome(&mailbox, key.clone(), ViewportOutcome::Recovered);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    assert!(ui.projections[0].viewport.is_none());

    assert!((0..9).all(|_| draw(&mut ui, 0) == 0));
    // Other rows stand above the screen now, so they are read.
    assert_eq!(draw(&mut ui, 1), 1);
}
