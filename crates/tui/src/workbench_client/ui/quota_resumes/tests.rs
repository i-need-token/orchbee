//! What this Client says about an Agent's usage limit, from the Server's rows and what a person
//! closed here.
use super::*;
use crate::{
    action_menu::{MenuAction, MenuTarget},
    workbench_port::{ChangeWatch, RecordStream},
};
use orchbee_client_server_protocol::ControllerId;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    PanelAgentResult, PanelNode, PresentationBinding, QuotaResumeStop, Snapshot, StreamMode,
    TerminalId, WorkerId,
};
use std::{cell::RefCell, io};

fn view(notice: u64, phase: QuotaResumePhase) -> QuotaResumeView {
    QuotaResumeView {
        notice,
        phase,
        stop: None,
        at: Some(1_800_000_000_000),
        due: false,
        draft: false,
        prompt: "continue".to_owned(),
    }
}

/// The terminal that a one-Panel Workbench shows.
fn shown_terminal(source: &Snapshot) -> (TerminalPresentationId, PresentationBinding) {
    let PanelNode::Panel(panel) = &source.terminal_contexts[0].tabs[0].root else {
        unreachable!("a one-Panel Tab");
    };
    let presentation = &panel.sole_terminal().unwrap().primary_presentation;
    (
        presentation.presentation_id.clone(),
        presentation.binding.clone().unwrap(),
    )
}

fn typing() -> ControllerMode {
    ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap())
}

/// The line must speak of the focused terminal's own notice, and closing it must last for that
/// notice and no longer: a line that stayed away would hide the next limit's resume.
#[test]
fn a_closed_line_stays_away_for_its_own_notice_alone() {
    use QuotaResumePhase::{CalledOff, Stopped, Unknown, Waiting};
    let source = super::super::tests::membership::snapshot(1, 1);
    let (presentation_id, binding) = shown_terminal(&source);
    let row = |binding: &PresentationBinding, resume| PresentationQuotaResumeRow {
        presentation_id: presentation_id.clone(),
        binding: Some(binding.clone()),
        resume,
    };
    let ready = super::super::tests::ready::ready_ui_with_mode;
    let mut viewer = ready(source.clone(), ControllerMode::ReadOnly).0;
    let mut ui = ready(source, typing()).0;
    let line = |ui: &WorkbenchClientUi| {
        ui.quota_resume_line()
            .map(|(seen, line)| (seen.notice, line.choice))
    };

    // A view that types into nothing decides nothing either.
    viewer.receive_quota_resumes(vec![row(&binding, Some(view(1, Waiting)))]);
    assert_eq!(line(&viewer), Some((1, None)));

    assert!(ui.receive_quota_resumes(vec![row(&binding, Some(view(1, Waiting)))]));
    assert_eq!(line(&ui), Some((1, Some(false))));
    let choice = |ui: &WorkbenchClientUi| {
        ui.quota_resume_choice()
            .map(|(seen, ask)| (seen.clone(), ask))
    };
    let (first, _) = choice(&ui).unwrap();
    // The prefix's own way out is no word about the line.
    ui.apply_client_action(crate::client_actions::ClientAction::DismissPrefix);
    assert_eq!(line(&ui), Some((1, Some(false))));
    ui.close_quota_resume(&first);
    assert_eq!(line(&ui), None);
    // The menu still changes what follows, and later rows about the notice stay unsaid.
    assert_eq!(choice(&ui), Some((first.clone(), false)));
    ui.receive_quota_resumes(vec![row(&binding, Some(view(1, CalledOff)))]);
    assert_eq!(line(&ui), None);
    assert_eq!(choice(&ui), Some((first.clone(), true)));
    // A terminal that hid the notice for a while, as a suspended Agent's does, shows the same one.
    ui.receive_quota_resumes(vec![row(&binding, None)]);
    ui.drive_quota_resumes();
    assert_eq!(choice(&ui), None);
    ui.receive_quota_resumes(vec![row(&binding, Some(view(1, CalledOff)))]);
    assert_eq!(line(&ui), None);
    ui.receive_quota_resumes(vec![row(&binding, Some(view(2, Waiting)))]);
    assert_eq!(line(&ui), Some((2, Some(false))));
    // A late press on the first one's `[x]` leaves the second one's line.
    ui.close_quota_resume(&first);
    assert_eq!(line(&ui), Some((2, Some(false))));

    // Nothing can be asked for where no time is known, and a later Server's phase says nothing.
    let mut timeless = view(3, Stopped);
    (timeless.at, timeless.stop) = (None, Some(QuotaResumeStop::NoTime));
    ui.receive_quota_resumes(vec![row(&binding, Some(timeless))]);
    assert_eq!(line(&ui), Some((3, None)));
    ui.receive_quota_resumes(vec![row(&binding, Some(view(4, Unknown)))]);
    assert_eq!(line(&ui), None);

    // A row read for another terminal than the one the Presentation shows says nothing here.
    let other = PresentationBinding {
        terminal_id: TerminalId::parse(&format!("{:032x}", 9001)).unwrap(),
        worker_id: WorkerId::parse(&format!("{:032x}", 9101)).unwrap(),
    };
    ui.receive_quota_resumes(vec![row(&other, Some(view(5, Waiting)))]);
    assert_eq!(line(&ui), None);
}

