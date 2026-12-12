//! The terminals of the page's Session, as the Client's viewer and control requests reach them. An
//! attach mints the viewer's identity and attaches it to the page's terminal; a poll takes the
//! frame the page has ready, in the record a Server delivers; frame feedback, demand, input and
//! size go to the page's viewer. One viewer at a time controls each terminal. The page keeps no
//! history and serves no selection, process facts, clear, reset or semantic input, so those are
//! refused as a Host refuses them, and the Client handles the refusal as it does on any Server.

use super::super::page::{Page, PageViewer, ViewerIdentity};
use orchbee_client_server_protocol::{
    ClientMessage, ControlRejectedReason, ControllerId, Geometry, HostCreationId, HostEpoch,
    HostTerminalId, IdentityError, PasteAcceptedBytes, ProjectionDemand, ServerMessage,
    TerminalControlAction, TerminalControlOutcome, TerminalControlResult, TerminalControlState,
    TerminalId, TerminalViewerAction, TerminalViewerOutcome, TerminalViewerResult, ViewerId,
    ViewerRejectedReason, ViewerRowsRejectedReason,
};
use orchbee_terminal_protocol::{
    CURRENT_PROTOCOL_VERSION, Envelope, MessageRole, PayloadEncoding, encode_transport_envelope,
    inspect_terminal_frame_route,
};
use std::{collections::BTreeMap, rc::Rc};

/// The transport message kind of a snapshot frame.
const SNAPSHOT_FRAME: u16 = 41;
/// The transport message kind of a delta frame.
const DELTA_FRAME: u16 = 42;
/// The most viewers a terminal's recent focus names.
const RECENT_FOCUS: usize = 8;

/// The page's terminals and the viewers attached to them.
pub(super) struct Terminals {
    page: Rc<dyn Page>,
    host_epoch: HostEpoch,
    /// The last identity this Session minted; none is zero.
    minted: u128,
    viewers: BTreeMap<ViewerId, Viewer>,
    controls: BTreeMap<TerminalId, Control>,
}

/// One attached viewer: the terminal it views and the page's side of it.
struct Viewer {
    terminal: TerminalId,
    page: Box<dyn PageViewer>,
}

/// Who controls one terminal.
#[derive(Default)]
struct Control {
    /// The viewer that controls the terminal, and its grant.
    controller: Option<(ViewerId, ControllerId)>,
    /// The sequence of the last action under the grant.
    sequence: u64,
    /// The size the controller last gave the terminal under the grant.
    geometry: Option<Geometry>,
    /// The viewers that last brought the terminal to the front, the latest first.
    recent_focus: Vec<ViewerId>,
}

impl Terminals {
    /// The terminals that `page` serves on the host of `host_epoch`.
    pub(super) fn new(page: Rc<dyn Page>, host_epoch: HostEpoch) -> Self {
        Self {
            page,
            host_epoch,
            minted: 0,
            viewers: BTreeMap::new(),
            controls: BTreeMap::new(),
        }
    }

    /// The Server's answer to `message`; `None` for a request the Client's connection never
    /// sends, which leaves the exchange without an answer.
    pub(super) fn answer(&mut self, message: &ClientMessage) -> Option<ServerMessage> {
        match message {
            ClientMessage::TerminalViewer(request) => Some(ServerMessage::TerminalViewerResult(
                TerminalViewerResult::new(
                    request.request_id().clone(),
                    self.viewer(request.action()),
                ),
            )),
            ClientMessage::TerminalControl(request) => Some(ServerMessage::TerminalControlResult(
                TerminalControlResult::new(
                    request.request_id().clone(),
                    self.control(request.action()),
                ),
            )),
            ClientMessage::TerminalCreate(_)
            | ClientMessage::TerminalStart(_)
            | ClientMessage::TerminalSend(_)
            | ClientMessage::TerminalLaunchRead(_)
            | ClientMessage::TerminalFile(_) => None,
        }
    }

