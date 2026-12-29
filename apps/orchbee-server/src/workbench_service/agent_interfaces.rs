//! The Agent interfaces one Client connection reads. Each `interface` stream of the Panel Agent
//! protocol holds the terminal its Presentation shows while it stays open: located again at most
//! once a second while the stream is evaluated, and released when the stream closes or fails or
//! the connection ends. The Server reads a terminal's screen into a surface only while a stream
//! holds it.
//!
//! For a Client that may read the Agent's records, a stream that reads a side question beside the
//! prompt box also reads the record of it, which holds the question as the person wrote it and the
//! answer as Markdown: it looks for the Agent's run at most once a second while the record does not
//! hold the question the screen shows. While the Agent works in a conversation the connection shows
//! too, by a `conversation` stream, each evaluation also reads the answer the Agent writes there now
//! from its own files. Both are on the machine of the terminal: another one tells each change, and
//! no evaluation waits for it. What it read goes with the stream; nothing here keeps or logs it.

use crate::local_terminal_service::{InterfaceStream, LocalTerminalService, StreamReading};
use orchbee_agent_records::{RunProbe, WrittenAnswer};
use orchbee_workbench_protocol::{
    AgentConversationName, AgentInterface, AgentInterfaceReply, AgentInterfaceSideQuestion,
    AgentInterfaceSideState, AgentInterfaceSurface, AgentScreenRow, PanelAgentFailure, SessionId,
    TerminalPresentationId, WorkbenchPlacement, WorkbenchRequestId, agent_message_text,
    agent_written_answer,
};
use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// How long a located terminal stands before a stream's evaluation locates it again.
const RELOCATE_AFTER: Duration = Duration::from_secs(1);
/// An answer of more bytes than this, which goes to the Client whole each time it has grown, goes
/// there no sooner than this after the last time.
const LONG_ANSWER_BYTES: usize = 16 * 1024;
const LONG_ANSWER_PAUSE: Duration = Duration::from_millis(250);
/// The rows of a screen that does not read, which go to the Client whole each time one of them
/// changes, as where the Agent draws a spinner, likewise.
const SCREEN_PAUSE: Duration = Duration::from_millis(250);

/// The open interface streams of one Client connection, by request.
#[derive(Default)]
pub(crate) struct AgentInterfaces {
    streams: Mutex<HashMap<WorkbenchRequestId, Stream>>,
}

struct Stream {
    presentation: TerminalPresentationId,
    located: Instant,
    stream: InterfaceStream,
    read: StreamRead,
}

/// What a stream keeps of what it read last, as long as it stays open.
#[derive(Default)]
struct StreamRead {
    side: SideRecord,
    reply: Reply,
    /// The rows of a screen that does not read, as they went out last, and when.
    screen: Option<(Instant, Vec<AgentScreenRow>)>,
}

impl StreamRead {
    /// Takes `rows`, those of a screen that does not read, or gives those that went out last while
    /// that was a moment ago.
    fn screen(&mut self, rows: &mut Vec<AgentScreenRow>, now: Instant) {
        match &self.screen {
            Some((sent, last)) if now.saturating_duration_since(*sent) < SCREEN_PAUSE => {
                rows.clone_from(last);
            }
            Some((_, last)) if last == rows => {}
            _ => self.screen = Some((now, rows.clone())),
        }
    }
}

/// Where the record of a side question is read: when the Agent's run was last looked for, and the
/// one it was, if any, with its machine.
#[derive(Default)]
struct SideRecord {
    run: Option<(Instant, Option<(WorkbenchPlacement, RunProbe)>)>,
}

