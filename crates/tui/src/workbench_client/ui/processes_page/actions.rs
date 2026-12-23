//! What a person does with a row of a page, by its key, its menu or a press on it. A service opens
//! as a click on its address in its terminal does; one of another machine reaches the system
//! browser through a port of this computer. A service stops at once and asks only where its
//! terminal ends with it; ending a process always asks, as it may hold work nobody saved.

use super::super::held_intent::HeldIntent;
use super::super::{ContextNavigationAdmission, WorkbenchClientUi, WorkbenchClientView};
use crate::client_view::ClientKey;
use crate::localization::WorkbenchClientNotice;
use crate::machine_settings::Request;
use crate::processes_page::values::{
    Act, Body, RowKey, Service, local_address, offers, service_address,
};
use crate::processes_page::{Connect, Ending, EndsWith, Question, QuestionToken};
use crate::terminal_content::SnapshotMember;
use crate::terminal_link_activation::Admission;
use crate::tui_capabilities::Capability;
use crate::tui_presentation::{GeometrySettlement, ModalPresentation};
use crate::workbench_projection::ClientMemberTarget;
use orchbee_workbench_protocol::{
    ProcessesAction, TerminalPresentationId, WebContentUrl, WorkbenchContentId,
};
use std::num::NonZeroU16;

/// The open question, and what a yes sends.
pub(super) struct Asking {
    question: Question,
    content: WorkbenchContentId,
    row: RowKey,
    act: Act,
    action: ProcessesAction,
}

impl Asking {
    pub(super) const fn act(&self) -> Act {
        self.act
    }

    pub(super) const fn content(&self) -> &WorkbenchContentId {
        &self.content
    }

    pub(super) const fn row(&self) -> &RowKey {
        &self.row
    }
}

impl WorkbenchClientUi {
    /// Does `act` with the row `key` of the page `content`, if the row offers it now.
    pub(in crate::workbench_client::ui) fn act_on_processes_row(
        &mut self,
        content: &WorkbenchContentId,
        key: &RowKey,
        act: Act,
    ) {
        let now = self.clock.now();
        let Some(page) = self.processes.pages.get_mut(content) else {
            return;
        };
        page.dismiss_outcomes(now);
        let Some(row) = page
            .row(key)
            .filter(|row| offers(row).contains(&(act, true)))
        else {
            return;
        };
        match (act, row.body.clone()) {
            (Act::Open, Body::Service(service)) => self.open_service(content, key, &service),
            (Act::OpenInSystemBrowser, Body::Service(service)) => {
                self.browse_service(content, key, &service);
            }
            (Act::CopyAddress, Body::Service(service)) => {
                self.copy_from_processes(
                    service
                        .forwarded
                        .map_or_else(|| service_address(&service), local_address),
                );
            }
            (Act::CopyCommand, Body::Process(process)) => self.copy_from_processes(process.command),
            (Act::GoToTerminal, body) => {
                let terminal = match &body {
                    Body::Service(service) => Some(&service.terminal),
                    Body::Other(other) => other.terminal.as_ref().map(|(terminal, _)| terminal),
                    Body::Terminal(terminal) => Some(&terminal.id),
                    Body::Process(process) => Some(&process.terminal),
                    _ => None,
                };
                if let Some(terminal) = terminal {
                    self.go_to_terminal(terminal);
                }
            }
            (Act::Forward | Act::StopForwarding, body) => {
                let (machine, port) = match body {
                    Body::Service(service) => (service.machine, service.port),
                    Body::Forward { machine, port, .. } => (machine, port),
                    _ => return,
                };
                let Some(machine) = machine.machine().cloned() else {
                    return;
                };
                let action = if act == Act::Forward {
                    ProcessesAction::Forward { machine, port }
                } else {
                    ProcessesAction::Unforward { machine, port }
                };
                self.ask_processes(content, key, act, action);
            }
            (Act::Stop, Body::Service(service)) if !service.ends_terminal => {
                self.ask_processes(
                    content,
                    key,
                    act,
                    ProcessesAction::StopService {
                        machine: service.machine,
                        port: service.port,
                        process: service.process,
                        end_terminal: false,
                    },
                );
            }
            (Act::Stop, Body::Service(_)) => {
                self.ask_before_ending(content, key, true);
            }
            (Act::EndProcess, Body::Process(process)) => {
                self.ask_before_ending(content, key, process.ends_terminal);
            }
            _ => {}
        }
    }

