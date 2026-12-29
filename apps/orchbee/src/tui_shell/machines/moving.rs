//! Change machine, the machine manager's side: hands the action menu the facts its list shows,
//! asks the question the Client hands over before it restarts a terminal on another machine or
//! moves a Workspace with what is open in it, shows the notice of a task the Client hands over as
//! refused for a disconnected machine, and shows the list of the terminals the Session's moves left
//! on older Hosts while the Client has it open, handing back what the person chose there. The Client
//! changes a level's machine and restarts a left terminal itself.
//! `apps/orchbee/docs/machines.md#change-machine` owns the rules.

use super::{Manager, SurfaceSlot};
use crate::{
    client_view::ClientView,
    machine_change::{Answer, Facts},
};
use std::time::{Duration, Instant};

/// How often the list's facts refresh while no menu offers Change machine.
const FACTS: Duration = Duration::from_secs(1);

#[derive(Default)]
pub(super) struct Mover {
    /// The token of the question the picker asks for the Client's change.
    asked: Option<u64>,
    /// When the list's facts next refresh while no menu wants them.
    due: Option<Instant>,
}

impl Manager {
    /// One tick of Change machine: the facts an open list shows, and the question the Client asks
    /// before a change.
    pub(super) fn exchange_moves(
        &mut self,
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        now: Instant,
    ) -> bool {
        let mut redraw = false;
        let wanted = surface.active().machine_change_wanted();
        // Only the open list shows free capacity; sampling it starts the hub.
        if surface.active().machine_list_open() {
            self.discovery.sample_capacity(now);
        }
        if wanted || self.moves.due.is_none_or(|due| now >= due) {
            self.moves.due = Some(now + FACTS);
            let facts = Facts {
                local: self.discovery.capacity(None),
                machines: self
                    .settings
                    .machines(&mut self.discovery, &self.profiles, now),
            };
            redraw |= surface.active().observe_machine_change(facts);
        }
        redraw |= self.exchange_question(surface, view);
        view.machines.tick_move(now);
        // A task refused for a disconnected machine says so in the picker's notice.
        if let Some(refusal) = surface.active().take_machine_refusal() {
            view.machines.show_refusal(refusal);
            redraw = true;
        }
        redraw |= Self::exchange_left_terminals(surface, view);
        redraw
    }

    /// Hands the Client what the person chose in the list of the terminals left on older Hosts,
    /// then shows the rows the Client has for it now, or closes it once the Client has none.
    fn exchange_left_terminals(surface: &mut SurfaceSlot<'_>, view: &mut ClientView) -> bool {
        let mut redraw = false;
        while let Some(intent) = view.machines.take_left_intent() {
            surface.active().answer_left_terminals(intent);
            redraw = true;
        }
        let shown = view.machines.left_terminals_shown();
        match surface.active().left_terminals_list() {
            Some(list) => redraw |= view.machines.show_left_terminals(list),
            None if shown => {
                view.machines.close_left_terminals();
                redraw = true;
            }
            None => {}
        }
        redraw
    }

    /// Hands the person's answer back to the Client, then asks the question it hands over, or says
    /// in the one that shows what the Client learned since. The answer goes first: the Client then
    /// has nothing more to say about its question.
    fn exchange_question(&mut self, surface: &mut SurfaceSlot<'_>, view: &mut ClientView) -> bool {
        let mut redraw = false;
        if let Some(token) = self.moves.asked {
            let answer = match view.machines.take_move_answer() {
                Some((answered, answer)) if answered == token => Some(answer),
                // The question went without an answer, as when its view was let go.
                _ if !view.machines.move_shown() => Some(Answer::Cancel),
                _ => None,
            };
            if let Some(answer) = answer {
                self.moves.asked = None;
                surface.active().answer_machine_question(answer);
                redraw = true;
            }
        }
        if let Some(question) = surface.active().take_machine_question() {
            redraw = true;
            self.moves.asked = view.machines.ask_move(question);
            if self.moves.asked.is_none() {
                surface.active().answer_machine_question(Answer::Cancel);
            }
        }
        redraw
    }
}
