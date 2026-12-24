//! The first message of each Agent start that carried one. The Server holds its text in memory
//! only, from the creation that carried it until the Agent takes a message, then types it with
//! every check of the `interface-act` intent `send`. What a person types into the terminal before
//! the Agent shows its prompt box answers what the start's command or the Agent asks there, and the
//! message waits on past it; from then on, and once the Agent is gone again, it is their own work
//! there, and no key goes in after it. On its way the message goes on by itself from the page of
//! agy's first run that asks only for the colors agy draws its own screen in. How it stands goes to
//! the terminal's `interface` streams, with what the terminal shows while the start's command runs
//! there without the Agent, once that stands still or the command outlasted its watch; the text
//! goes as soon as the message was typed or failed, and with the Server. A draft's start that a
//! person stops, or whose Agent does not start or exits, before its sent message went in goes back
//! to its draft: its terminal ends, and the Presentation's streams then read how the start ended,
//! with the last screen of one that failed. Those rows are held in memory only, as is what the
//! Agent printed for a first message that was one of its commands. Nothing here logs any of them.
//! `../../../docs/agent-interface.md#agent-starts` owns the rules.
use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use orchbee_terminal_protocol::{
    SCREEN_GATE_QUIET_MILLISECONDS, TerminalTextFrame, TerminalTextRow,
};
use orchbee_workbench_protocol::{
    AgentDraft, AgentInterface, AgentInterfaceAbsence, AgentInterfaceRowKind as RowKind,
    AgentInterfaceStart, AgentInterfaceSurface, AgentMessage, AgentMessageKind,
    AgentStartState as State, AgentStartStop as Reason, MAXIMUM_AGENT_START_ROW_BYTES,
    MAXIMUM_AGENT_START_ROWS, PanelAgentFailure as Failure, PresentationBinding, SessionId,
    TerminalPresentationId, agent_command_name,
};

use super::super::{LocalTerminalService, agent_confirmation::terminal_key, serving_placement};
use super::InterfaceStream;
use crate::agent_interface::{Intent, Outcome, Room, Stop, past_colors};
use crate::session_coordinator::{AgentStartLaunch, ResumeTarget};

/// How often a waiting message reads its terminal again.
const PAUSE: Duration = Duration::from_millis(250);
/// How long agy's main screen must stand idle with an empty prompt box before the message goes in,
/// and a page the message passes before the key that goes on from it.
const SETTLE: Duration = Duration::from_millis(500);
/// How long after a person's input the Host takes no gated key.
const QUIET: Duration = Duration::from_millis(SCREEN_GATE_QUIET_MILLISECONDS);
/// How long a screen that gives a person nothing to do must stand before the message waits on it:
/// one the Server does not read, or a page that only tells what the Agent does.
const IDLE: Duration = Duration::from_secs(2);
/// How long a terminal that ran the Agent must run no process of it before the Agent counts as
/// exited, so a release that starts itself again in its place is not taken for an exit. A reading
/// that names no Agent is no proof alone: identification names none while the Agent runs beside
/// a helper of its own that outlived its parent and reads as another Agent.
const GONE: Duration = Duration::from_millis(1500);
/// How long what the terminal shows must stand still, while the start's command runs there without
/// the Agent within its watch, before it is told: a command that asks something stands still, and
/// one that goes on by itself is soon done.
const STILL: Duration = Duration::from_secs(3);
/// How many times a message the Agent does not take yet goes in again.
const ATTEMPTS: u8 = 8;
/// How many times a message tries to pass the page that asks for agy's colors, which then waits for
/// a person.
const PASSES: u8 = 2;
/// The most ended messages kept for the streams of their terminals.
const ENDED: usize = 64;

/// Each terminal's first message, by terminal.
#[derive(Default)]
pub(in crate::local_terminal_service) struct FirstMessages(Mutex<BTreeMap<[u8; 16], Held>>);

