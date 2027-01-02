use super::*;
use crate::workbench_state::worktree_launch::{WorktreeEdit, WorktreeStage, WorktreeToken};

struct Port {
    active: bool,
    serial: u64,
    stage: WorktreeStage,
    text: String,
    forwarded: Vec<u8>,
    submits: usize,
    line: i32,
    chosen: Vec<usize>,
    complete: bool,
    fault: bool,
    /// The frame that Enter and the buttons act on.
    shown: Option<WorktreeToken>,
    /// A frame was drawn since the keys last moved, so edits and the wheel go on.
    live: bool,
}
impl Port {
    fn new() -> Self {
        Self {
            active: true,
            serial: 1,
            stage: WorktreeStage::Form,
            text: String::new(),
            forwarded: Vec::new(),
            submits: 0,
            line: 0,
            chosen: Vec::new(),
            complete: true,
            fault: false,
            shown: None,
            live: false,
        }
    }
    fn token(&self) -> WorktreeToken {
        WorktreeToken::for_test(self.serial)
    }
    fn paint(&mut self) {
        self.shown = Some(self.token());
        self.live = true;
    }
}
impl Port {
    fn edit_worktree(&mut self, token: WorktreeToken, edit: WorktreeEdit<'_>) -> bool {
        if token != self.token() {
            return false;
        }
        if matches!(
            self.stage,
            WorktreeStage::Waiting | WorktreeStage::Preparing
        ) {
            return true;
        }
        match edit {
            WorktreeEdit::Completeness(value) => {
                self.complete = value;
                if !value {
                    self.shown = None;
                }
                return true;
            }
            WorktreeEdit::Append(text) | WorktreeEdit::Paste(text) => self.text.push_str(text),
            WorktreeEdit::Next => self.line += 1,
            WorktreeEdit::Previous => self.line -= 1,
            WorktreeEdit::Choose(line) => self.chosen.push(line),
            WorktreeEdit::Fault => {
                self.fault = true;
                return true;
            }
            _ => {}
        }
        self.serial += 1;
        true
    }

    fn submit_worktree(&mut self, token: WorktreeToken) {
        assert_eq!(token, self.token());
        if self.complete && !self.fault && self.shown == Some(token) {
            self.submits += 1;
            self.stage = WorktreeStage::Waiting;
            self.shown = None;
        }
    }

    fn dismiss_worktree(&mut self, token: WorktreeToken) {
        assert_eq!(token, self.token());
        self.active = false;
    }
}

impl TerminalInputPort for Port {
    fn surface_action(
        &mut self,
        action: crate::terminal_input::SurfaceAction<'_>,
    ) -> Option<crate::client_view::ClientActionDisposition> {
        use crate::terminal_input::{SurfaceAction, WorktreeAction};
        match action {
            // The keys of this port's forms and questions are on the primary.
            SurfaceAction::Worktree(
                WorktreeAction::Submit(token) | WorktreeAction::Activate(token),
            ) => {
                self.submit_worktree(token);
                None
            }
            SurfaceAction::Worktree(WorktreeAction::Dismiss(token)) => {
                self.dismiss_worktree(token);
                None
            }
            _ => None,
        }
    }

    fn surface_input(&mut self, input: crate::terminal_input::SurfaceInput<'_>) -> bool {
        use crate::terminal_input::SurfaceInput;
        match input {
            SurfaceInput::Worktree { token, edit } => self.edit_worktree(token, edit),
            _ => false,
        }
    }

    fn native_capture_claims(&self) -> crate::tui_composition::CaptureClaims {
        crate::tui_composition::CaptureClaims::default().with_worktree(self.active)
    }

    fn native_capture_context(
        &self,
        owner: crate::tui_composition::WorkbenchCaptureOwner,
    ) -> Option<crate::workbench_client::CaptureContext> {
        if owner != crate::tui_composition::WorkbenchCaptureOwner::Worktree || !self.active {
            return None;
        }
        Some(crate::workbench_client::CaptureContext::Worktree(
            crate::workbench_client::WorktreeCaptureContext {
                token: self.token(),
                readiness: crate::workbench_client::CaptureReadiness::Interactive,
                stage: self.stage,
                remaining_bytes: 4096usize.saturating_sub(self.text.len()),
            },
        ))
    }

