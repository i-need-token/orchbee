//! The interface the Agent in a terminal shows, read for the conversation view's `interface`
//! streams. A terminal's screen is read into a surface only while a stream reads that terminal:
//! the sampler reads it every turn while it changes and less often once it stands still, and the
//! reading goes with the last stream, but for the mode and the model it told. A reading holds words
//! the Agent's screen shows, so nothing here is logged.
use std::collections::{BTreeMap, VecDeque};
use std::num::{NonZeroU16, NonZeroU32};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{HostTerminalIdentity, WorkerGeneration};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceAbsence, AgentInterfaceDraft, AgentInterfaceSize,
    AgentInterfaceSurface, MAXIMUM_AGENT_SCREEN_ROWS, PanelAgentFailure as Failure,
    PresentationBinding, SessionId, TerminalPresentationId, WorkbenchPlacement,
};

use super::super::{LocalTerminalService, agent_confirmation::terminal_key};
use crate::agent_interface::{
    Capture, Exit, Mode, Reading, Surface, ToldSettings, ended, interface, rows, screen_rows,
};
use crate::agent_screen::Version;
use crate::session_coordinator::{
    AntigravityCompaction, HostAgentRun, antigravity_run, antigravity_starting,
};
use crate::terminal_coordinator::BindingViewerTarget;

#[cfg(test)]
mod tests;

/// A physical terminal: the Worker generation that runs it and the Host's identity for it.
type Physical = (WorkerGeneration, HostTerminalIdentity);

/// How long a reading stands without the sampler reading the terminal again; the sampler reads a
/// watched terminal several times a second, so only one it can no longer read goes that long.
const STALE_AFTER: Duration = Duration::from_secs(3);

/// A key that went to a terminal so lately may still change what its screen tells.
const KEY_SHOWS_WITHIN: Duration = Duration::from_secs(2);
/// At most this many terminals no stream reads keep what they told, the latest ones.
const MAXIMUM_LEFT: usize = 64;

/// Where a stream found its terminal: the Session, the Presentation that shows it and its binding
/// there.
type Shown = (SessionId, TerminalPresentationId, PresentationBinding);

/// What a terminal's screens and the Server's own keys there told of the run they show.
#[derive(Default)]
struct Told {
    run: Option<HostAgentRun>,
    settings: ToldSettings,
    exit: Exit,
}

/// The terminals open streams read, by terminal, and what those told that no stream reads any more:
/// only keys change any of it, so it holds until one goes there.
#[derive(Default)]
pub(in crate::local_terminal_service) struct Surfaces {
    watched: Mutex<BTreeMap<[u8; 16], Watched>>,
    left: Mutex<VecDeque<([u8; 16], Told)>>,
}

#[derive(Default)]
struct Watched {
    /// How many open streams read the terminal.
    readers: usize,
    /// Where one of them found it last.
    shown: Option<Shown>,
    read: Option<Read>,
    /// Whether the terminal runs on this computer, where its Agent's own files are then.
    here: bool,
    /// The run whose files were read, and what they told.
    files: Option<(HostAgentRun, Option<RunFiles>)>,
    /// What the prompt box last held with no intent under way in the terminal.
    draft: Option<AgentInterfaceDraft>,
    /// Whether the prompt box edits like Vim, as far as the last intent there found.
    vim: bool,
    told: Told,
    /// When a key that may change either went to the terminal last.
    keyed: Option<Instant>,
    survey: Survey,
}

/// How the Server stands with the survey agy shows by itself, which it leaves once.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
enum Survey {
    /// None stands there.
    #[default]
    Gone,
    /// One stands there that it is to leave.
    Met,
    /// It has tried to leave the one there.
    Left,
}

/// What a run's own files told of it.
#[derive(Clone)]
struct RunFiles {
    release: Version,
    /// Read again as the run's log grows, for which no other terminal waits.
    compaction: Option<Arc<Mutex<AntigravityCompaction>>>,
}

impl RunFiles {
    /// The tokens past which the run compacts a conversation with `model`, as far as its log tells.
    fn compacts_at(&self, model: &str) -> Option<NonZeroU32> {
        let compaction = self.compaction.as_ref()?;
        let mut compaction = compaction.lock().unwrap_or_else(PoisonError::into_inner);
        compaction.at(model)
    }
}