struct Held {
    session: SessionId,
    presentation: TerminalPresentationId,
    binding: PresentationBinding,
    /// The started Agent's provider, whose processes a terminal must run none of before it exited.
    provider: &'static str,
    kind: AgentMessageKind,
    /// The text, until the message was typed or failed; out while its keys go in.
    text: Option<String>,
    state: State,
    reason: Option<Reason>,
    /// Since when a person's input keeps the message's keys back; none goes in before. When the
    /// start was accepted, or later as [`Held::input_passed`] tells.
    began: Instant,
    /// When the message ended.
    ended: Option<Instant>,
    /// The Agent showed itself, so a terminal without it afterwards means it exited.
    seen: bool,
    /// The Agent showed its prompt box, so what a person types from then on is their own message.
    prompted: bool,
    /// The start's command still runs with no process of the Agent, as the start delivery last read
    /// it, so the Agent has yet to come, if not for the first time.
    preparing: bool,
    /// Since when agy's main screen or a page the message passes stands ready, since when a screen
    /// with nothing to do for a person stands, and since when the terminal runs no Agent after it
    /// ran one.
    ready: Option<Instant>,
    idle: Option<Instant>,
    gone: Option<Instant>,
    attempts: u8,
    passes: u8,
    due: Instant,
    /// Where the terminal's readings are; while it is held, the sampler reads the screen.
    stream: Option<InterfaceStream>,
    /// The draft a draft's start whose message is sent goes back to, until it went back.
    draft: Option<Box<AgentDraft>>,
    /// The start goes back to its draft now.
    returning: bool,
    /// The start went back to its draft.
    returned: bool,
    /// What the terminal showed at the start delivery's last read while the start's command ran
    /// there without the Agent, and since when it stood so.
    screen: Option<(Vec<String>, Instant)>,
    /// The part of that to tell; then, for a start that went back because its Agent never ran or
    /// exited, what the terminal showed last.
    rows: Option<Vec<String>>,
    /// What the Agent printed for a delivered command that opened nothing.
    answer: Option<String>,
}

impl Held {
    /// Input reached the terminal by `now` that the message goes in after: the line that starts the
    /// Agent, which the Host counts as a person's, or a person's answer to what the start asks. The
    /// Host would keep every key back that counts from before it.
    fn input_passed(&mut self, now: Instant) {
        self.began = now + QUIET;
    }

    /// Whether a screen that takes the next key has stood long enough for it.
    fn stands(&mut self, now: Instant) -> bool {
        let since = *self.ready.get_or_insert(now);
        now >= self.began.max(since + SETTLE)
    }

    /// The start delivery read the start's command `now`: whether it still runs with no process of
    /// the Agent, and what the terminal shows meanwhile, to tell once the command is `overdue`, and
    /// before only while it stands still.
    fn note_command(
        &mut self,
        preparing: bool,
        screen: Option<Vec<String>>,
        overdue: bool,
        now: Instant,
    ) {
        let since = match &self.screen {
            Some((rows, since)) if Some(rows) == screen.as_ref() => *since,
            _ => now,
        };
        self.preparing = preparing;
        self.rows = screen
            .clone()
            .filter(|_| overdue || now.duration_since(since) >= STILL);
        self.screen = screen.map(|rows| (rows, since));
    }

    fn end(&mut self, state: State, reason: Option<Reason>) {
        self.state = state;
        self.reason = reason;
        self.text = None;
        self.stream = None;
        self.ended = Some(Instant::now());
        // What the terminal shows stays in sight until its start went back.
        if !self.goes_back() {
            self.rows = None;
        }
    }

    /// Whether its start is yet to go back to its draft: only after a sent message failed before it
    /// went in because its Agent did not start or exited, or a person stopped the start.
    fn goes_back(&self) -> bool {
        self.draft.is_some()
            && self.ended.is_some()
            && self.kind == AgentMessageKind::Send
            && self.state == State::Failed
            && matches!(
                self.reason,
                Some(
                    Reason::NotFound
                        | Reason::UnsupportedShell
                        | Reason::PromptUnconfirmed
                        | Reason::TerminalTooOld
                        | Reason::Exited
                        | Reason::Stopped
                )
            )
    }