    fn forward(&mut self, bytes: &[u8]) -> Result<(), TerminalInputUnavailable> {
        self.forwarded.extend_from_slice(bytes);
        Ok(())
    }
    fn apply_client_action(
        &mut self,
        command: crate::workbench_client::InputAction,
    ) -> Option<ClientActionDisposition> {
        if command.intent() != ClientAction::RequestWorktreeCreate {
            return None;
        }
        self.stage = WorktreeStage::Preparing;
        self.active = true;
        Some(ClientActionDisposition::DismissNavigator)
    }
    fn scroll_list(
        &mut self,
        target: &crate::tui_hit_map::ListScrollTarget,
        up: bool,
        lines: usize,
    ) -> Option<crate::tui_hit_map::ListScrollTarget> {
        let &crate::tui_hit_map::ListScrollTarget::Worktree(token) = target else {
            return None;
        };
        if token == self.token() && self.live {
            self.line += if up { -(lines as i32) } else { lines as i32 };
            self.serial += 1;
            self.shown = None;
            self.live = false;
            Some(crate::tui_hit_map::ListScrollTarget::Worktree(self.token()))
        } else {
            None
        }
    }
    fn observe_terminal(&mut self, observation: crate::terminal_input::TerminalObservation) {
        if observation == crate::terminal_input::TerminalObservation::DisplayInvalidated {
            self.shown = None;
        }
    }
}
#[test]
fn worktree_prefix_captures_same_packet_tail() {
    let mut port = Port::new();
    port.active = false;
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(100);
    dispatcher
        .dispatch(
            &mut view,
            &[2, b'W', b'x'],
            &mut port,
            Instant::now(),
            |_, _| Ok::<bool, io::Error>(false),
            &mut |_| Ok(()),
        )
        .unwrap();
    assert!(port.forwarded.is_empty());
    assert!(port.active);
    assert!(port.text.is_empty());
    assert_eq!(port.stage, WorktreeStage::Preparing);
}
#[test]
fn unicode_paste_uses_byte_budget_and_confirm_tail_stays_captured() {
    let mut port = Port::new();
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(100);
    let text = format!("{}a", "猫".repeat(1365));
    let bytes = format!("\x1b[200~{text}\x1b[201~");
    for byte in bytes.as_bytes() {
        dispatch_all(&mut dispatcher, &mut view, &mut port, &[*byte]);
    }
    port.paint();
    dispatch_all(&mut dispatcher, &mut view, &mut port, b"\rcommand");
    assert_eq!(port.text, text);
    assert_eq!(port.submits, 1);
    assert!(!port.fault);
    assert!(port.forwarded.is_empty());
    let mut port = Port::new();
    let mut dispatcher = InputDispatcher::default();
    dispatch_all(
        &mut dispatcher,
        &mut view,
        &mut port,
        format!("\x1b[200~{text}z\x1b[201~\r").as_bytes(),
    );
    assert!(port.fault);
    assert_eq!(port.submits, 0);
    assert!(port.forwarded.is_empty());
}

#[test]
fn a_removal_question_starts_on_a_plain_enter_alone_and_keeps_its_tail() {
    for stage in [WorktreeStage::Remove, WorktreeStage::ResumeRemove] {
        let mut port = Port::new();
        port.stage = stage;
        port.paint();
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(100);
        dispatch_all(
            &mut dispatcher,
            &mut view,
            &mut port,
            b"\x1b[13;2u\x1b[200~\rforce\x1b[201~",
        );
        assert_eq!(port.submits, 0);
        port.paint();
        dispatch_all(&mut dispatcher, &mut view, &mut port, b"\r\rcommand");
        assert_eq!(port.submits, 1);
        assert!(port.forwarded.is_empty());
    }
}