    /// Connects a machine as its button in Settings › Machines does, which the machine manager
    /// carries out.
    pub(super) fn connect_from_processes(&mut self, connect: Connect) {
        self.processes.connect = Some(connect);
    }

    /// The machine a person asked a page to connect, once.
    pub(in crate::workbench_client::ui) fn take_processes_connect(&mut self) -> Option<Request> {
        let Connect { machine, action } = self.processes.connect.take()?;
        Some(Request::Act {
            machine: machine.as_str().to_owned(),
            action,
        })
    }

    /// Opens a service as a click on its address in its terminal does.
    fn open_service(&mut self, content: &WorkbenchContentId, key: &RowKey, service: &Service) {
        let address = service_address(service);
        let member = self.service_member(&service.terminal);
        let Some((member, url)) = member.zip(WebContentUrl::parse(&address).ok()) else {
            self.report_link_notice(WorkbenchClientNotice::LinkFailed);
            return;
        };
        if self.link_route(&member).in_orchbee(&address) {
            self.open_peek_box(member, url);
        } else {
            self.browse_service(content, key, service);
        }
    }

    /// The bound terminal `presentation`, as a click in it would name it.
    fn service_member(&self, presentation: &TerminalPresentationId) -> Option<SnapshotMember> {
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        let place = crate::machine_agents::placement::placements(snapshot)
            .ok()?
            .into_iter()
            .find(|place| place.member == *presentation)?;
        Some(SnapshotMember {
            session: snapshot.session_id.clone(),
            context: place.context.location.terminal_context_id()?.clone(),
            tab: place.tab,
            panel: place.panel,
            presentation: place.member,
            worker: place.terminal.worker_id,
            terminal: place.terminal.terminal_id,
        })
    }

    /// Opens a service in the system browser, which reaches one of another machine through the port
    /// of this computer it is forwarded to, or is forwarded to first.
    fn browse_service(&mut self, content: &WorkbenchContentId, key: &RowKey, service: &Service) {
        if !self.capabilities.supports(Capability::Browser) {
            self.report_link_notice(WorkbenchClientNotice::Unsupported(Capability::Browser));
            return;
        }
        match (service.machine.machine(), service.forwarded) {
            (None, _) => self.browse(&service_address(service)),
            (Some(_), Some(port)) => self.browse_forwarded(port),
            (Some(machine), None) => {
                let action = ProcessesAction::Forward {
                    machine: machine.clone(),
                    port: service.port,
                };
                self.ask_processes(content, key, Act::OpenInSystemBrowser, action);
            }
        }
    }

    /// Opens `port` of this computer in the system browser.
    pub(super) fn browse_forwarded(&mut self, port: NonZeroU16) {
        self.browse(&local_address(port));
    }

    fn browse(&mut self, address: &str) {
        let admission = WebContentUrl::parse(address)
            .map_or(Admission::Unavailable, |url| self.links.admit_browser(url));
        match admission {
            Admission::Accepted => self.clear_synchronous_link_notice(),
            Admission::Busy => self.report_link_notice(WorkbenchClientNotice::LinkBusy),
            Admission::Unavailable => self.report_link_notice(WorkbenchClientNotice::LinkFailed),
        }
    }

    fn copy_from_processes(&mut self, text: String) {
        if !self.effects.enqueue_chrome(text)
            && let Some(state) = self.state.as_mut()
        {
            state.set_notice(WorkbenchClientNotice::CopyFailed);
        }
    }

    /// Shows and focuses the terminal `presentation` wherever it is, once a switch that is still
    /// landing or a background read lets it.
    pub(in crate::workbench_client::ui) fn go_to_terminal(
        &mut self,
        presentation: &TerminalPresentationId,
    ) {
        let place = self.state.as_ref().and_then(|state| {
            crate::machine_agents::placement::placements(state.cache().canonical_snapshot())
                .ok()?
                .into_iter()
                .find(|place| place.member == *presentation)
        });
        let admission = match place {
            Some(place) => self.navigate_terminal(
                &place.context,
                ClientMemberTarget {
                    tab: place.tab,
                    panel: place.panel,
                    presentation: place.member,
                },
                &place.terminal,
            ),
            None => ContextNavigationAdmission::Unavailable,
        };
        let notice = match admission {
            ContextNavigationAdmission::Current | ContextNavigationAdmission::Admitted => return,
            ContextNavigationAdmission::Busy if self.settling_for_user_action() => {
                self.hold_intent(HeldIntent::Terminal(presentation.clone()));
                return;
            }
            ContextNavigationAdmission::Busy => WorkbenchClientNotice::LocalBusy,
            ContextNavigationAdmission::Unavailable => WorkbenchClientNotice::MenuUnavailable,
        };
        if let Some(state) = self.state.as_mut() {
            state.set_notice(notice);
        }
    }