    /// The draft its start goes back to from now on, given up once. Until then it keeps the draft,
    /// however often it is asked.
    fn returning_draft(&mut self) -> Option<Box<AgentDraft>> {
        if !self.goes_back() {
            return None;
        }
        self.returning = true;
        self.draft.take()
    }

    /// Where the message stands for the streams of its terminal, and why. A start that goes back to
    /// its draft tells how it ended only there, with what its Agent showed last.
    fn told(&self) -> (State, Option<Reason>) {
        if self.returning || self.goes_back() {
            (State::Starting, None)
        } else {
            (self.state, self.reason)
        }
    }
}

/// What a reading of the terminal asks of a waiting message.
enum Next {
    Wait(State),
    /// Goes on from a page that asks a person nothing.
    Pass(Intent),
    Type,
    End(Reason),
}

impl FirstMessages {
    fn held(&self) -> MutexGuard<'_, BTreeMap<[u8; 16], Held>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Whether a message waits in `terminal`: until it went in, only an answer to what the Agent
    /// asks goes in before it.
    pub(super) fn waits(&self, terminal: [u8; 16]) -> bool {
        self.held()
            .get(&terminal)
            .is_some_and(|held| held.ended.is_none())
    }

    /// A Client's input reached `terminal`. A message waiting there goes in after it while it can
    /// only answer what the start's command or the Agent asks first, and is never sent once the
    /// Agent showed its prompt box or was gone again. One whose keys go in learns it from its own
    /// claim.
    pub(super) fn note_input(&self, terminal: [u8; 16]) {
        if let Some(held) = self.held().get_mut(&terminal)
            && held.ended.is_none()
            && held.state != State::Typing
        {
            if held.prompted || held.gone.is_some() {
                held.end(State::Failed, Some(Reason::PersonTyped));
            } else {
                held.input_passed(Instant::now());
            }
        }
    }
}

impl LocalTerminalService {
    /// Holds `message` for the Agent `launch` started in `session`, failed at once when the
    /// terminal no longer runs as the creation started it.
    pub(in crate::local_terminal_service) fn hold_first_message(
        &self,
        session: SessionId,
        launch: &AgentStartLaunch,
        message: AgentMessage,
        started: bool,
    ) {
        let Some(terminal) = terminal_key(&launch.binding) else {
            return;
        };
        let now = Instant::now();
        let mut held = Held {
            session,
            presentation: launch.presentation.clone(),
            binding: launch.binding.clone(),
            provider: launch.provider.agent().id(),
            kind: message.kind,
            text: Some(message.text),
            state: State::Starting,
            reason: None,
            began: now,
            ended: None,
            seen: false,
            prompted: false,
            preparing: false,
            ready: None,
            idle: None,
            gone: None,
            attempts: 0,
            passes: 0,
            due: now,
            stream: None,
            draft: launch
                .draft
                .clone()
                .filter(|_| message.kind == AgentMessageKind::Send),
            returning: false,
            returned: false,
            screen: None,
            rows: None,
            answer: None,
        };
        if !started {
            held.end(State::Failed, Some(Reason::Exited));
        }
        let mut messages = self.agent_interfaces.first_messages.held();
        // A draft's next start drops how its last one went back to it.
        messages
            .retain(|_, earlier| !(earlier.returned && earlier.presentation == held.presentation));
        messages.insert(terminal, held);
        // Ended messages only answer the streams of their terminals; the oldest go first.
        let mut ended: Vec<([u8; 16], Instant)> = messages
            .iter()
            .filter_map(|(terminal, held)| Some((*terminal, held.ended?)))
            .collect();
        if ended.len() > ENDED {
            ended.sort_by_key(|(_, at)| *at);
            for (terminal, _) in &ended[..ended.len() - ENDED] {
                messages.remove(terminal);
            }
        }
    }

