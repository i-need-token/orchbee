//! The window's Open Link box. A click whose web address the link setting sends to Orchbee leaves
//! it here: the box opens over the window, naming the address and the clicked terminal's machine,
//! where the page would run. `Enter` puts the page beside the terminal, `f` in the Workspace's
//! floating window and `t` in a new Tab after the terminal's, each through `content.web.open`, and
//! `b` opens it in the system browser instead, unless the address is local to the remote machine
//! the terminal runs on. The box closes as its page goes, and this window then shows the page where
//! it lands while the person has not acted since; a refusal says so on the status line. `Esc`, the
//! frame's close control and a press outside close it, and only a box a frame painted takes keys.

use super::WorkbenchClientUi;
use crate::client_view::ClientKey;
use crate::link_box::{LinkBoxBrowser, LinkBoxCard, LinkBoxStatus, LinkBoxToken};
use crate::localization::WorkbenchClientNotice;
use crate::terminal_content::SnapshotMember;
use crate::terminal_link_activation::Admission;
use crate::tui_presentation::{GeometrySettlement, ModalPresentation, PresentationPhase};
use crate::workbench_port::{PendingReply, WorkbenchPort};
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::{ContentChoice, MovedTarget};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::workbench::web_command::{
    WorkbenchWebCommandCommit as Commit, WorkbenchWebCommandPrecommit as Precommit,
    WorkbenchWebCommandSubmission as Submission, classify_web_outcome,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WebContentOpener, WebContentProfileChoice, WebContentUrl, WorkbenchAction,
    WorkbenchCommand, WorkbenchPlacement, WorkbenchRejectionReason as Rejection, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse, WorkbenchRevision, WorkbenchTabInsertIndex,
    WorkbenchWebOpenDestination,
};
use std::rc::Rc;
use std::time::Duration;

/// How long one page's opening waits for its reply.
const REPLY: Duration = Duration::from_secs(30);

/// How long a refused opening's notice stays on the status line.
const NOTICE: Duration = Duration::from_secs(5);

/// How often an opening the Server refused for a newer revision goes again.
const MAXIMUM_RESENDS: u8 = 3;

#[derive(Default)]
pub(super) struct LinkBoxes {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The last box's token.
    token: LinkBoxToken,
    shown: Option<Shown>,
    flight: Option<Flight>,
}

/// The open box and the terminal whose click opened it.
struct Shown {
    card: LinkBoxCard,
    member: SnapshotMember,
}

/// A page on its way.
struct Flight {
    command: Box<WorkbenchCommand>,
    request: Box<dyn PendingReply>,
    deadline: Instant,
    resends: u8,
    /// The Area this window showed when the key was pressed.
    shown: ClientContextLocation,
}

/// Where a key of the box puts its page.
#[derive(Clone, Copy)]
enum Place {
    Beside,
    Float,
    NewTab,
}

/// What a reply leaves.
enum Settled {
    Landed {
        terminal_context_id: orchbee_workbench_protocol::WorkbenchTerminalContextId,
        target: MovedTarget,
        revision: WorkbenchRevision,
    },
    Resend(WorkbenchRevision),
    Notice(WorkbenchClientNotice),
    /// Whether the page opened is unknown, so the layout is read again.
    Unknown,
}

impl LinkBoxes {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    pub(super) fn wake(&self) -> Option<Instant> {
        self.flight.as_ref().map(|flight| flight.deadline)
    }

    /// The open box.
    pub(super) fn card(&self) -> Option<&LinkBoxCard> {
        self.shown.as_ref().map(|shown| &shown.card)
    }
}

impl WorkbenchClientUi {
    /// Whether the Session serves web pages, which a clicked address needs to open here.
    pub(super) fn serves_web_pages(&self) -> bool {
        crate::session_capabilities::serves_web_pages(
            self.start_jobs.session_capabilities().as_ref(),
        )
    }

    /// Where the link setting sends clicked web addresses, from the Session's settings.
    pub(crate) fn set_link_opening(&mut self, opening: crate::link_opening::LinkOpening) {
        self.link_opening = opening;
    }