impl SideRecord {
    /// `asked` with what the Agent's record holds of it, once that is the question the screen of
    /// `presentation` shows: the question as written and, once the screen shows the answer, the
    /// answer.
    fn fill(
        &mut self,
        asked: &mut AgentInterfaceSideQuestion,
        now: Instant,
        terminals: &LocalTerminalService,
        presentation: &TerminalPresentationId,
    ) {
        let read = |record: &Self| {
            let run = record.run.as_ref()?.1.as_ref()?;
            terminals.agent_side_question(run, &asked.question)
        };
        let mut exchange = read(self);
        if exchange.is_none()
            && (self.run.as_ref())
                .is_none_or(|(at, _)| now.saturating_duration_since(*at) >= RELOCATE_AFTER)
        {
            self.run = Some((now, terminals.agent_run(presentation)));
            exchange = read(self);
        }
        let Some(exchange) = exchange else {
            return;
        };
        if agent_message_text(&exchange.question) {
            asked.question = exchange.question;
        }
        if asked.state == AgentInterfaceSideState::Answered {
            asked.answer = exchange
                .answer
                .filter(|answer| agent_written_answer(answer));
        }
    }
}

/// What a stream read last of a long answer its Agent writes.
#[derive(Default)]
struct Reply {
    long: Option<(Instant, Box<AgentInterfaceReply>)>,
}

impl Reply {
    /// The answer that is `written` now; none while the Agent writes none.
    fn read(
        &mut self,
        now: Instant,
        written: impl FnOnce() -> Option<WrittenAnswer>,
    ) -> Option<Box<AgentInterfaceReply>> {
        if let Some((read, reply)) = &self.long
            && now.saturating_duration_since(*read) < LONG_ANSWER_PAUSE
        {
            return Some(reply.clone());
        }
        let reply = written().map(|answer| {
            Box::new(AgentInterfaceReply {
                step: answer.step,
                text: answer.text,
            })
        });
        self.long = reply
            .clone()
            .filter(|reply| reply.text.len() > LONG_ANSWER_BYTES)
            .map(|reply| (now, reply));
        reply
    }
}

impl AgentInterfaces {
    fn streams(&self) -> MutexGuard<'_, HashMap<WorkbenchRequestId, Stream>> {
        self.streams.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// What the stream `request` of `presentation` in `session` reads now among `terminals`, from the
    /// terminal it held when that was located within the last second, else from the Presentation's
    /// terminal now. With `records`, a side question comes with what the Agent's record holds of it.
    /// A turn under way comes with the answer written in the conversation `shown` names. All of that
    /// is read without the lock.
    pub(crate) fn answer(
        &self,
        request: &WorkbenchRequestId,
        (session, presentation): (&SessionId, &TerminalPresentationId),
        records: bool,
        terminals: &LocalTerminalService,
        shown: impl FnOnce() -> Option<AgentConversationName>,
    ) -> Result<StreamReading, PanelAgentFailure> {
        let now = Instant::now();
        let held = self.streams().remove(request);
        let held = held.filter(|held| held.presentation == *presentation);
        let mut stream = match held {
            Some(held) if now.duration_since(held.located) < RELOCATE_AFTER => held,
            held => {
                let (held, read) = held.map(|held| (held.stream, held.read)).unzip();
                Stream {
                    presentation: presentation.clone(),
                    located: now,
                    stream: terminals.locate_agent_interface(session, presentation, held)?,
                    read: read.unwrap_or_default(),
                }
            }
        };
        let (binding, mut interface, size) = stream.stream.read();
        if records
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
                ..
            } = &mut interface
        {
            (stream.read.side).fill(asked, now, terminals, presentation);
        }
        if let AgentInterface::Read {
            surface:
                AgentInterfaceSurface::Main {
                    busy: true, reply, ..
                },
            ..
        } = &mut interface
        {
            *reply = shown().and_then(|shown| {
                let written = || terminals.agent_written_answer(&stream.stream, &shown);
                stream.read.reply.read(now, written)
            });
        }
        match &mut interface {
            AgentInterface::Unknown {
                screen: Some(rows), ..
            } => stream.read.screen(rows, now),
            _ => stream.read.screen = None,
        }
        self.streams().insert(request.clone(), stream);
        Ok((binding, interface, size))
    }

    /// Releases the terminal the stream `request` held, which closed.
    pub(crate) fn end(&self, request: &WorkbenchRequestId) {
        let ended = self.streams().remove(request);
        drop(ended);
    }
}