    /// The start in `binding`'s terminal ended for `reason` before the Agent ran.
    pub(in crate::local_terminal_service) fn fail_first_message(
        &self,
        binding: &PresentationBinding,
        reason: Reason,
    ) {
        let Some(terminal) = terminal_key(binding) else {
            return;
        };
        if let Some(held) = self
            .agent_interfaces
            .first_messages
            .held()
            .get_mut(&terminal)
            && held.binding == *binding
            && held.ended.is_none()
            && held.state != State::Typing
        {
            held.end(State::Failed, Some(reason));
        }
    }

    /// The Host just typed the line that starts the Agent in `binding`'s terminal.
    pub(in crate::local_terminal_service) fn note_start_line(&self, binding: &PresentationBinding) {
        let Some(terminal) = terminal_key(binding) else {
            return;
        };
        if let Some(held) = self
            .agent_interfaces
            .first_messages
            .held()
            .get_mut(&terminal)
            && held.binding == *binding
        {
            held.input_passed(Instant::now());
        }
    }

    /// Whether a first message waits in `binding`'s terminal.
    pub(in crate::local_terminal_service) fn first_message_waits(
        &self,
        binding: &PresentationBinding,
    ) -> bool {
        terminal_key(binding)
            .is_some_and(|terminal| self.agent_interfaces.first_messages.waits(terminal))
    }

    /// What the start delivery read of the start's command in `binding`'s terminal, as
    /// [`Held::note_command`] takes it.
    pub(in crate::local_terminal_service) fn note_start_command(
        &self,
        binding: &PresentationBinding,
        preparing: bool,
        screen: Option<Vec<String>>,
        overdue: bool,
    ) {
        let Some(terminal) = terminal_key(binding) else {
            return;
        };
        if let Some(held) = self
            .agent_interfaces
            .first_messages
            .held()
            .get_mut(&terminal)
            && held.binding == *binding
            && held.ended.is_none()
        {
            held.note_command(preparing, screen, overdue, Instant::now());
        }
    }

    /// Stops the start in `binding`'s terminal for a person before its first message went in, which
    /// is then never sent; a draft's start goes back to its draft, and any other leaves its
    /// terminal as it is. False where no message waits there, or its keys go in. The caller holds
    /// no lock.
    pub(super) fn stop_first_message(
        &self,
        presentation: &TerminalPresentationId,
        binding: &PresentationBinding,
    ) -> bool {
        let Some(terminal) = terminal_key(binding) else {
            return false;
        };
        {
            let mut messages = self.agent_interfaces.first_messages.held();
            let Some(held) = messages.get_mut(&terminal).filter(|held| {
                held.ended.is_none()
                    && held.state != State::Typing
                    && held.presentation == *presentation
                    && held.binding == *binding
            }) else {
                return false;
            };
            held.end(State::Failed, Some(Reason::Stopped));
        }
        self.return_to_draft(terminal);
        true
    }

    /// How the first message in `binding`'s terminal stands; none when it holds none. With `rows`,
    /// what the terminal shows in place of an Agent that has yet to come comes with it.
    pub(crate) fn first_message(
        &self,
        binding: &PresentationBinding,
        rows: bool,
    ) -> Option<AgentInterfaceStart> {
        let terminal = terminal_key(binding)?;
        let messages = self.agent_interfaces.first_messages.held();
        let held = messages
            .get(&terminal)
            .filter(|held| held.binding == *binding && !held.returned)?;
        let (state, reason) = held.told();
        Some(AgentInterfaceStart {
            kind: held.kind,
            state,
            reason,
            rows: (held.rows.clone()).filter(|_| rows && state == State::Starting),
            answer: held.answer.clone(),
        })
    }

    /// How the last start of the draft `presentation` holds again ended, which went back to it,
    /// with the terminal's last screen when `rows` and the Agent never ran or exited; none when it
    /// holds none. The caller has seen the Presentation unbound: only a start's return unbinds one,
    /// and any later binding ends the draft it returned to.
    pub(crate) fn returned_start(
        &self,
        presentation: &TerminalPresentationId,
        rows: bool,
    ) -> Option<AgentInterfaceStart> {
        let messages = self.agent_interfaces.first_messages.held();
        let held = messages
            .values()
            .filter(|held| held.returned && held.presentation == *presentation)
            .max_by_key(|held| held.ended)?;
        Some(AgentInterfaceStart {
            kind: held.kind,
            state: held.state,
            reason: held.reason,
            rows: held.rows.clone().filter(|_| rows),
            answer: None,
        })
    }

