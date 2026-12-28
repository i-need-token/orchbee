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
    PresentationBinding, SessionId, TerminalPresentationId,
};

use super::super::{LocalTerminalService, agent_confirmation::terminal_key};
use crate::agent_interface::{
    Mode, Reading, Screen, Surface, ToldSettings, interface, looks, screen_rows,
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

/// How long a watched terminal stands still before the sampler reads it only every [`RESTING`]: a
/// person reads what the Agent wrote far longer than it took to write.
const STILL_AFTER: Duration = Duration::from_secs(2);
const RESTING: Duration = Duration::from_millis(250);

/// A key that went to a terminal so lately may still change what its screen tells.
const KEY_SHOWS_WITHIN: Duration = Duration::from_secs(2);
/// At most this many terminals no stream reads keep what they told, the latest ones.
const MAXIMUM_LEFT: usize = 64;

/// Where a stream found its terminal: the Session, the Presentation that shows it and its binding
/// there.
type Shown = (SessionId, TerminalPresentationId, PresentationBinding);

/// What a terminal's screens told of the mode and the model there, and the run they told it of.
type Told = (Option<HostAgentRun>, ToldSettings);

/// The terminals open streams read, by terminal, and what those told that no stream reads any more:
/// only keys change a mode or a model, so it holds until one goes there.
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
    /// The run whose screens told its mode and its model, and what they told.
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
    /// mode and the model there where the screen does not.
    fn follow(&mut self, run: HostAgentRun, reading: Option<&mut Reading>, acting: bool) {
        if self.told.0 != Some(run) {
            let opens = reading.is_none() && antigravity_starting(run);
            let told = if opens {
                ToldSettings::opening()
            } else {
                ToldSettings::default()
            };
            self.told = (Some(run), told);
        }
        self.told.1.follow(reading, acting);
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
    /// When the sampler first found it so, or a person typed there since.
    changed: Instant,
    /// The size of the terminal as its screen was read; none where none was.
    size: Option<AgentInterfaceSize>,
    /// Whether an intent was under way in the terminal as it was read.
    acting: bool,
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
        self.watched().get(&terminal)?.told.1.mode()
    }

    /// Notes the mode an intent has brought agy into in `terminal`, none where it left that open.
    pub(super) fn note_mode(&self, terminal: [u8; 16], mode: Option<Mode>) {
        if let Some(entry) = self.watched().get_mut(&terminal) {
            entry.told.1.reached(mode);
        }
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
            entry.told.1.typed();
            if let Some(read) = &mut entry.read {
                read.frame = None;
                read.changed = Instant::now();
            }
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
            entry.told.0.is_some()
                && (entry.keyed).is_none_or(|at| at.elapsed() >= KEY_SHOWS_WITHIN)
        });
        if let Some(Watched { mut told, .. }) = kept {
            // The next screen may be far from the last one read.
            told.1.follow(None, false);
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

    /// The least time between two samples of `target` for the `interface` streams that read it at
    /// `now`: zero while its screen changes or an intent is under way there, and [`RESTING`] once
    /// it has stood still for [`STILL_AFTER`]. None where no stream reads it.
    pub(in crate::local_terminal_service) fn agent_interface_pace(
        &self,
        target: BindingViewerTarget,
        now: Instant,
    ) -> Option<Duration> {
        let key = target.terminal_id.as_bytes();
        let still = {
            let watched = self.agent_interfaces.surfaces.watched();
            let read = watched.get(&key)?.read.as_ref();
            read.is_some_and(|read| now.saturating_duration_since(read.changed) >= STILL_AFTER)
        };
        Some(if still && !self.agent_interfaces.acts(key) {
            RESTING
        } else {
            Duration::ZERO
        })
    }

    /// One sampler turn's reading of `target` for its `interface` streams: `selected` is the run
    /// the first process sample names, and `screen` the visible rows, joined by line breaks,
    /// captured between two process samples that name the run it holds, with their frame.
    pub(in crate::local_terminal_service) fn observe_agent_interface(
        &self,
        target: BindingViewerTarget,
        selected: Option<HostAgentRun>,
        named: Option<Vec<&'static str>>,
        screen: Option<(HostAgentRun, &str, &TerminalTextFrame)>,
    ) {
        let surfaces = &self.agent_interfaces.surfaces;
        let key = target.terminal_id.as_bytes();
        let physical = (target.worker.generation, target.identity);
        let observed = Instant::now();
        let acting = self.agent_interfaces.acts(key);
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
            (Some(run), Some((agent, text, frame))) if agent == run => {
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
                let Some(recognizers) = self.agent_interfaces.recognizers() else {
                    return;
                };
                let files = surfaces.files(key, run);
                let rows: Vec<String> = text.split('\n').map(str::to_owned).collect();
                let blank = rows.iter().all(|row| row.trim().is_empty());
                let cursor = frame.cursor;
                let screen = Screen {
                    rows: &rows,
                    looks: &looks(frame),
                    columns: frame.geometry.columns,
                    cursor: cursor.visible.then_some((cursor.column, cursor.row)),
                };
                let cells = |count| NonZeroU16::new(count);
                let mut reading = (!blank)
                    .then(|| recognizers.read(&screen, files.as_ref().map(|files| &files.release)))
                    .flatten();
                let survey = surfaces.watched().get_mut(&key).is_some_and(|entry| {
                    entry.follow(run, reading.as_mut(), acting);
                    entry.meets_survey(reading.as_ref(), acting)
                });
                if survey {
                    self.call_agent_start_delivery();
                }
                if blank {
                    // An Agent that has drawn nothing yet, as one that starts, shows nothing to read.
                    (Some(read), None, AgentInterface::Pending {})
                } else {
                    let mut interface = interface(reading.as_ref(), &rows);
                    match &mut interface {
                        AgentInterface::Read {
                            surface,
                            status_line,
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
                            let first = rows.len().saturating_sub(MAXIMUM_AGENT_SCREEN_ROWS);
                            *screen = Some(screen_rows(&frame.rows, first..rows.len(), 0));
                            *version = files.map(|files| files.release.release());
                        }
                        AgentInterface::Pending {} | AgentInterface::Absent { .. } => {}
                    }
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
            let changed = entry
                .read
                .as_ref()
                .filter(|last| last.physical == physical && last.frame == frame)
                .filter(|last| last.interface == interface)
                .map_or(observed, |last| last.changed);
            entry.read = Some(Read {
                physical,
                frame,
                interface,
                named,
                observed,
                changed,
                size,
                acting,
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
                coordinator.presentation_elsewhere(presentation.as_str()) == Some(false),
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
