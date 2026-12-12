//! The outer terminal's clipboard as input routing meets it: the paste events it announces, the
//! input that waits behind a paste or an intercepted image key, and what each read settles.
//!
//! A paste event is a paste the person made, so its text reaches whoever takes input then, as a
//! bracketed paste would, and typing after it waits until it has. An image pasted alone reaches
//! only the terminal that takes typed input: where the clipboard is not that terminal's, because
//! this Client runs in a remote login or the terminal runs on another machine, the image is read
//! and sent there and its path pasted; otherwise the terminal gets the running Agent's image key,
//! as the window sends it. The Agent's own image key reads an image the same way while a listing
//! shows one; otherwise the key goes on as typed.

use std::collections::VecDeque;

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_client_exchange::time::Instant;

use super::{
    ClientView, DecodedItem, DecodedKind, DispatchOutcome, InputDispatcher, KeyCode, KeyKind,
    ModalInputEvent, ModeRequest, Modifiers, TerminalInputPort, TerminalObservation,
    forward_or_report,
};
use crate::terminal_clipboard::{Outcome, Reader};
use crate::terminal_events::clipboard::{PasteEvent, Reply};
use crate::workbench_client::input::{ImagePasteTarget, navigation_holds_input};

/// Input that waits behind a paste beyond this gives the read up, so that nothing typed is lost.
const HELD_LIMIT: usize = 1024;
/// The legacy encodings of the keys an Agent reads a clipboard image on.
const CONTROL_V: &[u8] = b"\x16";
const ALT_V: &[u8] = b"\x1bv";
/// Claude Code on Windows reads a clipboard image on Alt+V, because Windows terminals keep
/// Control+V for their own paste; every other Agent, and Claude Code elsewhere, reads it on
/// Control+V.
const CLAUDE_IMAGE_KEY_ALT: bool = cfg!(windows);

enum Held {
    Item(DecodedItem),
    Modal(ModalInputEvent),
    Paste(PasteEvent),
}

#[derive(Default)]
pub(super) struct Clipboard {
    reader: Reader,
    /// Input and paste events in arrival order, behind the paste whose read holds them.
    held: VecDeque<Held>,
    /// This Client runs in a remote login, so the clipboard is not this computer's.
    remote_login: bool,
    /// The terminal the image paste in flight goes to.
    image: Option<ImagePasteTarget>,
}

impl Clipboard {
    pub(super) const fn pending(&self) -> bool {
        self.reader.pending()
    }

    pub(super) fn take_unanswered(&mut self) -> bool {
        self.reader.take_unanswered()
    }

    pub(super) fn tick(&mut self, now: Instant) {
        self.reader.tick(now);
    }

    fn holds(&self) -> bool {
        !self.held.is_empty() || self.reader.holds_input()
    }

    fn hold(&mut self, held: Held) {
        if self.held.len() >= HELD_LIMIT {
            self.reader.abandon();
        }
        self.held.push_back(held);
    }
}

/// The Agent the sidebar lists in the terminal `target` shows, if any.
fn agent_at<'view>(view: &'view ClientView, target: &ImagePasteTarget) -> Option<&'view str> {
    view.machines
        .current_agent_rows()
        .iter()
        .find(|row| row.target.member == target.presentation)
        .map(|row| row.target.agent.as_str())
}

fn is_claude(agent: &str) -> bool {
    AgentReportProvider::lookup(agent) == Some(AgentReportProvider::Claude)
}

impl InputDispatcher {
    /// Starts the endpoint's clipboard probe once its first frame is drawn. `secret` is this run's
    /// random password; `remote_login` says the person's clipboard is on another computer. A host
    /// that withholds queries, or has no password, receives none, and every paste stays a
    /// bracketed paste.
    pub fn begin_clipboard<Error>(
        &mut self,
        now: Instant,
        secret: Option<[u8; 16]>,
        remote_login: bool,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        self.clipboard.remote_login = remote_login;
        match secret {
            Some(secret) if !self.host_queries_withheld => {
                self.clipboard.reader.begin(now, secret);
                self.send_clipboard_requests(mode)
            }
            _ => {
                self.clipboard.reader.withhold();
                Ok(())
            }
        }
    }