impl Watched {
    /// Takes the next `reading` of `run`, none where its screen is not one of agy's, and tells the
    /// mode and the model there where the screen does not, and that the next Ctrl+C ends it.
    fn follow(&mut self, run: HostAgentRun, mut reading: Option<&mut Reading>, acting: bool) {
        if self.told.run != Some(run) {
            let opens = reading.is_none() && antigravity_starting(run);
            let (settings, exit) = if opens {
                (ToldSettings::opening(), Exit::Far)
            } else {
                Default::default()
            };
            self.told = Told {
                run: Some(run),
                settings,
                exit,
            };
        }
        if let Some(reading) = reading.as_deref_mut() {
            self.told.exit.tell(reading);
        }
        self.told.settings.follow(reading, acting);
    }

    /// Has the terminal's screen read again though nothing on it changes, and no key rest on the last
    /// one read any more.
    fn reads_anew(&mut self) {
        if let Some(read) = &mut self.read {
            read.frame = None;
            read.screen = None;
        }
    }

    /// Whether the next `reading` shows a survey that the Server is to leave now: one it has not
    /// tried to, with no intent and no turn under way, whose Esc would stop it. A screen that does
    /// not read tells nothing of the one there.
    fn meets_survey(&mut self, reading: Option<&Reading>, acting: bool) -> bool {
        self.survey = match reading.map(|reading| &reading.surface) {
            None => self.survey,
            Some(Surface::Survey(main)) => match self.survey {
                Survey::Gone if !acting && !main.busy() => Survey::Met,
                stands => stands,
            },
            Some(_) => Survey::Gone,
        };
        self.survey == Survey::Met && !acting
    }

    /// `interface` as the streams give it. What an intent types into the prompt box is not the
    /// person's draft, so while one is under way the box holds what it held before.
    fn given(&mut self, mut interface: AgentInterface, acting: bool) -> AgentInterface {
        if let AgentInterface::Read {
            surface: AgentInterfaceSurface::Main { draft, .. },
            ..
        } = &mut interface
        {
            if acting {
                draft.clone_from(&self.draft);
            } else {
                self.draft.clone_from(draft);
            }
        }
        interface
    }
}

/// The last reading of a terminal, the physical terminal and frame it was read from, and when
/// the sampler last found it so.
struct Read {
    physical: Physical,
    frame: Option<(u64, u64)>,
    interface: AgentInterface,
    /// The providers whose processes the reading's process sample named, read row by row; none
    /// when a row could hide one.
    named: Option<Vec<&'static str>>,
    observed: Instant,
    /// The size of the terminal as its screen was read; none where none was.
    size: Option<AgentInterfaceSize>,
    /// Whether an intent was under way in the terminal as it was read.
    acting: bool,
    /// The screen, while no key went there since, where agy's footer tells what a Ctrl+C does.
    screen: Option<Capture>,
}

/// What an `interface` stream reads: the binding its Presentation has, what the terminal's last
/// reading found, and the size of the terminal it was read in.
pub(crate) type StreamReading = (
    Option<PresentationBinding>,
    AgentInterface,
    Option<AgentInterfaceSize>,
);

impl Surfaces {
    fn watched(&self) -> MutexGuard<'_, BTreeMap<[u8; 16], Watched>> {
        self.watched.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Taken after [`Self::watched`] where both are.
    fn left(&self) -> MutexGuard<'_, VecDeque<([u8; 16], Told)>> {
        self.left.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Takes what `terminal` told before its last stream closed, if that still holds.
    fn take_left(&self, terminal: [u8; 16]) -> Told {
        let mut left = self.left();
        (left.iter().position(|(kept, _)| *kept == terminal))
            .and_then(|at| left.remove(at))
            .map(|(_, told)| told)
            .unwrap_or_default()
    }

    fn watch(self: &Arc<Self>, terminal: [u8; 16], physical: Physical, here: bool) -> Watch {
        let mut watched = self.watched();
        let entry = watched.entry(terminal).or_insert_with(|| Watched {
            told: self.take_left(terminal),
            ..Watched::default()
        });
        entry.readers += 1;
        entry.here = here;
        Watch {
            surfaces: Arc::clone(self),
            terminal,
            physical,
        }
    }

    /// Whether the prompt box of `terminal` edits like Vim, as far as the last intent found while a
    /// stream read the terminal.
    pub(super) fn edits_like_vim(&self, terminal: [u8; 16]) -> bool {
        self.watched().get(&terminal).is_some_and(|entry| entry.vim)
    }