    /// Returns the start in `terminal` to its draft when its message failed before it went in
    /// because its Agent did not start or exited, or a person stopped the start: the terminal's
    /// last screen is read where its shell stands idle then, the Presentation holds the draft again
    /// and the terminal ends. Answers whether it went back; the caller holds no lock.
    pub(in crate::local_terminal_service) fn return_to_draft(&self, terminal: [u8; 16]) -> bool {
        let (presentation, binding, draft, idle) = {
            let mut messages = self.agent_interfaces.first_messages.held();
            let Some(held) = messages.get_mut(&terminal) else {
                return false;
            };
            let Some(draft) = held.returning_draft() else {
                return false;
            };
            (
                held.presentation.clone(),
                held.binding.clone(),
                draft,
                matches!(held.reason, Some(Reason::NotFound | Reason::Exited)),
            )
        };
        let rows = idle
            .then(|| self.last_rows(&presentation, &binding))
            .flatten();
        let returned = self.coordinator.lock().ok().and_then(|mut coordinator| {
            coordinator.return_to_agent_draft(&presentation, &binding, *draft)
        });
        if let Some(held) = self
            .agent_interfaces
            .first_messages
            .held()
            .get_mut(&terminal)
        {
            held.returning = false;
            held.returned = returned.is_some();
            held.rows = rows;
        }
        // The ended terminal's recorded stop is carried out on its Worker.
        if returned == Some(true) {
            self.close_maintenance.notify();
        }
        returned.is_some()
    }

    /// The screen `binding`'s terminal shows now, as an exited Agent left it, or a shell that ran
    /// none.
    fn last_rows(
        &self,
        presentation: &TerminalPresentationId,
        binding: &PresentationBinding,
    ) -> Option<Vec<String>> {
        let target = {
            let workers = self.workers.lock().ok()?;
            let coordinator = self.coordinator.lock().ok()?;
            match coordinator
                .agent_resume_target(presentation, |worker| serving_placement(&workers, worker))
            {
                ResumeTarget::Started(target) if target.binding == *binding => target,
                ResumeTarget::Started(_) | ResumeTarget::Unavailable(_) | ResumeTarget::Gone => {
                    return None;
                }
            }
        };
        self.request_resume_facts(target)?.rows
    }

    /// Steps each waiting message that is due, on the start delivery's thread; when one is next
    /// due.
    pub(in crate::local_terminal_service) fn advance_first_messages(&self) -> Option<Instant> {
        let now = Instant::now();
        let due: Vec<[u8; 16]> = self
            .agent_interfaces
            .first_messages
            .held()
            .iter()
            .filter(|(_, held)| held.ended.is_none() && held.due <= now)
            .map(|(terminal, _)| *terminal)
            .collect();
        for terminal in due {
            self.step_first_message(terminal);
            // A draft's start whose message just failed so goes back to its draft.
            self.return_to_draft(terminal);
        }
        self.agent_interfaces
            .first_messages
            .held()
            .values()
            .filter(|held| held.ended.is_none())
            .map(|held| held.due)
            .min()
    }