    /// Takes one clipboard packet; a paste it completes waits its turn behind earlier input.
    pub(super) fn observe_clipboard(&mut self, reply: Reply, now: Instant) {
        self.clipboard.reader.observe(reply, now);
        while let Some(event) = self.clipboard.reader.take_event() {
            self.clipboard.hold(Held::Paste(event));
        }
    }

    /// Returns `item` to route now, or keeps it behind the paste it follows. Host replies never
    /// wait.
    pub(super) fn hold_behind_clipboard(&mut self, item: DecodedItem) -> Option<DecodedItem> {
        if matches!(item.kind, DecodedKind::HostReply(_)) || !self.clipboard.holds() {
            return Some(item);
        }
        self.clipboard.hold(Held::Item(item));
        None
    }

    /// Applies modal events now, or keeps those that follow a paste behind it. Host replies
    /// never wait.
    pub(super) fn take_modal_events(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        events: Vec<ModalInputEvent>,
        now: Instant,
    ) {
        let mut ready = Vec::new();
        for event in events {
            if matches!(event, ModalInputEvent::HostReply(_)) {
                ready.push(event);
                self.apply_events(view, port, std::mem::take(&mut ready), now);
            } else if self.clipboard.holds() {
                self.clipboard.hold(Held::Modal(event));
            } else {
                ready.push(event);
            }
        }
        self.apply_events(view, port, ready, now);
    }

    fn send_clipboard_requests<Error>(
        &mut self,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        while let Some(request) = self.clipboard.reader.take_request() {
            mode(ModeRequest::ClipboardRead(request))?;
        }
        if let Some(enabled) = self.clipboard.reader.take_paste_events_change() {
            mode(ModeRequest::PasteEvents(enabled))?;
        }
        Ok(())
    }

    /// Sends what the reader asks of the terminal, then delivers what its reads settled and the
    /// input that waited behind them, in arrival order, until a read holds input again. Returns
    /// whether it delivered anything, and an exit a delivered key decided.
    pub(super) fn pump_clipboard<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<Option<DispatchOutcome>, Error> {
        let mut delivered = None;
        loop {
            self.send_clipboard_requests(mode)?;
            let outcome = if let Some(settled) = self.clipboard.reader.take_outcome() {
                self.settle_clipboard(view, port, now, settled, after_layout, mode)?
            } else if self.clipboard.reader.holds_input() {
                break;
            } else {
                match self.clipboard.held.pop_front() {
                    None => break,
                    Some(Held::Paste(event)) if self.clipboard.reader.reading() => {
                        self.clipboard.held.push_front(Held::Paste(event));
                        break;
                    }
                    Some(Held::Paste(event)) => {
                        if let Some(mime) = event.text_type() {
                            self.clipboard.reader.read_text(&event, mime, now);
                            DispatchOutcome::Continue
                        } else if event.image_type().is_some() {
                            let item = DecodedItem {
                                kind: DecodedKind::ImagePaste(event),
                                raw: Box::default(),
                                owned: false,
                            };
                            self.handle_item(view, port, now, item, after_layout, mode)?
                        } else {
                            DispatchOutcome::Continue
                        }
                    }
                    Some(Held::Item(item)) => {
                        self.handle_item(view, port, now, item, after_layout, mode)?
                    }
                    Some(Held::Modal(event)) => {
                        self.apply_events(view, port, vec![event], now);
                        DispatchOutcome::Continue
                    }
                }
            };
            if outcome == DispatchOutcome::Exit {
                self.flush_pending(view, port);
                return Ok(Some(DispatchOutcome::Exit));
            }
            delivered = Some(DispatchOutcome::Continue);
        }
        if delivered.is_some() {
            self.flush_pending(view, port);
        }
        Ok(delivered)
    }

