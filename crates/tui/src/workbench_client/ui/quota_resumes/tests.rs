//! A person's word about the limit in the focused terminal is sent once.
use super::*;
use crate::workbench_port::{ChangeWatch, RecordStream};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{PanelAgentResult, PanelNode, QuotaResumeState, StreamMode};
use std::{cell::RefCell, io};

const LIMIT: u64 = 1_800_000_000_000;

fn view(state: QuotaResumeState) -> QuotaResumeView {
    QuotaResumeView {
        state,
        resumes_at: LIMIT,
        sends: None,
    }
}

/// A Server that does what it is asked.
#[derive(Default)]
struct Server(RefCell<Vec<(u64, QuotaResumeChoice)>>);

struct Done(PanelAgentRequest);

impl PendingReply for Done {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        let PanelAgentAction::QuotaResumeChoose {
            presentation_id,
            expected_binding,
            choice,
            ..
        } = &self.0.action
        else {
            return Some(Err(true));
        };
        let resume = match choice {
            QuotaResumeChoice::Resume => Some(view(QuotaResumeState::Waiting)),
            QuotaResumeChoice::Decline => Some(view(QuotaResumeState::Offered)),
            QuotaResumeChoice::Hide => None,
        };
        Some(Ok(WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: self.0.request_id.clone(),
            session_id: self.0.session_id.clone(),
            outcome: PanelAgentOutcome::QuotaResumeChosen {
                presentation: Box::new(PresentationQuotaResumeRow {
                    presentation_id: presentation_id.clone(),
                    binding: Some(expected_binding.clone()),
                    resume,
                }),
            },
        })))
    }
}

impl WorkbenchPort for Server {
    fn is_local(&self) -> bool {
        true
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        None
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        let next = self.0.borrow().len() + 1;
        WorkbenchRequestId::parse(&format!("{next:032x}")).map_err(|_| ())
    }
    fn request(&self, request: &WorkbenchRequest, _: Instant) -> io::Result<Box<dyn PendingReply>> {
        let WorkbenchRequest::PanelAgent(request) = request else {
            return Err(io::ErrorKind::Unsupported.into());
        };
        if let PanelAgentAction::QuotaResumeChoose {
            resumes_at, choice, ..
        } = request.action
        {
            self.0.borrow_mut().push((resumes_at, choice));
        }
        Ok(Box::new(Done(request.clone())))
    }
    fn subscribe(&self, _: &WorkbenchRequest, _: StreamMode) -> io::Result<Box<dyn RecordStream>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
}

/// The line's button turns into its opposite under the pointer, so the second click of a double
/// click on "Resume" would call the resume off again.
#[test]
fn a_double_click_asks_once() {
    use QuotaResumeChoice::{Decline, Resume};
    let source = super::super::tests::membership::snapshot(1, 1);
    let PanelNode::Panel(panel) = &source.terminal_contexts[0].tabs[0].root else {
        unreachable!("a one-Panel Tab");
    };
    let presentation = panel.sole_terminal().unwrap().primary_presentation.clone();
    let (mut ui, _, clock, _) = super::super::tests::ready::ready_ui_with_snapshot(source);
    let server = Rc::new(Server::default());
    ui.quota_resumes.set_origin(server.clone());
    ui.receive_quota_resumes(vec![PresentationQuotaResumeRow {
        presentation_id: presentation.presentation_id,
        binding: presentation.binding,
        resume: Some(view(QuotaResumeState::Offered)),
    }]);
    let click = |ui: &mut WorkbenchClientUi| {
        let choice = ui.quota_resume_line().unwrap().choice();
        ui.choose_quota_resume(choice);
    };
    // The second click comes before the answer, or just after it.
    click(&mut ui);
    click(&mut ui);
    ui.drive_quota_resumes();
    clock.advance(Duration::from_millis(150));
    click(&mut ui);
    assert_eq!(*server.0.borrow(), [(LIMIT, Resume)]);
    // One that was meant for what stands there now acts.
    clock.advance(Duration::from_secs(1));
    click(&mut ui);
    assert_eq!(*server.0.borrow(), [(LIMIT, Resume), (LIMIT, Decline)]);
}