    /// One read of a waiting message's terminal, and its keys once the Agent takes it.
    fn step_first_message(&self, terminal: [u8; 16]) {
        let messages = &self.agent_interfaces.first_messages;
        let (session, presentation, held_stream) = {
            let mut held = messages.held();
            let Some(held) = held.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
                return;
            };
            (
                held.session.clone(),
                held.presentation.clone(),
                held.stream.take(),
            )
        };
        let located = self.locate_agent_interface(&session, &presentation, held_stream);
        let now = Instant::now();
        let (step, began, binding) = {
            let mut guard = messages.held();
            let Some(held) = guard.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
                return;
            };
            let stream = match located {
                Ok(stream) => stream,
                // The Presentation closed or the Session changed: the terminal is gone.
                Err(_) => {
                    held.end(State::Failed, Some(Reason::Exited));
                    return;
                }
            };
            let (binding, interface, _) = stream.read();
            let runs = stream.runs(held.provider);
            held.stream = Some(stream);
            held.due = now + PAUSE;
            if binding.as_ref() != Some(&held.binding) {
                held.end(State::Failed, Some(Reason::Exited));
                return;
            }
            let step = match next(held, &interface, runs, now) {
                Next::Wait(state) => {
                    held.state = state;
                    return;
                }
                Next::End(reason) => {
                    held.end(State::Failed, Some(reason));
                    return;
                }
                Next::Pass(intent) => {
                    held.passes += 1;
                    held.ready = None;
                    held.state = State::Starting;
                    (intent, None)
                }
                Next::Type => {
                    let Some(text) = held.text.take() else {
                        return;
                    };
                    let Some(intent) = intent(held.kind, &text) else {
                        held.end(State::Failed, Some(Reason::Unsupported));
                        return;
                    };
                    held.state = State::Typing;
                    (intent, Some(text))
                }
            };
            (step, held.began, held.binding.clone())
        };
        let (intent, text) = step;
        // A text already in the prompt box stays there, and a person's typing ends the message.
        let acted = self.carry_out(
            &session,
            &presentation,
            &binding,
            (intent, Room::Keep),
            began,
            None,
        );
        let Some(text) = text else {
            let went_in = acted
                .is_ok_and(|acted| !matches!(acted.outcome, Outcome::Refused { typed: 0, .. }));
            if let Some(held) = messages.held().get_mut(&terminal) {
                // Someone who comes back to the page later stays on it.
                if went_in {
                    held.passes = PASSES;
                }
                held.due = Instant::now() + PAUSE;
            }
            return;
        };
        let (acted, answer) = match acted {
            Ok(acted) => (Ok(acted.outcome), acted.answer),
            Err(failure) => (Err(failure), None),
        };
        let mut guard = messages.held();
        let Some(held) = guard.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
            return;
        };
        match settled(acted) {
            Some((state, reason)) => {
                held.end(state, reason);
                held.answer = answer.filter(|_| state == State::Delivered);
            }
            None if held.attempts + 1 < ATTEMPTS => {
                held.attempts += 1;
                held.text = Some(text);
                held.state = State::Starting;
                held.ready = None;
                held.due = Instant::now() + PAUSE;
            }
            None => held.end(State::Failed, Some(Reason::StateChanged)),
        }
    }
}

/// The frame row flag of a row continuing the wrapped row above it.
const ROW_WRAP_CONTINUATION: u8 = 2;
/// The `TerminalTextRow::prompt_class` of a row holding a marked prompt.
const ROW_PROMPT: u8 = 1;

/// What a complete main-screen `frame` shows as an exited Agent left it, or a shell that ran none:
/// where the shell marks its prompts, the rows between the line that was to run the Agent and the
/// prompt the cursor stands at, otherwise every row; without blank rows at either end, the last
/// 100, each cut to 1,024 bytes and without control characters. None when nothing is left, and for
/// a delta frame or one of the alternate screen.
pub(in crate::local_terminal_service) fn exit_rows(
    frame: &TerminalTextFrame,
) -> Option<Vec<String>> {
    if frame.alternate_screen || frame.route.base_revision.is_some() || frame.rows.is_empty() {
        return None;
    }
    let rows = &frame.rows;
    let marked = |index: usize| {
        rows.get(index)
            .is_some_and(|row| row.prompt_class == ROW_PROMPT)
    };
    let continues = |index: usize| {
        rows.get(index)
            .is_some_and(|row| row.flags & ROW_WRAP_CONTINUATION != 0)
    };
    // Input longer than the row wraps onto rows of the same logical line.
    let mut cursor = usize::from(frame.cursor.row).min(rows.len() - 1);
    while cursor > 0 && !marked(cursor) && continues(cursor) {
        cursor -= 1;
    }
    let end = if marked(cursor) { cursor } else { rows.len() };
    let start = (0..end)
        .rev()
        .find(|index| marked(*index))
        .map_or(0, |line| {
            let mut next = line + 1;
            while next < end && !marked(next) && continues(next) {
                next += 1;
            }
            next
        });
    written(&rows[start..end])
}