    fn viewer(&mut self, action: &TerminalViewerAction) -> TerminalViewerOutcome {
        let unavailable = TerminalViewerOutcome::Rejected {
            reason: ViewerRejectedReason::TerminalUnavailable,
        };
        let Some(attachment) = action.attachment_id() else {
            return match action {
                TerminalViewerAction::AttachBinding { terminal_id, .. } => self.attach(terminal_id),
                _ => unavailable,
            };
        };
        if let TerminalViewerAction::Detach { .. } = action {
            self.detach(attachment);
            return TerminalViewerOutcome::Detached {};
        }
        let Some(viewer) = self.viewers.get_mut(attachment) else {
            return unavailable;
        };
        match action {
            TerminalViewerAction::Poll { .. } => {
                let Some(frame) = viewer.page.poll() else {
                    return TerminalViewerOutcome::Empty {};
                };
                if let Some(record) = frame_record(&frame) {
                    return TerminalViewerOutcome::Record(record);
                }
                // A frame that is not one ends its viewer, as a Host releases a viewer it cannot
                // serve.
                self.detach(attachment);
                TerminalViewerOutcome::Rejected {
                    reason: ViewerRejectedReason::HostRejected,
                }
            }
            TerminalViewerAction::FrameApplied { sequence, .. } => {
                viewer.page.frame_applied(sequence.get());
                TerminalViewerOutcome::FeedbackAccepted {}
            }
            TerminalViewerAction::NeedSnapshot { .. } => {
                viewer.page.need_snapshot();
                TerminalViewerOutcome::FeedbackAccepted {}
            }
            TerminalViewerAction::SetProjectionDemand { demand, .. } => {
                viewer.page.set_paused(*demand == ProjectionDemand::Paused);
                TerminalViewerOutcome::FeedbackAccepted {}
            }
            TerminalViewerAction::SetHistoryDemand { .. }
            | TerminalViewerAction::RowsApplied { .. }
            | TerminalViewerAction::HistoryObserved { .. } => {
                TerminalViewerOutcome::FeedbackAccepted {}
            }
            TerminalViewerAction::ReadRows { .. }
            | TerminalViewerAction::ReadViewportRows { .. } => {
                TerminalViewerOutcome::RowsRejected {
                    reason: ViewerRowsRejectedReason::HistoryEvicted,
                }
            }
            TerminalViewerAction::ReadProcessInfo { .. }
            | TerminalViewerAction::SelectionGesture { .. }
            | TerminalViewerAction::SelectionCommand { .. }
            | TerminalViewerAction::SelectionExport { .. }
            | TerminalViewerAction::SelectionExportChunkApplied { .. }
            | TerminalViewerAction::SelectionExportCancel { .. } => {
                TerminalViewerOutcome::Rejected {
                    reason: ViewerRejectedReason::HostRejected,
                }
            }
            TerminalViewerAction::Attach { .. }
            | TerminalViewerAction::AttachBinding { .. }
            | TerminalViewerAction::Detach { .. } => unavailable,
        }
    }

    /// Ends `attachment`'s viewer and the control it held; the page's viewer detaches as it drops.
    fn detach(&mut self, attachment: &ViewerId) {
        let Some(viewer) = self.viewers.remove(attachment) else {
            return;
        };
        if let Some(control) = self.controls.get_mut(&viewer.terminal) {
            control.release(attachment);
            if control.controller.is_none() && control.recent_focus.is_empty() {
                self.controls.remove(&viewer.terminal);
            }
        }
    }

    /// Attaches a new viewer to `terminal` on the page.
    fn attach(&mut self, terminal: &TerminalId) -> TerminalViewerOutcome {
        // The page's terminal identities serve as the Host's own.
        let (Ok(creation_id), Ok(host_terminal_id)) = (
            HostCreationId::parse(terminal.as_str()),
            HostTerminalId::parse(terminal.as_str()),
        ) else {
            return TerminalViewerOutcome::Rejected {
                reason: ViewerRejectedReason::TerminalUnavailable,
            };
        };
        let Some(attachment) = mint(&mut self.minted, ViewerId::parse) else {
            return TerminalViewerOutcome::Rejected {
                reason: ViewerRejectedReason::TerminalUnavailable,
            };
        };
        let identity = ViewerIdentity {
            attachment,
            host_epoch: self.host_epoch.clone(),
        };
        let Some(page) = self.page.attach(terminal.as_str(), &identity) else {
            return TerminalViewerOutcome::Rejected {
                reason: ViewerRejectedReason::TerminalUnavailable,
            };
        };
        self.viewers.insert(
            identity.attachment.clone(),
            Viewer {
                terminal: terminal.clone(),
                page,
            },
        );
        TerminalViewerOutcome::Attached {
            attachment_id: identity.attachment,
            creation_id,
            host_epoch: identity.host_epoch,
            host_terminal_id,
        }
    }