/// A Server that applies each choice when it is asked for the answer.
#[derive(Default)]
struct Applies {
    asked: RefCell<Vec<(u64, bool)>>,
}

struct Applied(PanelAgentRequest);

impl PendingReply for Applied {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        let PanelAgentAction::QuotaResumeChoose {
            presentation_id,
            expected_binding,
            notice,
            resume,
        } = &self.0.action
        else {
            return Some(Err(true));
        };
        let phase = if *resume {
            QuotaResumePhase::Waiting
        } else {
            QuotaResumePhase::CalledOff
        };
        Some(Ok(WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: self.0.request_id.clone(),
            session_id: self.0.session_id.clone(),
            outcome: PanelAgentOutcome::QuotaResumeChosen {
                presentation: Box::new(PresentationQuotaResumeRow {
                    presentation_id: presentation_id.clone(),
                    binding: Some(expected_binding.clone()),
                    resume: Some(view(*notice, phase)),
                }),
            },
        })))
    }
}

impl WorkbenchPort for Applies {
    fn is_local(&self) -> bool {
        true
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        None
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        let next = self.asked.borrow().len() + 1;
        WorkbenchRequestId::parse(&format!("{next:032x}")).map_err(|_| ())
    }
    fn request(&self, request: &WorkbenchRequest, _: Instant) -> io::Result<Box<dyn PendingReply>> {
        let WorkbenchRequest::PanelAgent(request) = request else {
            return Err(io::ErrorKind::Unsupported.into());
        };
        if let PanelAgentAction::QuotaResumeChoose { notice, resume, .. } = request.action {
            self.asked.borrow_mut().push((notice, resume));
        }
        Ok(Box::new(Applied(request.clone())))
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

/// The line's action turns into its opposite under the pointer, so a double click on "Don't resume"
/// would ask for the resume again, and an open menu would act on whatever limit came since.
#[test]
fn a_press_acts_once_and_on_the_notice_it_was_made_on() {
    use QuotaResumePhase::Waiting;
    let source = super::super::tests::membership::snapshot(1, 1);
    let (presentation_id, binding) = shown_terminal(&source);
    let row = |notice| PresentationQuotaResumeRow {
        presentation_id: presentation_id.clone(),
        binding: Some(binding.clone()),
        resume: Some(view(notice, Waiting)),
    };
    let (mut ui, _, clock, _) = super::super::tests::ready::ready_ui_with_mode(source, typing());
    let server = Rc::new(Applies::default());
    ui.quota_resumes.set_origin(server.clone());
    ui.receive_quota_resumes(vec![row(1)]);
    // A click presses what the line offers then.
    let click = |ui: &mut WorkbenchClientUi| {
        let (seen, ask) = ui.quota_resume_choice().unwrap();
        let seen = seen.clone();
        ui.choose_quota_resume(&seen, ask);
    };

    // The second click comes before the answer, or just after it.
    click(&mut ui);
    click(&mut ui);
    ui.drive_quota_resumes();
    clock.advance(Duration::from_millis(150));
    click(&mut ui);
    assert_eq!(*server.asked.borrow(), [(1, false)]);
    assert!(ui.view().notice().is_none(), "the change did apply");
    // A press that was made on what stands there now acts.
    clock.advance(Duration::from_secs(1));
    click(&mut ui);
    ui.drive_quota_resumes();
    assert_eq!(*server.asked.borrow(), [(1, false), (1, true)]);

    // The next limit comes up under the open menu.
    assert!(ui.open_action_menu(MenuTarget::Global, None, false));
    ui.receive_quota_resumes(vec![row(2)]);
    let view = ui.view();
    let held: Vec<_> = (view.action_menu().unwrap().actions.iter())
        .filter_map(|action| match action {
            MenuAction::QuotaResume { ask, seen } => Some((seen.as_ref()?.notice, *ask)),
            _ => None,
        })
        .collect();
    assert_eq!(held, [(1, false)]);
}