    /// Asks before the row `key` ends, and its terminal with it where `ends_terminal`; false when
    /// it cannot be asked, as something else has the keys or the row is gone.
    pub(super) fn ask_before_ending(
        &mut self,
        content: &WorkbenchContentId,
        key: &RowKey,
        ends_terminal: bool,
    ) -> bool {
        if self.retirement_failure.is_some() || self.view().capture_claims().exclusive_any() {
            return false;
        }
        let row = self
            .processes
            .pages
            .get(content)
            .and_then(|page| page.row(key));
        let (act, ending, action) = match row.map(|row| &row.body) {
            Some(Body::Service(service)) => (
                Act::Stop,
                Ending::Service {
                    command: service.command.clone(),
                    terminal: service.title.clone(),
                },
                ProcessesAction::StopService {
                    machine: service.machine.clone(),
                    port: service.port,
                    process: service.process,
                    end_terminal: ends_terminal,
                },
            ),
            Some(Body::Process(process)) => {
                let names = &self.processes.names;
                let Some(named) = names.terminals.get(&process.terminal) else {
                    return false;
                };
                (
                    Act::EndProcess,
                    Ending::Process {
                        program: process.program.clone(),
                        terminal: named.name.clone(),
                        workspace: names.workspaces[named.workspace].name.clone(),
                        with: if ends_terminal {
                            EndsWith::Terminal
                        } else if process.agent {
                            EndsWith::Agent
                        } else {
                            EndsWith::Nothing
                        },
                    },
                    ProcessesAction::EndProcess {
                        machine: process.machine.clone(),
                        process: process.process,
                        end_terminal: ends_terminal,
                    },
                )
            }
            _ => return false,
        };
        self.processes.token = self.processes.token.next();
        self.processes.asking = Some(Asking {
            question: Question::new(self.processes.token, ending),
            content: content.clone(),
            row: key.clone(),
            act,
            action,
        });
        true
    }

    /// The question has every key while it is open: `Enter` ends what it names once a frame painted
    /// it, `Esc` leaves it running, and any other key does nothing. False while `expected` is not
    /// the open question.
    pub(in crate::workbench_client) fn capture_end_question_key(
        &mut self,
        expected: QuestionToken,
        key: ClientKey,
    ) -> bool {
        let open = self
            .processes
            .asking
            .as_ref()
            .is_some_and(|asking| asking.question.token == expected);
        if open {
            match key {
                ClientKey::Escape => self.answer_end_question(expected, false),
                ClientKey::Enter => self.answer_end_question(expected, true),
                ClientKey::ControlB | ClientKey::Plain(_) | ClientKey::Other => {}
            }
        }
        open
    }

    /// Closes the question `token` with a yes or a no. Before a frame painted it, a yes does
    /// nothing.
    pub(in crate::workbench_client) fn answer_end_question(
        &mut self,
        token: QuestionToken,
        yes: bool,
    ) {
        let answered = self.processes.asking.take_if(|asking| {
            asking.question.token == token && (!yes || asking.question.interactive())
        });
        if let Some(asking) = answered.filter(|_| yes) {
            self.ask_processes(&asking.content, &asking.row, asking.act, asking.action);
            self.relist_processes(&asking.content);
        }
    }

    /// Settles what the last frame did with the question: one it painted takes an answer, one too
    /// large for the window at its first frame closes and says so, and one it no longer fits waits
    /// for a larger window.
    pub(in crate::workbench_client) fn after_end_question_draw(
        &mut self,
        draw: Option<ModalPresentation<QuestionToken>>,
    ) {
        let Some(asking) = &mut self.processes.asking else {
            return;
        };
        let question = &mut asking.question;
        question.drawn = false;
        match draw {
            Some(ModalPresentation::Presented(token)) if token == question.token => {
                question.drawn = true;
                question.phase.presented();
            }
            Some(ModalPresentation::NotPresented)
                if question.phase.geometry_blocked() == GeometrySettlement::Refused =>
            {
                self.processes.asking = None;
                self.processes_notice(WorkbenchClientNotice::DialogRefused);
            }
            _ => {}
        }
    }
}

impl<'a> WorkbenchClientView<'a> {
    /// The question before a service or process of a page ends.
    pub(crate) fn end_question(&self) -> Option<&'a Question> {
        Some(&self.processes?.asking.as_ref()?.question)
    }
}