    fn control(&mut self, action: &TerminalControlAction) -> TerminalControlOutcome {
        let attachment = action.attachment_id();
        let Some(viewer) = self.viewers.get_mut(attachment) else {
            return TerminalControlOutcome::Rejected {
                reason: ControlRejectedReason::ViewerUnavailable,
            };
        };
        let control = self.controls.entry(viewer.terminal.clone()).or_default();
        let not_controller = TerminalControlOutcome::Rejected {
            reason: ControlRejectedReason::NotController,
        };
        match action {
            TerminalControlAction::Observe { .. } => observed(control, attachment),
            TerminalControlAction::Activate { .. } => {
                control.focus(attachment);
                observed(control, attachment)
            }
            TerminalControlAction::Acquire { .. }
                if control
                    .controller
                    .as_ref()
                    .is_some_and(|(holder, _)| holder != attachment) =>
            {
                TerminalControlOutcome::Rejected {
                    reason: ControlRejectedReason::ControllerBusy,
                }
            }
            TerminalControlAction::Acquire { .. } | TerminalControlAction::Takeover { .. } => {
                let Some(controller_id) = mint(&mut self.minted, ControllerId::parse) else {
                    return TerminalControlOutcome::Rejected {
                        reason: ControlRejectedReason::HostRejected,
                    };
                };
                control.controller = Some((attachment.clone(), controller_id.clone()));
                control.sequence = 0;
                control.geometry = None;
                TerminalControlOutcome::Acquired { controller_id }
            }
            TerminalControlAction::Input {
                controller_id,
                sequence,
                bytes,
                ..
            } => {
                if !control.controls(attachment, controller_id) {
                    return not_controller;
                }
                control.sequence = sequence.get();
                viewer.page.input(bytes.as_bytes());
                TerminalControlOutcome::InputAccepted {}
            }
            TerminalControlAction::Paste {
                controller_id,
                sequence,
                content,
                ..
            } => {
                if !control.controls(attachment, controller_id) {
                    return not_controller;
                }
                let Some(accepted_bytes) = u32::try_from(content.as_bytes().len())
                    .ok()
                    .and_then(|length| PasteAcceptedBytes::new(length).ok())
                else {
                    return TerminalControlOutcome::Rejected {
                        reason: ControlRejectedReason::HostInputLimitExceeded,
                    };
                };
                control.sequence = sequence.get();
                viewer.page.paste(content.as_bytes());
                TerminalControlOutcome::Pasted { accepted_bytes }
            }
            TerminalControlAction::Resize {
                controller_id,
                sequence,
                geometry,
                ..
            } => {
                if !control.controls(attachment, controller_id) {
                    return not_controller;
                }
                control.sequence = sequence.get();
                control.geometry = Some(*geometry);
                viewer.page.resize(*geometry);
                TerminalControlOutcome::Resized {
                    geometry: *geometry,
                }
            }
            TerminalControlAction::HostColors {
                controller_id,
                sequence,
                ..
            } => {
                if !control.controls(attachment, controller_id) {
                    return not_controller;
                }
                control.sequence = sequence.get();
                TerminalControlOutcome::HostColorsAccepted {}
            }
            // The page offers no paste events, so it declines a file paste as it declines
            // semantic input.
            TerminalControlAction::SemanticInput { controller_id, .. }
            | TerminalControlAction::PasteFile { controller_id, .. } => {
                if !control.controls(attachment, controller_id) {
                    return not_controller;
                }
                TerminalControlOutcome::Rejected {
                    reason: ControlRejectedReason::HostInputUnavailable,
                }
            }
            TerminalControlAction::Clear { .. } | TerminalControlAction::Reset { .. } => {
                TerminalControlOutcome::Rejected {
                    reason: ControlRejectedReason::HostRejected,
                }
            }
        }
    }
}

impl Control {
    /// Whether `attachment` holds the grant `controller_id`.
    fn controls(&self, attachment: &ViewerId, controller_id: &ControllerId) -> bool {
        self.controller
            .as_ref()
            .is_some_and(|(holder, grant)| holder == attachment && grant == controller_id)
    }

    /// Brings the terminal to the front for `attachment`.
    fn focus(&mut self, attachment: &ViewerId) {
        self.recent_focus.retain(|viewer| viewer != attachment);
        self.recent_focus.insert(0, attachment.clone());
        self.recent_focus.truncate(RECENT_FOCUS);
    }

    /// Forgets `attachment`, which detached, and its grant.
    fn release(&mut self, attachment: &ViewerId) {
        if self
            .controller
            .as_ref()
            .is_some_and(|(holder, _)| holder == attachment)
        {
            *self = Self {
                recent_focus: std::mem::take(&mut self.recent_focus),
                ..Self::default()
            };
        }
        self.recent_focus.retain(|viewer| viewer != attachment);
    }
}

/// The control state that `attachment` reads: the grant, its sequence and size only for the
/// viewer that holds it.
fn observed(control: &Control, attachment: &ViewerId) -> TerminalControlOutcome {
    let grant = control
        .controller
        .as_ref()
        .filter(|(holder, _)| holder == attachment)
        .map(|(_, grant)| grant.clone());
    let held = grant.is_some();
    TerminalControlOutcome::Observed {
        state: Box::new(TerminalControlState {
            controller: control
                .controller
                .as_ref()
                .map(|(holder, _)| holder.clone()),
            controller_id: grant,
            sequence: if held { control.sequence } else { 0 },
            geometry: control.geometry.filter(|_| held),
            recent_focus: control.recent_focus.clone(),
        }),
    }
}

/// The record a Server delivers for the page's `frame`: the frame in its transport envelope.
/// `None` when the page's frame is not one.
fn frame_record(frame: &[u8]) -> Option<Vec<u8>> {
    let route = inspect_terminal_frame_route(frame).ok()?;
    encode_transport_envelope(&Envelope {
        correlation_id: None,
        host_epoch: Some(route.host_epoch),
        kind: if route.base_revision.is_none() {
            SNAPSHOT_FRAME
        } else {
            DELTA_FRAME
        },
        optional_message: false,
        payload: frame,
        payload_encoding: PayloadEncoding::TerminalFrame,
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Event,
    })
    .ok()
}

/// The next identity after `minted`, in the domain `parse` reads; `None` once every identity is
/// spent.
fn mint<Identity>(
    minted: &mut u128,
    parse: fn(&str) -> Result<Identity, IdentityError>,
) -> Option<Identity> {
    let next = minted.checked_add(1)?;
    let identity = parse(&format!("{next:032x}")).ok()?;
    *minted = next;
    Some(identity)
}