    /// Opens the box for `url`, which a click on the terminal `member` left; the click's notice
    /// says it could not when that terminal or this window's state is gone, or a task holds the
    /// keys now.
    pub(super) fn open_link_box(&mut self, member: SnapshotMember, url: WebContentUrl) {
        let opened =
            self.retirement_failure.is_none() && !self.view().capture_claims().exclusive_any();
        let Some(card) = opened.then(|| self.link_box_card(&member, url)).flatten() else {
            self.report_link_notice(WorkbenchClientNotice::LinkFailed);
            return;
        };
        self.link_boxes.shown = Some(Shown { card, member });
    }

    fn link_box_card(
        &mut self,
        member: &SnapshotMember,
        url: WebContentUrl,
    ) -> Option<LinkBoxCard> {
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        member.snapshot_member(snapshot)?;
        let placements = crate::machine_marks::Placements::of(snapshot, &member.context);
        let (machine, _) = placements.terminal(&member.presentation)?;
        let machine = machine.clone();
        let local = WorkbenchPlacement::Local;
        let marked = machine != local || *placements.workspace() != local;
        let browser = if machine != local && crate::link_opening::local_address(url.as_str()) {
            LinkBoxBrowser::Remote
        } else if self
            .capabilities
            .supports(crate::tui_capabilities::Capability::Browser)
        {
            LinkBoxBrowser::Available
        } else {
            LinkBoxBrowser::Unsupported
        };
        self.link_boxes.token = self.link_boxes.token.next();
        Some(LinkBoxCard {
            token: self.link_boxes.token,
            url,
            machine,
            marked,
            browser,
            status: None,
            phase: PresentationPhase::Pending,
            drawn: false,
        })
    }

    pub(super) fn close_link_box(&mut self) {
        self.link_boxes.shown = None;
    }

    /// The box owns every key while open: `Esc` closes it, `Enter`, `f` and `t` place its page,
    /// `b` opens it in the system browser, and any other key does nothing. Until a frame painted
    /// it, only `Esc` acts. Returns `false` while `expected` is not the open box.
    pub(in crate::workbench_client) fn capture_link_box_key(
        &mut self,
        expected: LinkBoxToken,
        key: ClientKey,
    ) -> bool {
        let Some(card) = self.link_boxes.card().filter(|card| card.token == expected) else {
            return false;
        };
        if key == ClientKey::Escape {
            self.close_link_box();
            return true;
        }
        if !card.interactive() {
            return true;
        }
        match key {
            ClientKey::Enter => self.place_page(Place::Beside),
            ClientKey::Plain('f') => self.place_page(Place::Float),
            ClientKey::Plain('t') => self.place_page(Place::NewTab),
            ClientKey::Plain('b') => self.open_in_browser(),
            _ => {}
        }
        true
    }

    fn set_link_box_status(&mut self, status: LinkBoxStatus) {
        if let Some(shown) = &mut self.link_boxes.shown {
            shown.card.status = Some(status);
        }
    }

    /// Sends the box's page to `place`; the box closes once it is on its way.
    fn place_page(&mut self, place: Place) {
        if self.link_boxes.flight.is_some() {
            self.set_link_box_status(LinkBoxStatus::Busy);
            return;
        }
        let Some(shown) = self.link_boxes.shown.take() else {
            return;
        };
        let sent = self
            .page_open_action(&shown, place)
            .is_some_and(|(action, location)| {
                self.send_page_open(action, location, None, (0, None))
            });
        if !sent {
            self.set_page_notice(WorkbenchClientNotice::PageNotOpened);
        }
    }