/// What a complete `frame` shows in place of an Agent that has yet to come: what [`exit_rows`]
/// gives, or the whole of an alternate screen, where a program that the start's command runs draws.
pub(in crate::local_terminal_service) fn screen_rows(
    frame: &TerminalTextFrame,
) -> Option<Vec<String>> {
    if frame.alternate_screen && frame.route.base_revision.is_none() {
        written(&frame.rows)
    } else {
        exit_rows(frame)
    }
}

/// The text of the last 100 of `rows`, without blank ones at either end; none when nothing is left.
fn written(rows: &[TerminalTextRow]) -> Option<Vec<String>> {
    let mut text: Vec<String> = rows.iter().map(row_text).collect();
    while text.last().is_some_and(String::is_empty) {
        text.pop();
    }
    let first = text.iter().position(|row| !row.is_empty())?;
    Some(text.split_off(first.max(text.len().saturating_sub(MAXIMUM_AGENT_START_ROWS))))
}

/// One row's text without trailing blanks or control characters, cut to 1,024 bytes; the tail of
/// a wide character adds nothing.
fn row_text(row: &TerminalTextRow) -> String {
    let mut text = String::new();
    for cell in row.cells.iter().filter(|cell| cell.width != 2) {
        if cell.text.is_empty() {
            text.push(' ');
        } else {
            text.extend(cell.text.chars().filter(|c| !c.is_control()));
        }
    }
    let mut cut = text.trim_end().len().min(MAXIMUM_AGENT_START_ROW_BYTES);
    while !text.is_char_boundary(cut) {
        cut -= 1;
    }
    text.truncate(cut);
    text.truncate(text.trim_end().len());
    text
}

/// What a reading asks of the waiting message `held`; `runs` is whether the reading's process
/// sample named a process of the started Agent, when that is known.
fn next(held: &mut Held, interface: &AgentInterface, runs: Option<bool>, now: Instant) -> Next {
    let shown = match interface {
        AgentInterface::Pending {} => {
            // Its process runs before it draws anything.
            if runs == Some(true) {
                held.seen = true;
                held.gone = None;
                held.ready = None;
                held.idle = None;
                held.rows = None;
            }
            return Next::Wait(held.state);
        }
        AgentInterface::Absent {
            reason: AgentInterfaceAbsence::NoAgent,
        } => {
            held.ready = None;
            if !held.seen || held.preparing {
                held.gone = None;
                return Next::Wait(State::Starting);
            }
            // The Agent's own process still runs though no run is named: not gone.
            if runs == Some(true) {
                held.gone = None;
                return Next::Wait(held.state);
            }
            let since = *held.gone.get_or_insert(now);
            return if runs == Some(false) && now.duration_since(since) >= GONE {
                Next::End(Reason::Exited)
            } else {
                Next::Wait(held.state)
            };
        }
        AgentInterface::Absent {
            reason: AgentInterfaceAbsence::UnsupportedAgent,
        } => return Next::End(Reason::Unsupported),
        AgentInterface::Unknown { .. } => None,
        AgentInterface::Read { surface } => Some(surface).filter(|surface| !only_tells(surface)),
    };
    held.seen = true;
    held.gone = None;
    held.rows = None;
    held.prompted |= matches!(shown, Some(AgentInterfaceSurface::Main { .. }));
    let Some(surface) = shown else {
        held.ready = None;
        let since = *held.idle.get_or_insert(now);
        return Next::Wait(if now.duration_since(since) >= IDLE {
            State::Waiting
        } else {
            held.state
        });
    };
    held.idle = None;
    match surface {
        // A draft already in the prompt box is the intent's to refuse.
        AgentInterfaceSurface::Main {
            busy: false,
            subagent: None,
            ..
        } => {
            if held.stands(now) {
                Next::Type
            } else {
                Next::Wait(State::Starting)
            }
        }
        AgentInterfaceSurface::Main { .. } => {
            held.ready = None;
            Next::Wait(State::Starting)
        }
        // A page the person opened takes every key.
        AgentInterfaceSurface::Page { page } => {
            let Some(intent) = past_colors(page).filter(|_| held.passes < PASSES) else {
                held.ready = None;
                return Next::Wait(State::Waiting);
            };
            if held.stands(now) {
                Next::Pass(intent)
            } else {
                Next::Wait(State::Starting)
            }
        }
        AgentInterfaceSurface::Trust { .. }
        | AgentInterfaceSurface::Dialog { .. }
        | AgentInterfaceSurface::Question { .. }
        | AgentInterfaceSurface::Subagent { .. } => {
            held.ready = None;
            Next::Wait(State::Waiting)
        }
    }
}

