//! When an Agent that stopped at its usage limit goes on by itself, as this Client shows and
//! changes it. The Server owns every value but whether a person closed the line: rows of its
//! `quota-resumes` streams say when the resume is due, what it sends and what became of it. This
//! owner keeps those rows and sends one change at a time. A choice made here shows only as the
//! Server's answer or its next row, never as what was asked for.

use super::{WorkbenchClientNotice, WorkbenchClientUi, agent_confirmations::shown};
use crate::{
    client_actions::SeenQuotaNotice,
    localization::{QuotaResumeLine, QuotaResumeTime},
    terminal_events::DOUBLE_CLICK_INTERVAL,
    workbench_port::{PendingReply, WorkbenchPort},
    workbench_projection::ClientTerminalBinding,
    workbench_state::ControllerMode,
};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentOutcome, PanelAgentRequest, PresentationQuotaResumeRow,
    ProtocolVersion, QuotaResumePhase, QuotaResumeView, TerminalPresentationId, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse,
};
use std::{collections::HashMap, rc::Rc, time::Duration};

/// How long one change waits for its reply. The Server applies it under one lock and answers at
/// once, so a later answer means the request was lost.
const REPLY: Duration = Duration::from_secs(10);
/// How long a failed change stays on the status line.
const NOTICE: Duration = Duration::from_secs(4);

/// The line about the focused terminal's notice, and the notice that a press on it is about.
pub(crate) type ShownLine<'a> = (&'a SeenQuotaNotice, QuotaResumeLine<'a>);

#[derive(Default)]
pub(super) struct QuotaResumes {
    origin: Option<Rc<dyn WorkbenchPort>>,
    /// The Presentations whose Agent stands at a usage-limit notice.
    rows: HashMap<TerminalPresentationId, Entry>,
    /// The notice whose line a person closed, which changes nothing else. It outlasts the row: the
    /// Server sends none while the terminal hides the notice, and the same one once it is back.
    closed: HashMap<TerminalPresentationId, SeenQuotaNotice>,
    flight: Option<Flight>,
    changed: bool,
}

struct Entry {
    seen: SeenQuotaNotice,
    resume: QuotaResumeView,
    /// When the line's action last turned into its opposite.
    turned: Option<Instant>,
}

struct Flight {
    request_id: WorkbenchRequestId,
    request: Box<dyn PendingReply>,
    seen: SeenQuotaNotice,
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

/// What a person can ask for about `resume`: to have the Agent go on, or not to.
const fn offered(resume: &QuotaResumeView) -> Option<bool> {
    match resume.phase {
        QuotaResumePhase::Waiting | QuotaResumePhase::Held => Some(false),
        QuotaResumePhase::Offered | QuotaResumePhase::CalledOff | QuotaResumePhase::Stopped => {
            match resume.at {
                Some(_) => Some(true),
                None => None,
            }
        }
        QuotaResumePhase::Unknown => None,
    }
}

impl WorkbenchClientUi {
    /// The notice of the focused Panel's terminal, while this Client's Workbench binds its
    /// Presentation to the terminal the row was read for.
    fn focused_quota_resume(&self) -> Option<&Entry> {
        if self.retirement.is_some() {
            return None;
        }
        let (_, presentation) = shown(self.state.as_ref()?).find(|(focused, _)| *focused)?;
        let entry = self.quota_resumes.rows.get(presentation)?;
        let current = self.agent_index.binding(presentation).flatten()?;
        (current == &ClientTerminalBinding::from(&entry.seen.binding)
            && entry.resume.phase != QuotaResumePhase::Unknown)
            .then_some(entry)
    }

    /// What the person can ask for about the focused terminal's notice, whether or not its line
    /// is closed: none in a view that types into nothing.
    pub(super) fn quota_resume_choice(&self) -> Option<(&SeenQuotaNotice, bool)> {
        let entry = self.focused_quota_resume()?;
        let types = matches!(
            self.state.as_ref()?.controller_mode(),
            Some(ControllerMode::Controlling(_))
        );
        offered(&entry.resume)
            .filter(|_| types)
            .map(|ask| (&entry.seen, ask))
    }

    pub(super) fn quota_resume_line(&self) -> Option<ShownLine<'_>> {
        let entry = self.focused_quota_resume()?;
        if self.quota_resumes.closed.get(&entry.seen.presentation) == Some(&entry.seen) {
            return None;
        }
        let local = |at| (self.host.local_clock)(at);
        let line = QuotaResumeLine {
            resume: &entry.resume,
            time: entry.resume.at.and_then(local).map(|at| QuotaResumeTime {
                at,
                today: self.clock.unix_millis().and_then(local).is_some_and(|now| {
                    (now.year, now.month, now.day) == (at.year, at.month, at.day)
                }),
            }),
            choice: self.quota_resume_choice().map(|(_, ask)| ask),
        };
        Some((&entry.seen, line))
    }

    /// Closes the line about `seen` for as long as that notice stands. Whether the Agent goes on
    /// stays as it is.
    pub(super) fn close_quota_resume(&mut self, seen: &SeenQuotaNotice) {
        let resumes = &mut self.quota_resumes;
        if (resumes.rows.get(&seen.presentation)).is_some_and(|entry| entry.seen == *seen) {
            (resumes.closed).insert(seen.presentation.clone(), seen.clone());
        }
    }