fn painted_choice(dispatcher: &mut InputDispatcher, port: &mut Port, index: usize) {
    use crate::tui_hit_map::{
        HitLayer, HitMapBuilder, HitTarget, InteractionAvailability, ModalControl,
    };
    dispatcher.pointer.set_capture(true);
    dispatcher
        .synchronize(&mut ClientView::new(100), port, Instant::now(), &mut |_| {
            Ok::<(), io::Error>(())
        })
        .unwrap();
    let mut hits = HitMapBuilder::new();
    hits.start_modal();
    hits.record(
        HitLayer::OverlaySurface,
        ratatui::layout::Rect::new(2, 2, 30, 9),
        HitTarget::ListScroll(crate::tui_hit_map::ListScrollTarget::Worktree(port.token())),
    );
    hits.record_modal_control(
        HitLayer::Overlay,
        ratatui::layout::Rect::new(5, 5, 15, 2),
        HitTarget::Worktree {
            token: port.token(),
            control: ModalControl::Choice(index),
        },
        InteractionAvailability::Enabled,
    );
    dispatcher.publish_hit_map(hits.finish());
    port.paint();
}

#[test]
fn a_line_answers_the_click_on_its_own_frame_once_however_the_report_arrives() {
    let report = b"\x1b[<0;6;6M\x1b[<0;6;6m";
    for split in 0..=report.len() {
        let mut port = Port::new();
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(100);
        painted_choice(&mut dispatcher, &mut port, 2);
        dispatch_all(&mut dispatcher, &mut view, &mut port, &report[..split]);
        dispatch_all(&mut dispatcher, &mut view, &mut port, &report[split..]);
        assert_eq!(port.chosen, [2], "split {split}");
        assert_eq!(port.submits, 0);
        assert!(port.forwarded.is_empty());
    }
    // The form changed after the frame that the click was aimed at.
    for key_first in [true, false] {
        let mut port = Port::new();
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(100);
        painted_choice(&mut dispatcher, &mut port, 2);
        if key_first {
            dispatch_all(&mut dispatcher, &mut view, &mut port, b"\x1b[B");
        } else {
            dispatcher.invalidate_hit_map(&mut port);
        }
        dispatch_all(&mut dispatcher, &mut view, &mut port, report);
        assert!(port.chosen.is_empty());
        assert!(port.forwarded.is_empty());
    }
}

#[test]
fn enter_behind_the_wheel_waits_for_the_frame_that_shows_where_it_went() {
    let mut port = Port::new();
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(100);
    painted_choice(&mut dispatcher, &mut port, 0);
    dispatch_all(&mut dispatcher, &mut view, &mut port, b"\x1b[<65;6;6M\r");
    assert_eq!(port.line, 3);
    assert_eq!(port.submits, 0);
    assert_eq!(dispatcher.epoch, Some(ModalEpoch::Worktree(port.token())));
    port.paint();
    dispatch_all(&mut dispatcher, &mut view, &mut port, b"\r");
    assert_eq!(port.submits, 1);
}

#[test]
fn list_arrows_are_owned_and_escape_releases_only_the_next_packet() {
    let mut port = Port::new();
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(100);
    dispatch_all(&mut dispatcher, &mut view, &mut port, b"\x1b[B\x1b[B\x1b[A");
    assert_eq!(port.line, 1);
    assert!(port.text.is_empty());
    let now = Instant::now();
    dispatcher
        .dispatch(
            &mut view,
            b"\x1b",
            &mut port,
            now,
            |_, _| Ok::<bool, io::Error>(false),
            &mut |_| Ok(()),
        )
        .unwrap();
    let later = now + Duration::from_millis(60);
    dispatcher
        .synchronize(
            &mut view,
            &mut port,
            later,
            &mut |_| Ok::<(), io::Error>(()),
        )
        .unwrap();
    assert!(!port.active);
    assert!(port.forwarded.is_empty());
    dispatcher
        .dispatch(
            &mut view,
            b"next",
            &mut port,
            later + Duration::from_millis(1),
            |_, _| Ok::<bool, io::Error>(false),
            &mut |_| Ok(()),
        )
        .unwrap();
    assert_eq!(port.forwarded, b"next");
}