    pub(super) fn note_editing(&self, terminal: [u8; 16], vim: bool) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.vim = vim;
        }
    }

    /// The mode agy works in in `terminal`, as far as its screen told while a stream read it.
    pub(super) fn mode(&self, terminal: [u8; 16]) -> Option<Mode> {
        self.watched().get(&terminal)?.told.settings.mode()
    }

    /// Notes the mode an intent has brought agy into in `terminal`, none where it left that open.
    pub(super) fn note_mode(&self, terminal: [u8; 16], mode: Option<Mode>) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.told.settings.reached(mode);
        }
    }

    /// Whether the next Ctrl+C ends the agy in `terminal`, as far as a stream that reads it knows.
    pub(super) fn exit(&self, terminal: [u8; 16]) -> Exit {
        (self.watched().get(&terminal)).map_or_else(Exit::default, |entry| entry.told.exit)
    }

    /// Notes that a key of the Server's own has left the agy in `terminal` at `exit`, for which its
    /// screen reads anew, as it may not show that.
    pub(super) fn note_exit(&self, terminal: [u8; 16], exit: Exit) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.told.exit = exit;
            entry.reads_anew();
            // The streams need not wait for the screen to hear that nothing stands any more.
            if exit == Exit::Far
                && let Some(read) = &mut entry.read
            {
                read.interface.disarm();
            }
        }
    }

    /// The screen of `run` that the last reading of `terminal` read, where a key may still rest on it:
    /// no other went there since, and agy's footer tells what a Ctrl+C does there.
    pub(super) fn take_screen(
        &self,
        terminal: [u8; 16],
        physical: Physical,
        run: HostAgentRun,
    ) -> Option<Capture> {
        let mut watched = self.watched();
        let entry = (watched.get_mut(&terminal)).filter(|entry| entry.told.run == Some(run))?;
        let read = (entry.read.as_mut())
            .filter(|read| read.physical == physical && read.observed.elapsed() < STALE_AFTER)?;
        read.screen.take()
    }

    /// The release of the Agent `run` in `terminal`, where its own files tell it.
    pub(super) fn release(&self, terminal: [u8; 16], run: HostAgentRun) -> Option<Version> {
        self.files(terminal, run).map(|files| files.release)
    }

    /// Where the terminals are whose survey the Server is to leave, of those that are `free`: each is
    /// named once.
    pub(super) fn surveys(&self, free: impl Fn([u8; 16]) -> bool) -> Vec<Shown> {
        let mut watched = self.watched();
        (watched.iter_mut())
            .filter(|(terminal, entry)| entry.survey == Survey::Met && free(**terminal))
            .filter_map(|(_, entry)| {
                entry.survey = Survey::Left;
                entry.shown.clone()
            })
            .collect()
    }

    /// Notes that keys of the person's go to `terminal`, whose screen reads anew then, also where
    /// nothing on it changes.
    pub(super) fn note_typing(&self, terminal: [u8; 16]) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.told.settings.typed();
            entry.told.exit = Exit::default();
            entry.reads_anew();
        }
        self.note_key(terminal);
    }

    /// Notes that a key which may change the mode or the model went to `terminal`: what is kept of
    /// it holds only once a later screen tells the same.
    pub(super) fn note_key(&self, terminal: [u8; 16]) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.keyed = Some(Instant::now());
        }
        drop(self.take_left(terminal));
    }

    /// What the own files of `run` in `terminal` told, looked for once; none where they do not name
    /// it, and for a terminal on another computer.
    fn files(&self, terminal: [u8; 16], run: HostAgentRun) -> Option<RunFiles> {
        {
            let watched = self.watched();
            let entry = watched.get(&terminal).filter(|entry| entry.here)?;
            if let Some((known, files)) = &entry.files
                && *known == run
            {
                return files.clone();
            }
        }
        let starting = antigravity_starting(run);
        let files = antigravity_run(run, !starting).map(|run| RunFiles {
            release: run.version,
            compaction: run.compaction.map(Mutex::new).map(Arc::new),
        });
        // The next frame looks again while the run may still write what names it.
        if (files.is_some() || !starting)
            && let Some(entry) = self.watched().get_mut(&terminal)
        {
            entry.files = Some((run, files.clone()));
        }
        files
    }
}

/// One stream's share in reading a terminal, until it drops.
struct Watch {
    surfaces: Arc<Surfaces>,
    terminal: [u8; 16],
    physical: Physical,
}

