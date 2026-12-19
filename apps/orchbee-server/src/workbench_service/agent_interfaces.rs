//! The Agent interfaces one Client connection reads. Each `interface` stream of the Panel Agent
//! protocol holds the terminal its Presentation shows while it stays open: located again at most
//! once a second while the stream is evaluated, and released when the stream closes or fails or
//! the connection ends. The Server reads a terminal's screen into a surface only while a stream
//! holds it.
//!
//! For a Client that lists `agent-side-question`, a stream that reads a side question beside the
//! prompt box also reads the Agent's own record of it, which holds the question as the person wrote
//! it and the answer as Markdown: it locates the conversation the Agent has open at most once a
//! second while the record does not hold the question the screen shows, and reads the record only
//! as its files change. What it read goes with the stream; nothing here keeps or logs it.

use crate::local_terminal_service::InterfaceStream;
use crate::session_coordinator::SideReader;
use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceSideQuestion, AgentInterfaceSideState, AgentInterfaceSurface,
    PanelAgentFailure, PresentationBinding, TerminalPresentationId, WorkbenchRequestId,
    agent_message_text, agent_side_answer,
};
use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// How long a located terminal stands before a stream's evaluation locates it again.
const RELOCATE_AFTER: Duration = Duration::from_secs(1);

/// The open interface streams of one Client connection, by request.
#[derive(Default)]
pub(crate) struct AgentInterfaces {
    streams: Mutex<HashMap<WorkbenchRequestId, Stream>>,
}

struct Stream {
    presentation: TerminalPresentationId,
    located: Instant,
    stream: InterfaceStream,
    side: SideRecord,
}

/// What a stream read of the record of the side question its terminal shows.
#[derive(Default)]
struct SideRecord {
    /// When the conversation the Agent has open was last located, and the one it was, if any.
    /// A side question asked before the first message opens one that has no record of its own.
    located: Option<(Instant, Option<String>)>,
    reader: SideReader,
}

impl SideRecord {
    /// `asked` with what the Agent's record holds of it, once that is the question the screen
    /// shows: the question as written and, once the screen shows the answer, the answer.
    /// `open` names the conversation the Agent has open.
    fn fill(
        &mut self,
        asked: &mut AgentInterfaceSideQuestion,
        now: Instant,
        open: impl FnOnce() -> Option<String>,
    ) {
        let Some(home) = std::env::home_dir() else {
            return;
        };
        let read = |reader: &mut SideReader, located: &Option<(Instant, Option<String>)>| {
            let id = located.as_ref()?.1.as_deref()?;
            reader
                .read(&home, id)
                .filter(|exchange| compact(&exchange.question) == compact(&asked.question))
        };
        let mut exchange = read(&mut self.reader, &self.located);
        if exchange.is_none()
            && self
                .located
                .as_ref()
                .is_none_or(|(at, _)| now.saturating_duration_since(*at) >= RELOCATE_AFTER)
        {
            self.located = Some((now, open()));
            exchange = read(&mut self.reader, &self.located);
        }
        let Some(exchange) = exchange else {
            return;
        };
        if agent_message_text(&exchange.question) {
            asked.question = exchange.question;
        }
        if asked.state == AgentInterfaceSideState::Answered {
            asked.answer = exchange.answer.filter(|answer| agent_side_answer(answer));
        }
    }
}

/// Text without its spacing: the screen wraps and indents what the record holds.
fn compact(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

impl AgentInterfaces {
    fn streams(&self) -> MutexGuard<'_, HashMap<WorkbenchRequestId, Stream>> {
        self.streams.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the stream `request` of `presentation` reads now, from the terminal it held when that
    /// was located within the last second, else from where `locate`, which runs without the lock,
    /// finds the Presentation's terminal now. With `side`, a side question comes with what the
    /// Agent's record holds of it, beside the conversation `open` names, which runs without the
    /// lock too.
    pub(crate) fn answer(
        &self,
        request: &WorkbenchRequestId,
        presentation: &TerminalPresentationId,
        side: bool,
        locate: impl FnOnce(Option<InterfaceStream>) -> Result<InterfaceStream, PanelAgentFailure>,
        open: impl FnOnce() -> Option<String>,
    ) -> Result<(Option<PresentationBinding>, AgentInterface), PanelAgentFailure> {
        let now = Instant::now();
        let held = self.streams().remove(request);
        let held = held.filter(|held| held.presentation == *presentation);
        let mut stream = match held {
            Some(held) if now.duration_since(held.located) < RELOCATE_AFTER => held,
            held => {
                let (held, side) = held.map(|held| (held.stream, held.side)).unzip();
                Stream {
                    presentation: presentation.clone(),
                    located: now,
                    stream: locate(held)?,
                    side: side.unwrap_or_default(),
                }
            }
        };
        let (binding, mut interface) = stream.stream.read();
        if side
            && let AgentInterface::Read {
                surface:
                    AgentInterfaceSurface::Main {
                        side_question: Some(asked),
                        ..
                    }
                    | AgentInterfaceSurface::Question {
                        side_question: Some(asked),
                        ..
                    },
            } = &mut interface
        {
            stream.side.fill(asked, now, open);
        }
        self.streams().insert(request.clone(), stream);
        Ok((binding, interface))
    }

    /// Releases the terminal the stream `request` held, which closed.
    pub(crate) fn end(&self, request: &WorkbenchRequestId) {
        let ended = self.streams().remove(request);
        drop(ended);
    }
}
