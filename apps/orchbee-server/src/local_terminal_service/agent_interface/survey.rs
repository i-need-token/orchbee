//! The survey agy shows by itself in its prompt box's place after some turns. By the owner's rule of
//! not rating by default, the Server leaves it unanswered, without a person's intent: once for each
//! survey, while a conversation view shows the terminal, which shows nothing of the survey, and with
//! no intent and no turn under way there. One that still stands then is left to the next message.
use std::time::Instant;

use super::super::LocalTerminalService;
use crate::agent_interface::{Intent, Room};

impl LocalTerminalService {
    /// Leaves each survey the open `interface` streams have met, on the start delivery's thread.
    pub(in crate::local_terminal_service) fn leave_surveys(&self) {
        let interfaces = &self.agent_interfaces;
        // A waiting first message has a stream of its own, and leaves a survey on its way.
        let free =
            |terminal| !interfaces.acts(terminal) && !interfaces.first_messages.waits(terminal);
        for (session, presentation, binding) in interfaces.surfaces.surveys(free) {
            let skip = (Intent::SkipSurvey, Room::Keep);
            let _tried = self.carry_out(
                &session,
                &presentation,
                &binding,
                skip,
                Instant::now(),
                None,
            );
        }
    }
}