impl Drop for Watch {
    fn drop(&mut self) {
        let mut watched = self.surfaces.watched();
        let Some(entry) = watched.get_mut(&self.terminal) else {
            return;
        };
        entry.readers = entry.readers.saturating_sub(1);
        if entry.readers > 0 {
            return;
        }
        let kept = watched.remove(&self.terminal).filter(|entry| {
            entry.told.run.is_some()
                && (entry.keyed).is_none_or(|at| at.elapsed() >= KEY_SHOWS_WITHIN)
        });
        if let Some(Watched { mut told, .. }) = kept {
            // The next screen may be far from the last one read.
            told.settings.follow(None, false);
            let mut left = self.surfaces.left();
            if left.len() == MAXIMUM_LEFT {
                left.pop_front();
            }
            left.push_back((self.terminal, told));
        }
    }
}

/// Where one `interface` stream reads: the binding its Presentation has, and the terminal it
/// shows, which the sampler reads while this is held.
pub(crate) struct InterfaceStream {
    binding: Option<PresentationBinding>,
    terminal: Option<Watch>,
}

impl InterfaceStream {
    pub(crate) fn read(&self) -> StreamReading {
        let (interface, size) = match &self.terminal {
            None => (
                AgentInterface::Absent {
                    reason: AgentInterfaceAbsence::NoAgent,
                },
                None,
            ),
            Some(watch) => watch
                .current(|read| (read.interface.clone(), read.size))
                .unwrap_or((AgentInterface::Pending {}, None)),
        };
        (self.binding.clone(), interface, size)
    }

    /// Whether the terminal's last reading found a process of `provider` running, read row by
    /// row, which an Agent identification cannot always name; none while that is not known.
    pub(crate) fn runs(&self, provider: &str) -> Option<bool> {
        self.terminal
            .as_ref()?
            .current(|read| read.named.as_ref().map(|named| named.contains(&provider)))
            .flatten()
    }
}

impl Watch {
    /// `of` the terminal's last reading, while it is of this physical terminal and fresh.
    fn current<T>(&self, of: impl FnOnce(&Read) -> T) -> Option<T> {
        self.surfaces
            .watched()
            .get(&self.terminal)
            .and_then(|entry| entry.read.as_ref())
            .filter(|read| read.physical == self.physical && read.observed.elapsed() < STALE_AFTER)
            .map(of)
    }
}

impl LocalTerminalService {
    /// Whether an open `interface` stream reads `target`'s screen.
    pub(in crate::local_terminal_service) fn reads_agent_interface(
        &self,
        target: BindingViewerTarget,
    ) -> bool {
        self.agent_interfaces
            .surfaces
            .watched()
            .contains_key(&target.terminal_id.as_bytes())
    }

    /// Whether something waits for the next reading of `target`: an `interface` stream that has none
    /// yet, or an intent under way there.
    pub(in crate::local_terminal_service) fn awaits_agent_interface(
        &self,
        target: BindingViewerTarget,
    ) -> bool {
        let key = target.terminal_id.as_bytes();
        let unread = {
            let watched = self.agent_interfaces.surfaces.watched();
            watched.get(&key).is_some_and(|entry| entry.read.is_none())
        };
        unread || self.agent_interfaces.acts(key)
    }

