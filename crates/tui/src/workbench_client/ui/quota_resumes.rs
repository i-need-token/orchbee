//! Whether an Agent goes on by itself once its usage limit has reset, as this Client shows and
//! changes it. The Server owns every value: rows of its `quota-resumes` streams say when, what is
//! sent and what became of it. This owner keeps those rows and sends one person's word at a time,
//! which shows only as the Server's answer or its next row, never as what was asked for.

use super::{WorkbenchClientNotice, WorkbenchClientUi, agent_confirmations::shown};
use crate::{
    localization::QuotaResumeLine,
    workbench_port::{PendingReply, WorkbenchPort},
    workbench_projection::ClientTerminalBinding,
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentOutcome, PanelAgentRequest, PresentationBinding,
    PresentationQuotaResumeRow, ProtocolVersion, QuotaResumeChoice, QuotaResumeView,
    TerminalPresentationId, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
};
use std::{collections::HashMap, rc::Rc, time::Duration};

/// How long one change waits for its reply. The Server applies it under one lock and answers at
/// once, so a later answer means the request was lost.
const REPLY: Duration = Duration::from_secs(10);
/// How long a failed change stays on the status line.
const NOTICE: Duration = Duration::from_secs(4);
/// A press so soon after one is the second of a double click. The line's action has turned into its
/// opposite by then, and would take the first one back.
const SAME_PRESS: Duration = Duration::from_millis(500);

#[derive(Default)]
pub(super) struct QuotaResumes {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The Presentations whose Agent stands at its usage limit.
    rows: HashMap<TerminalPresentationId, (PresentationBinding, QuotaResumeView)>,
    flight: Option<Flight>,
    /// When the last change was sent.
    sent: Option<Instant>,
    changed: bool,
}

struct Flight {
    request_id: WorkbenchRequestId,
    request: Box<dyn PendingReply>,
    presentation: TerminalPresentationId,
    choice: QuotaResumeChoice,
    deadline: Instant,
}

impl QuotaResumes {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn WorkbenchPort>) {
        self.origin = Some(origin);
    }

    /// When the flight needs a turn without a reply: its deadline.
    pub(super) fn wake(&self) -> Option<Instant> {
        self.flight.as_ref().map(|flight| flight.deadline)
    }
}

impl WorkbenchClientUi {
    /// The usage limit that the focused Panel's terminal shows, while this Client's Workbench binds
    /// its Presentation to the terminal the row was read for.
    fn focused_quota_resume(
        &self,
    ) -> Option<(
        &TerminalPresentationId,
        &PresentationBinding,
        &QuotaResumeView,
    )> {
        if self.retirement.is_some() {
            return None;
        }
        let (_, presentation) = shown(self.state.as_ref()?).find(|(focused, _)| *focused)?;
        let (binding, resume) = self.quota_resumes.rows.get(presentation)?;
        let current = self.agent_index.binding(presentation).flatten()?;
        (current == &ClientTerminalBinding::from(binding)).then_some((
            presentation,
            binding,
            resume,
        ))
    }