    /// The command that opens the box's page at `place`, and the Area this window shows.
    fn page_open_action(
        &self,
        shown: &Shown,
        place: Place,
    ) -> Option<(WorkbenchAction, ClientContextLocation)> {
        if !self.serves_web_pages() {
            return None;
        }
        let state = self.state.as_ref()?;
        let snapshot = state.cache().canonical_snapshot();
        let member = &shown.member;
        member.snapshot_member(snapshot)?;
        let workspace_id = snapshot
            .navigation
            .context_workspace(&member.context)?
            .workspace_id
            .clone();
        let destination = match place {
            Place::Beside => WorkbenchWebOpenDestination::Beside {
                terminal_context_id: member.context.clone(),
                tab_id: member.tab.clone(),
                panel_id: member.panel.clone(),
            },
            Place::Float => WorkbenchWebOpenDestination::Float { raised: false },
            Place::NewTab => {
                // The new Tab goes right after the terminal's.
                let index = snapshot
                    .terminal_contexts
                    .iter()
                    .find(|context| context.terminal_context_id == member.context)?
                    .tabs
                    .iter()
                    .position(|tab| tab.tab_id == member.tab)?;
                WorkbenchWebOpenDestination::NewTab {
                    terminal_context_id: member.context.clone(),
                    index: WorkbenchTabInsertIndex::new(index + 1).ok(),
                }
            }
        };
        let action = WorkbenchAction::WebContentOpen {
            workspace_id,
            machine: shown.card.machine.clone(),
            profile: WebContentProfileChoice::Default {},
            url: Some(shown.card.url.clone()),
            file_url: None,
            opener: Some(WebContentOpener::Terminal {
                presentation_id: member.presentation.clone(),
            }),
            adopt: None,
            destination,
        };
        Some((action, state.cache().location().clone()))
    }

    /// Opens the box's address in the system browser, which the link lane runs.
    fn open_in_browser(&mut self) {
        let Some(card) = self.link_boxes.card() else {
            return;
        };
        match card.browser {
            LinkBoxBrowser::Available => {}
            // The box already says why.
            LinkBoxBrowser::Remote => return,
            LinkBoxBrowser::Unsupported => {
                self.set_link_box_status(LinkBoxStatus::NoBrowser);
                return;
            }
        }
        let url = card.url.clone();
        match self.links.admit_browser(url) {
            Admission::Accepted => {
                self.clear_synchronous_link_notice();
                self.close_link_box();
            }
            Admission::Busy => self.set_link_box_status(LinkBoxStatus::Busy),
            Admission::Unavailable => {
                self.close_link_box();
                self.report_link_notice(WorkbenchClientNotice::LinkFailed);
            }
        }
    }