    /// One sampler turn's reading of `target` for its `interface` streams: `selected` is the run
    /// the first process sample names, and `screen` the frame read between two process samples that
    /// name the run it comes with.
    pub(in crate::local_terminal_service) fn observe_agent_interface(
        &self,
        target: BindingViewerTarget,
        selected: Option<HostAgentRun>,
        named: Option<Vec<&'static str>>,
        screen: Option<(HostAgentRun, &TerminalTextFrame)>,
    ) {
        let surfaces = &self.agent_interfaces.surfaces;
        let key = target.terminal_id.as_bytes();
        let physical = (target.worker.generation, target.identity);
        let observed = Instant::now();
        let acting = self.agent_interfaces.acts(key);
        let mut kept = None;
        let (frame, size, interface) = match (selected, screen) {
            (None, _) => (
                None,
                None,
                AgentInterface::Absent {
                    reason: AgentInterfaceAbsence::NoAgent,
                },
            ),
            (Some(run), _) if run.provider != AgentReportProvider::Antigravity => (
                None,
                None,
                AgentInterface::Absent {
                    reason: AgentInterfaceAbsence::UnsupportedAgent,
                },
            ),
            (Some(run), Some((agent, frame))) if agent == run => {
                let read = (frame.route.generation.get(), frame.route.revision);
                // A frame already read reads the same again, unless an intent under way then has ended.
                if let Some(last) = surfaces
                    .watched()
                    .get_mut(&key)
                    .and_then(|entry| entry.read.as_mut())
                    .filter(|last| last.physical == physical && last.frame == Some(read))
                    .filter(|last| acting || !last.acting)
                {
                    last.observed = observed;
                    last.named = named;
                    return;
                }
                let Some((recognizers, rows)) =
                    self.agent_interfaces.recognizers().zip(rows(frame))
                else {
                    return;
                };
                let files = surfaces.files(key, run);
                let screen = Capture::new(frame, rows);
                let rows = &screen.rows;
                let drawn = (rows.iter()).rposition(|row| !row.trim().is_empty());
                let drawn = drawn.map_or(0, |last| last + 1);
                let blank = drawn == 0 || ended(rows);
                let cells = |count| NonZeroU16::new(count);
                let release = files.as_ref().map(|files| &files.release);
                let mut reading = (!blank)
                    .then(|| recognizers.read(&screen.screen(), release))
                    .flatten();
                let survey = surfaces.watched().get_mut(&key).is_some_and(|entry| {
                    entry.follow(run, reading.as_mut(), acting);
                    entry.meets_survey(reading.as_ref(), acting)
                });
                if survey {
                    self.call_agent_start_delivery();
                }
                if blank {
                    // An Agent that has drawn nothing yet, as one that starts, shows nothing to read,
                    // and one that has ended shows nothing more.
                    (Some(read), None, AgentInterface::Pending {})
                } else {
                    let mut interface = interface(reading.as_ref(), rows);
                    let tells = reading.as_ref().is_some_and(Reading::foot_tells);
                    match &mut interface {
                        AgentInterface::Read {
                            surface,
                            status_line,
                            ..
                        } => {
                            if let AgentInterfaceSurface::Main {
                                model: Some(model),
                                compacts_at,
                                ..
                            } = surface
                            {
                                *compacts_at = files.and_then(|files| files.compacts_at(model));
                            }
                            *status_line = reading
                                .map(|reading| reading.status_line)
                                .filter(|line| !line.rows.is_empty())
                                .map(|line| screen_rows(&frame.rows, line.rows, line.left));
                        }
                        AgentInterface::Unknown {
                            screen, version, ..
                        } => {
                            let first = drawn.saturating_sub(MAXIMUM_AGENT_SCREEN_ROWS);
                            *screen = Some(screen_rows(&frame.rows, first..drawn, 0));
                            *version = files.map(|files| files.release.release());
                        }
                        AgentInterface::Pending {} | AgentInterface::Absent { .. } => {}
                    }
                    kept = tells.then_some(screen);
                    (
                        Some(read),
                        cells(frame.geometry.columns)
                            .zip(cells(frame.geometry.rows))
                            .map(|(columns, rows)| AgentInterfaceSize { columns, rows }),
                        interface,
                    )
                }
            }
            // The process changed while the screen was read, or the read failed: the next turn
            // reads it again.
            (Some(_), _) => return,
        };
        if let Some(entry) = surfaces.watched().get_mut(&key) {
            let interface = entry.given(interface, acting);
            entry.read = Some(Read {
                physical,
                frame,
                interface,
                named,
                observed,
                size,
                acting,
                screen: kept,
            });
        }
    }

    /// Where an `interface` stream of `presentation` reads now: the terminal the Presentation
    /// shows, kept from `held` while it is the same one.
    pub(crate) fn locate_agent_interface(
        &self,
        session: &SessionId,
        presentation: &TerminalPresentationId,
        held: Option<InterfaceStream>,
    ) -> Result<InterfaceStream, Failure> {
        let (shown, here) = {
            let coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
            let shown = coordinator
                .presentation_title_targets(session, std::slice::from_ref(presentation))?
                .pop()
                .ok_or(Failure::Unavailable)?;
            (
                shown,
                coordinator.presentation_machine(presentation.as_str())
                    == Some(WorkbenchPlacement::Local),
            )
        };
        let held = held.and_then(|held| held.terminal);
        let terminal = shown
            .binding
            .as_ref()
            .and_then(terminal_key)
            .zip(shown.physical)
            .map(|(terminal, physical)| match held {
                Some(watch) if watch.terminal == terminal && watch.physical == physical => watch,
                _ => self
                    .agent_interfaces
                    .surfaces
                    .watch(terminal, physical, here),
            });
        if let Some(watch) = &terminal
            && let Some(binding) = &shown.binding
            && let Some(entry) = watch.surfaces.watched().get_mut(&watch.terminal)
        {
            entry.shown = Some((session.clone(), presentation.clone(), binding.clone()));
        }
        Ok(InterfaceStream {
            binding: shown.binding,
            terminal,
        })
    }
}