    /// What the status line says about it.
    pub(super) fn quota_resume_line(&self) -> Option<QuotaResumeLine<'_>> {
        let (_, _, resume) = self.focused_quota_resume()?;
        let now = self.clock.unix_millis().unwrap_or(resume.resumes_at);
        Some(QuotaResumeLine {
            resume,
            at: self.minute_here(resume.resumes_at),
            now: self.minute_here(now),
        })
    }

    /// Stops following: another Session's rows, or a Server that no longer serves them.
    pub fn forget_quota_resumes(&mut self) {
        let resumes = &mut self.quota_resumes;
        resumes.changed |= !resumes.rows.is_empty();
        resumes.rows.clear();
        resumes.flight = None;
    }

    /// Rows of the Server's `quota-resumes` streams. Reports whether anything shown changed.
    pub fn receive_quota_resumes(&mut self, rows: Vec<PresentationQuotaResumeRow>) -> bool {
        if self.retirement.is_some() {
            return false;
        }
        let kept = &mut self.quota_resumes.rows;
        let mut changed = false;
        for row in rows {
            let next = row.binding.zip(row.resume);
            if kept.get(&row.presentation_id) == next.as_ref() {
                continue;
            }
            changed = true;
            match next {
                Some(next) => kept.insert(row.presentation_id, next),
                None => kept.remove(&row.presentation_id),
            };
        }
        changed
    }

    /// Sends a person's word about the limit that the focused terminal shows. Its outcome arrives on
    /// a later turn.
    pub(super) fn choose_quota_resume(&mut self, choice: QuotaResumeChoice) {
        let now = self.clock.now();
        let resumes = &self.quota_resumes;
        let same_press = resumes
            .sent
            .is_some_and(|sent| now.saturating_duration_since(sent) <= SAME_PRESS);
        if resumes.flight.is_some() || same_press {
            return;
        }
        if let Some(flight) = self.send_quota_resume(choice, now) {
            self.quota_resumes.flight = Some(flight);
            self.quota_resumes.sent = Some(now);
        } else {
            self.note_quota_resume_not_changed(choice);
        }
    }

    /// Closes the line, where it is one that closes.
    pub(super) fn dismiss_quota_resume(&mut self) {
        if self
            .quota_resume_line()
            .is_some_and(|line| line.choice() == QuotaResumeChoice::Resume)
        {
            self.choose_quota_resume(QuotaResumeChoice::Hide);
        }
    }

    fn send_quota_resume(&self, choice: QuotaResumeChoice, now: Instant) -> Option<Flight> {
        let (presentation, binding, resume) = self.focused_quota_resume()?;
        let origin = self.quota_resumes.origin.as_ref()?;
        let request_id = origin.request_id().ok()?;
        let request = PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: self.state.as_ref()?.cache().session_id().clone(),
            // The terminal and the limit the person saw; the Server refuses any other.
            action: PanelAgentAction::QuotaResumeChoose {
                presentation_id: presentation.clone(),
                expected_binding: binding.clone(),
                resumes_at: resume.resumes_at,
                choice,
            },
        };
        let deadline = now + REPLY;
        let request = origin
            .request(&WorkbenchRequest::PanelAgent(request), deadline)
            .ok()?;
        Some(Flight {
            request_id,
            request,
            presentation: presentation.clone(),
            choice,
            deadline,
        })
    }

    /// Settles the flight's reply and reports whether anything shown changed.
    pub(super) fn drive_quota_resumes(&mut self) -> bool {
        let resumes = &mut self.quota_resumes;
        let mut changed = std::mem::take(&mut resumes.changed);
        // A Presentation that left the Workbench has no row to say so.
        let index = &self.agent_index;
        let before = resumes.rows.len();
        resumes
            .rows
            .retain(|presentation, _| index.binding(presentation).is_some());
        changed |= resumes.rows.len() != before;
        let Some(reply) = resumes
            .flight
            .as_ref()
            .and_then(|flight| flight.request.poll())
        else {
            return changed;
        };
        let Some(flight) = resumes.flight.take() else {
            return changed;
        };
        match reply {
            Ok(WorkbenchResponse::PanelAgent(result)) if result.request_id == flight.request_id => {
                match result.outcome {
                    PanelAgentOutcome::QuotaResumeChosen { presentation }
                        if presentation.presentation_id == flight.presentation =>
                    {
                        self.receive_quota_resumes(vec![*presentation]);
                    }
                    _ => self.note_quota_resume_not_changed(flight.choice),
                }
            }
            Ok(_) | Err(_) => self.note_quota_resume_not_changed(flight.choice),
        }
        true
    }

    /// Nothing is said of a line that did not close: it still stands there.
    fn note_quota_resume_not_changed(&mut self, choice: QuotaResumeChoice) {
        if choice != QuotaResumeChoice::Hide {
            let until = self.clock.now() + NOTICE;
            self.command_notice
                .set(Some((WorkbenchClientNotice::ChoiceNotApplied, until)));
        }
    }
}

#[cfg(test)]
mod tests;