/// Whether `surface` is a page without anything to do on it, such as the one agy shows for a moment
/// at a start while it signs in by itself.
fn only_tells(surface: &AgentInterfaceSurface) -> bool {
    let AgentInterfaceSurface::Page { page } = surface else {
        return false;
    };
    !page.closable
        && page.ask.is_none()
        && page.field.is_none()
        && page.form.is_empty()
        && page.tabs.is_empty()
        && page.actions.is_empty()
        && !(page.rows.iter()).any(|row| matches!(row.kind, RowKind::Choice | RowKind::Button))
}

/// The intent that types `text` as a message of `kind`, if there is one: a message starting with
/// `/` runs the Agent's command it names.
fn intent(kind: AgentMessageKind, text: &str) -> Option<Intent> {
    let line = match (kind, text.trim().strip_prefix('/')) {
        (AgentMessageKind::Draft, _) => {
            return Some(Intent::Draft {
                text: text.to_owned(),
            });
        }
        (AgentMessageKind::Send, None) => {
            return Some(Intent::Send {
                text: text.to_owned(),
            });
        }
        (AgentMessageKind::Send, Some(line)) => line,
    };
    let name = line.split_whitespace().next().unwrap_or_default();
    agent_command_name(name).then(|| Intent::Command {
        line: text.trim().to_owned(),
    })
}

/// The state an attempt leaves the message in, or none where it left nothing behind and the Agent
/// may take the next one.
fn settled(acted: Result<Outcome, Failure>) -> Option<(State, Option<Reason>)> {
    let outcome = match acted {
        Ok(outcome) => outcome,
        Err(Failure::Unbound | Failure::BindingChanged | Failure::NotFound) => {
            return Some((State::Failed, Some(Reason::Exited)));
        }
        Err(_) => return None,
    };
    let (typed, reason) = match outcome {
        Outcome::Confirmed => return Some((State::Delivered, None)),
        Outcome::Unknown { .. } => return Some((State::Unsure, None)),
        Outcome::Refused { typed, reason } => (typed, reason),
    };
    let reason = match reason {
        Stop::PersonTyped => Reason::PersonTyped,
        Stop::DraftPresent => Reason::DraftPresent,
        // The Agent runs, so it is no start that an older Orchbee could not carry out.
        Stop::Unsupported | Stop::UnknownCommand | Stop::TerminalTooOld => Reason::Unsupported,
        Stop::AgentGone => Reason::Exited,
        Stop::NotDelivered => Reason::NotDelivered,
        // Nothing went in yet: the screen moved on before the first key, which the next read
        // shows. Or the Agent does something first, and what went in was taken out again.
        _ if typed == 0 || reason == Stop::TurnRunning => return None,
        _ => Reason::StateChanged,
    };
    Some((State::Failed, Some(reason)))
}

#[cfg(test)]
mod tests;