    /// Sends one opening, the `resends`th time, at `revision` or the layout's; false when it
    /// could not go out. A resend of `previous` keeps showing the page where it lands while that
    /// one did.
    fn send_page_open(
        &mut self,
        action: WorkbenchAction,
        shown: ClientContextLocation,
        revision: Option<WorkbenchRevision>,
        (resends, previous): (u8, Option<&WorkbenchRequestId>),
    ) -> bool {
        let now = self.clock.now();
        let (Some(state), Some(origin), Some(Ok(request_id))) = (
            self.state.as_mut(),
            self.link_boxes.origin.as_ref(),
            self.mailbox
                .as_ref()
                .map(|mailbox| mailbox.allocate_workbench_request_id()),
        ) else {
            return false;
        };
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id,
            session_id: state.cache().session_id().clone(),
            expected_revision: revision.unwrap_or_else(|| state.cache().revision()),
            action,
        };
        let deadline = now + REPLY;
        let Ok(request) = origin.request(&WorkbenchRequest::Command(command.clone()), deadline)
        else {
            return false;
        };
        state.note_move_sent(command.request_id.clone(), previous);
        self.link_boxes.flight = Some(Flight {
            command: Box::new(command),
            request,
            deadline,
            resends,
            shown,
        });
        true
    }

    /// Settles the opening's reply; true when what shows changed.
    pub(super) fn drive_link_box(&mut self) -> bool {
        let Some(reply) = self
            .link_boxes
            .flight
            .as_ref()
            .and_then(|flight| flight.request.poll())
        else {
            return false;
        };
        let Some(flight) = self.link_boxes.flight.take() else {
            return false;
        };
        match settle(&flight.command, reply) {
            Settled::Landed {
                terminal_context_id,
                target,
                revision,
            } => {
                if let Some(state) = self.state.as_mut() {
                    state.note_move_landed(
                        &flight.command.request_id,
                        flight.shown,
                        terminal_context_id,
                        target,
                        revision,
                    );
                }
            }
            Settled::Resend(revision) if flight.resends < MAXIMUM_RESENDS => {
                let Flight {
                    command,
                    resends,
                    shown,
                    ..
                } = flight;
                let previous = command.request_id;
                if !self.send_page_open(
                    command.action,
                    shown,
                    Some(revision),
                    (resends + 1, Some(&previous)),
                ) {
                    self.set_page_notice(WorkbenchClientNotice::PageNotOpened);
                }
            }
            Settled::Resend(_) => self.set_page_notice(WorkbenchClientNotice::PageNotOpened),
            Settled::Notice(notice) => self.set_page_notice(notice),
            Settled::Unknown => {
                self.set_page_notice(WorkbenchClientNotice::ChangeOutcomeUnknown);
                if let Some(state) = self.state.as_mut() {
                    state.owe_publication_read();
                }
            }
        }
        true
    }

    fn set_page_notice(&mut self, notice: WorkbenchClientNotice) {
        let until = self.clock.now() + NOTICE;
        self.command_notice.set(Some((notice, until)));
    }

    /// Settles what the last frame did with the box: a box it painted takes keys, one too large
    /// for the window at its first frame closes and says so, and one it no longer fits waits for a
    /// larger window.
    pub(in crate::workbench_client) fn after_link_box_draw(
        &mut self,
        draw: Option<ModalPresentation<LinkBoxToken>>,
    ) {
        let Some(shown) = &mut self.link_boxes.shown else {
            return;
        };
        let card = &mut shown.card;
        match draw {
            Some(ModalPresentation::Presented(token)) => {
                card.drawn = token == card.token;
                if card.drawn {
                    card.phase.presented();
                }
            }
            Some(ModalPresentation::NotPresented) => {
                card.drawn = false;
                if card.phase.geometry_blocked() == GeometrySettlement::Refused {
                    self.close_link_box();
                    self.set_page_notice(WorkbenchClientNotice::DialogRefused);
                }
            }
            None => card.drawn = false,
        }
    }
}

/// What `reply` to the opening `command` leaves.
fn settle(command: &WorkbenchCommand, reply: Result<WorkbenchResponse, bool>) -> Settled {
    let outcome = match reply {
        Ok(WorkbenchResponse::Command(result)) if result.request_id == command.request_id => {
            result.outcome
        }
        Err(false) => return Settled::Notice(WorkbenchClientNotice::PageNotOpened),
        Ok(_) | Err(true) => return Settled::Unknown,
    };
    match classify_web_outcome(command, outcome) {
        Ok(Submission::Committed(
            Commit::WebContentOpened {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            }
            | Commit::WebContentExisting {
                revision,
                content_id,
                terminal_context_id,
                tab_id,
                panel_id,
            },
        )) => Settled::Landed {
            terminal_context_id,
            target: MovedTarget {
                tab: tab_id,
                panel: panel_id,
                shown: Some(ContentChoice::Card(content_id.as_str().to_owned())),
            },
            revision,
        },
        Ok(Submission::DefinitePrecommit(Precommit::Rejected { revision, reason })) => match reason
        {
            Rejection::RevisionMismatch => Settled::Resend(revision),
            Rejection::UrlInvalid => Settled::Notice(WorkbenchClientNotice::PageAddressRefused),
            _ => Settled::Notice(WorkbenchClientNotice::PageNotOpened),
        },
        Ok(Submission::DefinitePrecommit(_) | Submission::DefinitelyNotSubmitted(_)) => {
            Settled::Notice(WorkbenchClientNotice::PageNotOpened)
        }
        Ok(Submission::Committed(_) | Submission::OutcomeUnknown { .. }) | Err(_) => {
            Settled::Unknown
        }
    }
}