    /// Delivers one settled read: a text to whoever takes input now, as the bracketed paste of
    /// it would reach them; an image to the terminal it was pasted into; a key as typed.
    fn settle_clipboard<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        outcome: Outcome,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        let item = match outcome {
            Outcome::Text(text) => {
                let remaining = self
                    .epoch
                    .map_or(0, |epoch| Self::modal_remaining(port, epoch));
                match self.decoder.pasted(text, remaining) {
                    Ok(event) => {
                        self.apply_events(view, port, vec![event], now);
                        return Ok(DispatchOutcome::Continue);
                    }
                    Err(text) => DecodedKind::Paste { text },
                }
            }
            Outcome::TextRejected => {
                if let Some(event) = self.decoder.rejected_paste() {
                    self.apply_events(view, port, vec![event], now);
                    return Ok(DispatchOutcome::Continue);
                }
                DecodedKind::RejectedPaste
            }
            Outcome::TextFailed => {
                view.report_paste_not_received();
                return Ok(DispatchOutcome::Continue);
            }
            Outcome::ImageArriving => {
                if let Some(target) = &self.clipboard.image {
                    port.begin_image_paste(target, now);
                }
                return Ok(DispatchOutcome::Continue);
            }
            Outcome::Image(image) => {
                if let Some(target) = self.clipboard.image.take() {
                    port.finish_image_paste(target, Ok(image));
                }
                return Ok(DispatchOutcome::Continue);
            }
            Outcome::ImageFailed(failure) => {
                if let Some(target) = self.clipboard.image.take() {
                    port.finish_image_paste(target, Err(failure));
                }
                return Ok(DispatchOutcome::Continue);
            }
            Outcome::Listed {
                key,
                image: Some(mime),
            } => {
                self.clipboard.reader.read_key_image(key, mime, now);
                return Ok(DispatchOutcome::Continue);
            }
            Outcome::Listed { key, image: None } | Outcome::Key(key) => {
                self.clipboard.image = None;
                self.flush_pending(view, port);
                forward_or_report(view, &key, port);
                return Ok(DispatchOutcome::Continue);
            }
        };
        let item = DecodedItem {
            kind: item,
            raw: Box::default(),
            owned: false,
        };
        self.handle_item(view, port, now, item, after_layout, mode)
    }

    /// An image pasted alone that reached the terminal taking typed input. Where the clipboard
    /// is not that terminal's and the Session stores pasted files on its machine, the image is
    /// read and sent there; otherwise the terminal gets the Agent's image key.
    pub(super) fn paste_image(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
        event: &PasteEvent,
    ) {
        if navigation_holds_input(view, port) {
            return;
        }
        let (Some(target), Some(mime)) = (port.image_paste_target(), event.image_type()) else {
            // The port's own admission refuses the key and says why.
            forward_or_report(view, CONTROL_V, port);
            return;
        };
        // The pump hands a paste over only once no read is in flight.
        if (self.clipboard.remote_login || target.on_another_machine) && target.files_travel {
            port.observe_terminal(TerminalObservation::KeyboardIntent);
            self.clipboard.reader.read_image(event, mime, now);
            self.clipboard.image = Some(target);
            return;
        }
        let key = if !target.on_another_machine
            && CLAUDE_IMAGE_KEY_ALT
            && agent_at(view, &target).is_some_and(is_claude)
        {
            ALT_V
        } else {
            CONTROL_V
        };
        forward_or_report(view, key, port);
    }

    /// Whether `event` is the image key of the Agent in the terminal taking typed input while the
    /// clipboard is not that terminal's: the key then asks the terminal for an image before it
    /// goes on.
    pub(super) fn intercepts_image_key(
        &self,
        view: &ClientView,
        port: &(impl TerminalInputPort + ?Sized),
        event: crate::client_view::KeyEvent,
    ) -> bool {
        if event.kind == KeyKind::Release
            || !self.clipboard.reader.admitted()
            || self.clipboard.reader.reading()
        {
            return false;
        }
        let control =
            crate::client_view::Binding::new(KeyCode::Char('v'), Modifiers::CTRL).matches(event);
        let alt = crate::client_view::Binding::new(KeyCode::Char('v'), Modifiers::NONE.with_alt())
            .matches(event);
        if !control && !alt {
            return false;
        }
        let Some(target) = port.image_paste_target() else {
            return false;
        };
        if !(self.clipboard.remote_login || target.on_another_machine) || !target.files_travel {
            return false;
        }
        agent_at(view, &target).is_some_and(|agent| control || is_claude(agent))
    }

    /// Asks the terminal for an image for the intercepted image key `raw`, which goes on as typed
    /// unless one arrives.
    pub(super) fn read_image_key(
        &mut self,
        port: &(impl TerminalInputPort + ?Sized),
        now: Instant,
        raw: Box<[u8]>,
    ) {
        self.clipboard.image = port.image_paste_target();
        self.clipboard.reader.read_key(raw, now);
    }
}