    /// Stops following: another Session's rows, or a Server that no longer serves them.
    pub fn forget_quota_resumes(&mut self) {
        let resumes = &mut self.quota_resumes;
        resumes.changed |= !resumes.rows.is_empty();
        resumes.rows.clear();
        resumes.closed.clear();
        resumes.flight = None;
    }

    /// Rows of the Server's `quota-resumes` streams. Reports whether anything shown changed.
    pub fn receive_quota_resumes(&mut self, rows: Vec<PresentationQuotaResumeRow>) -> bool {
        if self.retirement.is_some() {
            return false;
        }
        let mut changed = false;
        let now = self.clock.now();
        let entries = &mut self.quota_resumes.rows;
        for row in rows {
            let (Some(binding), Some(resume)) = (row.binding, row.resume) else {
                changed |= entries.remove(&row.presentation_id).is_some();
                continue;
            };
            let seen = SeenQuotaNotice {
                presentation: row.presentation_id.clone(),
                binding,
                notice: resume.notice,
            };
            let prior = entries
                .get(&row.presentation_id)
                .filter(|entry| entry.seen == seen);
            if prior.is_some_and(|entry| entry.resume == resume) {
                continue;
            }
            let turns = prior
                .and_then(|entry| offered(&entry.resume))
                .zip(offered(&resume))
                .is_some_and(|(before, after)| before != after);
            let turned = if turns {
                Some(now)
            } else {
                prior.and_then(|entry| entry.turned)
            };
            let entry = Entry {
                seen,
                resume,
                turned,
            };
            entries.insert(row.presentation_id, entry);
            changed = true;
        }
        changed
    }

    /// Asks for the resume after `seen`, or calls it off. Its outcome arrives on a later turn.
    pub(super) fn choose_quota_resume(&mut self, seen: &SeenQuotaNotice, resume: bool) {
        if !self.repeats_quota_choice(seen) && !self.send_quota_resume(seen, resume) {
            self.note_quota_resume_not_changed();
        }
    }

    /// Whether a press about `seen` comes with the one before it, as the second click of a double
    /// click does: the action it meets may be the opposite of the one that click was made on.
    fn repeats_quota_choice(&self, seen: &SeenQuotaNotice) -> bool {
        let resumes = &self.quota_resumes;
        (resumes.flight.as_ref()).is_some_and(|flight| flight.seen == *seen)
            || (resumes.rows.get(&seen.presentation))
                .and_then(|entry| entry.turned)
                .is_some_and(|turned| {
                    let since = self.clock.now().saturating_duration_since(turned);
                    since <= DOUBLE_CLICK_INTERVAL
                })
    }

    fn send_quota_resume(&mut self, seen: &SeenQuotaNotice, resume: bool) -> bool {
        if self.quota_resumes.flight.is_some() || self.retirement.is_some() {
            return false;
        }
        let (Some(state), Some(origin)) = (self.state.as_ref(), self.quota_resumes.origin.as_ref())
        else {
            return false;
        };
        let Ok(request_id) = origin.request_id() else {
            return false;
        };
        let request = PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: state.cache().session_id().clone(),
            // The terminal and the notice the person saw; the Server refuses any other.
            action: PanelAgentAction::QuotaResumeChoose {
                presentation_id: seen.presentation.clone(),
                expected_binding: seen.binding.clone(),
                notice: seen.notice,
                resume,
            },
        };
        let deadline = self.clock.now() + REPLY;
        let Ok(request) = origin.request(&WorkbenchRequest::PanelAgent(request), deadline) else {
            return false;
        };
        self.quota_resumes.flight = Some(Flight {
            request_id,
            request,
            seen: seen.clone(),
            deadline,
        });
        true
    }

    /// Settles the flight's reply and reports whether anything shown changed.
    pub(super) fn drive_quota_resumes(&mut self) -> bool {
        let resumes = &mut self.quota_resumes;
        let mut changed = std::mem::take(&mut resumes.changed);
        // A Presentation that left the Workbench has no row to say so.
        let index = &self.agent_index;
        let stays = |presentation: &TerminalPresentationId| index.binding(presentation).is_some();
        let before = resumes.rows.len();
        resumes.rows.retain(|presentation, _| stays(presentation));
        resumes.closed.retain(|presentation, _| stays(presentation));
        changed |= resumes.rows.len() != before;
        let Some(reply) = (resumes.flight.as_ref()).and_then(|flight| flight.request.poll()) else {
            return changed;
        };
        let Some(flight) = resumes.flight.take() else {
            return changed;
        };
        match reply {
            Ok(WorkbenchResponse::PanelAgent(result)) if result.request_id == flight.request_id => {
                if let PanelAgentOutcome::QuotaResumeChosen { presentation } = result.outcome
                    && presentation.presentation_id == flight.seen.presentation
                {
                    // Asked for from the menu over a closed line, it is answered by the line.
                    (self.quota_resumes.closed).remove(&flight.seen.presentation);
                    self.receive_quota_resumes(vec![*presentation]);
                } else {
                    self.note_quota_resume_not_changed();
                }
            }
            Ok(_) | Err(_) => self.note_quota_resume_not_changed(),
        }
        true
    }

    fn note_quota_resume_not_changed(&mut self) {
        let until = self.clock.now() + NOTICE;
        self.command_notice
            .set(Some((WorkbenchClientNotice::ConfirmationNotChanged, until)));
    }
}

#[cfg(test)]
mod tests;
