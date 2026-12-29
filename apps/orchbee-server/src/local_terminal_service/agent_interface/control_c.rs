//! The person's Ctrl+C in a conversation view on its way into the Agent's terminal. It goes in as a
//! key of the Server's own, through the region gate: past it the Host takes the person to type there,
//! and holds back for a while whatever they do next in the conversation. So it goes past the gate
//! only where that cannot let it in, or holds it up.
//! `../../../docs/agent-interface.md#the-persons-ctrlc` owns the rules.
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_agent_records::{Agent, Version};
use orchbee_capability_node_protocol::{SendPrecondition, SendRegionKey};
use orchbee_terminal_protocol::SCREEN_GATE_QUIET_MILLISECONDS;
use orchbee_workbench_protocol::{
    AgentInterfaceResult, PanelAgentFailure as Failure, PresentationBinding, SessionId,
    TerminalPresentationId,
};

use super::super::LocalTerminalService;
use super::{AgentScreen, PERSON_PAUSE, records, result};
use crate::agent_interface::{ControlC, Outcome, Pressed, Step, StepKey, Stop, Typed, ended};

/// How long another intent, or the gate, may hold up the person's Ctrl+C, which has to break what is
/// stuck.
const HELD_UP: Duration = Duration::from_millis(500);
/// How long the key that takes back may take: the gate lets none in for a while after a person typed
/// in the terminal, and then the Agent has yet to draw what the key did.
const WAY_BACK: Duration = Duration::from_millis(SCREEN_GATE_QUIET_MILLISECONDS + 500);
/// The wait before the next look.
const PAUSE: Duration = Duration::from_millis(25);

fn refused(reason: Stop) -> AgentInterfaceResult {
    result(Outcome::Refused { typed: 0, reason })
}

/// What came of the person's key, which went in `surely`, or may have.
fn went(surely: bool) -> AgentInterfaceResult {
    result(if surely {
        Outcome::Confirmed
    } else {
        Outcome::Unknown {
            reason: Stop::NotDelivered,
        }
    })
}

/// Whether the key went in, `surely` or not; none where it did not.
const fn surely(typed: Typed) -> Option<bool> {
    match typed {
        Typed::Written => Some(true),
        Typed::Uncertain => Some(false),
        _ => None,
    }
}

impl AgentScreen<'_> {
    /// Types `key` past the gate, as the person would in the terminal.
    fn press_plain(&self, key: SendRegionKey) -> Typed {
        let Some(records) = records(&StepKey::Key(key)) else {
            return Typed::NotSent;
        };
        let target = self.target.target;
        self.send(SendPrecondition::None, records, || {
            self.service.note_client_input(target);
            self.service.note_agent_start_input(target);
            let terminal = target.terminal_id.as_bytes();
            self.service.note_input_beside(terminal);
            true
        })
    }
}

impl LocalTerminalService {
    /// Has the person's Ctrl+C go into the Presentation's terminal while it shows `expected`, or takes
    /// back what their last one did there, by what they `pressed`.
    pub(super) fn press_control_c(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        pressed: Pressed,
    ) -> Result<AgentInterfaceResult, Failure> {
        self.require_session(session)?;
        let place = self.interface_place(session, presentation_id, expected)?;
        let machine = place.machine;
        let physical = (place.physical.worker_generation, place.physical.identity);
        let mut screen = AgentScreen {
            service: self,
            target: place.target,
            handle: place.handle,
            agent: place.run,
        };
        match place.run {
            // Nothing is known of what the next one does at another Agent.
            Some(run) if run.provider != AgentReportProvider::Antigravity => {
                return Ok(match pressed {
                    Pressed::First | Pressed::Again => {
                        surely(screen.press_plain(SendRegionKey::ControlC))
                            .map_or(refused(Stop::NotDelivered), went)
                    }
                    Pressed::Other => refused(Stop::Unsupported),
                });
            }
            None if self.agent_exited(presentation_id) => return Ok(refused(Stop::AgentGone)),
            _ => {}
        }
        let interfaces = &self.agent_interfaces;
        let surfaces = &interfaces.surfaces;
        let recognizers = interfaces.recognizers().ok_or(Failure::Unavailable)?;
        let terminal = screen.target.target.terminal_id.as_bytes();
        let mut since = Instant::now();
        let claim = interfaces.claim(terminal, HELD_UP);
        let mut flow = ControlC::new(pressed, surfaces.exit(terminal));
        let mut release: Option<Version> = None;
        // The person waits for this key, so the first try rests on the screen the stream read last.
        let mut last = (claim.as_ref().and(place.run))
            .and_then(|run| surfaces.take_screen(terminal, physical, run));
        loop {
            let fresh = last.is_none();
            let capture = match last.take() {
                Some(capture) => Some(capture),
                None => match screen.read() {
                    Ok(capture) => capture,
                    Err(reason) => return Ok(refused(reason)),
                },
            };
            let mut typed = None;
            if let Some(capture) = &capture {
                if ended(&capture.rows) {
                    return Ok(refused(Stop::AgentGone));
                }
                if release.is_none()
                    && let Some(run) = screen.agent
                {
                    let known = (self.agent_files).run(&machine, Agent::Antigravity, run.anchor());
                    release = known.files.map(|files| files.release);
                }
                let reading = recognizers.read(&capture.screen(), release.as_ref());
                match flow.next(reading.as_ref(), &capture.rows) {
                    Step::Done => return Ok(result(Outcome::Confirmed)),
                    Step::Press(key, rows) if claim.is_some() => {
                        let key = StepKey::Key(key);
                        typed = Some(screen.press(&key, capture, rows, Duration::ZERO));
                    }
                    Step::Press(..) | Step::Wait => {}
                }
            }
            let late = claim.is_none() || since.elapsed() >= HELD_UP;
            if fresh
                && typed.and_then(surely).is_none()
                && let Some(key) = flow.plain(typed, late)
            {
                let plain = screen.press_plain(key);
                if surely(plain).is_none() {
                    return Ok(refused(Stop::NotDelivered));
                }
                typed = Some(plain);
            }
            if let Some(surely) = typed.and_then(surely) {
                let own = flow.typed(surely);
                screen.note_exit(flow.exit());
                self.note_typed(terminal);
                if own {
                    return Ok(went(surely));
                }
                since = Instant::now();
                continue;
            }
            if !fresh {
                continue;
            }
            let reason = match typed {
                _ if claim.is_none() => return Ok(refused(Stop::Busy)),
                Some(Typed::TooOld) => return Ok(refused(Stop::TerminalTooOld)),
                Some(Typed::Person) => Stop::PersonTyped,
                Some(_) => Stop::StateChanged,
                None if capture.is_some() => Stop::NoEffect,
                None => Stop::UnknownScreen,
            };
            if since.elapsed() >= WAY_BACK {
                return Ok(refused(reason));
            }
            std::thread::sleep(if typed == Some(Typed::Person) {
                PERSON_PAUSE
            } else {
                PAUSE
            });
        }
    }
}
