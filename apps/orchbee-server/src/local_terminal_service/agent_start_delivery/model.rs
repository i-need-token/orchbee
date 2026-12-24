//! The decision of one Agent start delivery: from the terminal's launch kind, each read of it, and
//! the answers to the one line it may type, what to do next and which failure fact, if any, ends
//! it. A creation's start goes into the terminal it made; a typed start goes into a terminal that
//! already ran, whose shell takes the line only at an idle prompt. Time is given by the caller;
//! nothing here reads a clock, takes a lock or types.
use orchbee_terminal_protocol::TerminalLaunchKind;
use orchbee_workbench_protocol::AgentStartFailureReason;
use std::time::{Duration, Instant};

/// How long a managed shell's first command, in PowerShell, zsh, bash or fish, is watched from the
/// launch's acceptance. It also covers the shell's own startup, while the root shell has no child
/// and looks idle.
pub(super) const FIRST_COMMAND_WATCH: Duration = Duration::from_secs(10);
/// How long a typed line is watched from its accepted send.
pub(super) const TYPED_WATCH: Duration = Duration::from_secs(3);
/// How long, from the launch's acceptance, a first command or typed line that still runs past its
/// watch with no process of the provider seen is waited for.
pub(super) const OVERTIME: Duration = Duration::from_secs(180);
/// How long a process of the provider first seen in overtime is watched for an early exit.
pub(super) const LATE_WATCH: Duration = Duration::from_secs(3);
/// How long, from the launch's acceptance, a marked cmd may take to accept the line, and a
/// terminal may take to be read at all; in overtime, how long it may go without a sample.
pub(super) const DEADLINE: Duration = Duration::from_secs(30);
/// How long, from its request, a typed start waits for its running terminal to be read and for a
/// shell that still starts to mark its first prompt, as a Client's own typed start waits for one.
pub(super) const RUNNING_DEADLINE: Duration = Duration::from_secs(10);
/// The time between two reads, and after a refused send before the next read.
pub(super) const POLL: Duration = Duration::from_millis(250);
/// The time between two reads in overtime, where a slow command is worth fewer process samples.
pub(super) const OVERTIME_POLL: Duration = Duration::from_secs(1);
/// How long the shell must be left alone once the start's command ended in a terminal that a person
/// typed into, before the end counts for a message that waits there: a person who goes on typing
/// uses the shell from then on.
pub(super) const LEFT_ALONE: Duration = Duration::from_secs(2);
/// The wait after the Host found the prompt younger than its quiet period.
pub(super) const SETTLING: Duration =
    Duration::from_millis(orchbee_terminal_protocol::PROMPT_LINE_QUIET_MILLISECONDS);

/// What the prompt readiness rule, which resume also uses, made of one read.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Prompt {
    /// Worth one gated send now: the shell is idle, and its own prompt marks say it waits for
    /// input.
    Marked,
    /// Idle and silent, with no prompt mark left on its screen: only the Host's gate can tell
    /// whether it waits at its prompt.
    Silent,
    /// The shell's own report, or another program in its console, says a command runs.
    Busy,
    /// The read cannot tell.
    Unknown,
}

/// What one process sample of the terminal showed.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Observation {
    /// The Host's launch record; `None` from a Host that predates the prompt gate.
    pub(super) kind: Option<TerminalLaunchKind>,
    /// Nothing but the root shell and console hosts runs, and the sample is complete.
    pub(super) idle: bool,
    /// A process of the started provider runs.
    pub(super) provider: bool,
    /// What the prompt readiness rule made of the same read.
    pub(super) prompt: Prompt,
    /// What the shell's own marks tell of the start's command.
    pub(super) command: StartCommand,
}

/// The start's command by its shell's own marks. Nothing else tells of it while no program runs
/// under the shell, as for a function that asks something or downloads, or a slow profile before
/// it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum StartCommand {
    /// The marks tell nothing of it, as in a terminal that already ran other commands.
    Untold,
    /// It runs, or its shell has yet to come to it.
    Runs,
    /// It ended.
    Ended,
    /// The shell ran another line after it, so a person uses the shell.
    Followed,
}

/// Why the Host's gate typed nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Refusal {
    /// The prompt is younger than the Host's quiet period.
    Settling,
    /// The shell has marked no prompt since its launch, as one that still starts.
    Unmarked,
    /// A command runs, the line holds text, a full-screen program shows, or the screen changed.
    Unconfirmed,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Event {
    /// One read of the terminal, whose binding and generation are still the start's.
    Read {
        /// The sample, when one was read.
        observation: Option<Observation>,
        /// Whether Client input or a shell command reached the terminal since the start was taken.
        touched: bool,
        /// When Client input last reached it.
        input: Option<Instant>,
        /// Whether the start's first message still waits for the Agent.
        awaited: bool,
    },
    /// The Host typed the line.
    Accepted,
    /// The Host typed nothing: its prompt was not confirmed.
    Refused(Refusal),
    /// Client input or a shell command reached the terminal before the send was admitted, so
    /// nothing was typed.
    Touched,
    /// The Host typed nothing because it predates the prompt gate.
    GateUnsupported,
    /// This shell cannot carry the command's arguments within its prompt line bounds.
    CommandUnsupported,
    /// Any other send result; part of the line may have been typed.
    Failed,
    /// The Presentation left or rebound, or its terminal stopped answering, before anything was
    /// typed.
    Refuted,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Command {
    /// Read the terminal again at this instant.
    ReadAt(Instant),
    /// Send the line once through the Host's prompt gate and report the answer.
    Send,
    /// The candidate ends, publishing this fact when there is one.
    End(Option<AgentStartFailureReason>),
    /// The candidate ends as by [`Command::End`], in a terminal whose shell a person uses, which
    /// therefore stays whatever became of the start.
    Leave(Option<AgentStartFailureReason>),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum State {
    Unread,
    Offering {
        not_before: Instant,
    },
    Sending,
    Watching {
        until: Instant,
        seen: bool,
    },
    Overtime {
        sampled: Instant,
        seen: bool,
    },
    Ending {
        fact: AgentStartFailureReason,
        since: Instant,
    },
    Ended,
}

/// Which terminal a candidate delivers into.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Origin {
    /// The terminal the start's own creation made: a managed shell runs the start as its first
    /// command, and only a marked cmd is typed into.
    Created,
    /// A terminal that already ran when a person asked for the start: every marked shell takes the
    /// line, at an idle prompt only, and every refusal says why.
    Running,
}

/// One start's candidate, from its acceptance on.
#[derive(Clone, Copy, Debug)]
pub(super) struct Delivery {
    accepted: Instant,
    origin: Origin,
    state: State,
    /// The Host accepted the line; it is never sent again.
    typed: bool,
}

impl Delivery {
    /// The candidate of a creation's start, accepted with its launch.
    pub(super) const fn new(accepted: Instant) -> Self {
        Self {
            accepted,
            origin: Origin::Created,
            state: State::Unread,
            typed: false,
        }
    }

    /// The candidate of a typed start in a terminal that already ran, accepted with its request.
    pub(super) const fn in_running_terminal(accepted: Instant) -> Self {
        Self {
            accepted,
            origin: Origin::Running,
            state: State::Unread,
            typed: false,
        }
    }

    /// When a terminal never read, or a prompt never confirmed, ends the candidate.
    fn deadline(&self) -> Instant {
        self.accepted
            + match self.origin {
                Origin::Created => DEADLINE,
                Origin::Running => RUNNING_DEADLINE,
            }
    }

    /// Nothing was typed and nothing will be. A creation's start ends by `created`; a person who
    /// asked for a start in a running terminal is told its prompt was not confirmed.
    const fn untyped(&self, created: Command) -> Command {
        match self.origin {
            Origin::Created => created,
            Origin::Running => Command::End(Some(AgentStartFailureReason::PromptUnconfirmed)),
        }
    }

    /// Whether the Host accepted the line.
    pub(super) const fn typed(&self) -> bool {
        self.typed
    }

    /// Whether the start's command outlasted its watch, so that a person who waits for the Agent
    /// learns from what the terminal shows.
    pub(super) const fn overdue(&self) -> bool {
        matches!(self.state, State::Overtime { .. } | State::Ending { .. })
    }

    /// Advances the candidate by `event` at `now` and names what the driver does next.
    pub(super) fn step(&mut self, event: Event, now: Instant) -> Command {
        let command = self.transition(event, now);
        if matches!(command, Command::End(_) | Command::Leave(_)) {
            self.state = State::Ended;
        }
        command
    }

    fn transition(&mut self, event: Event, now: Instant) -> Command {
        let deadline = self.deadline();
        match (self.state, event) {
            (State::Ended, _) | (_, Event::Refuted) => Command::End(None),
            (
                State::Unread,
                Event::Read {
                    observation: Some(observation),
                    touched,
                    input,
                    awaited,
                },
            ) => match observation.kind {
                None => Command::End(Some(AgentStartFailureReason::TerminalTooOld)),
                Some(TerminalLaunchKind::Other) => {
                    Command::End(Some(AgentStartFailureReason::UnsupportedShell))
                }
                Some(
                    TerminalLaunchKind::ManagedPowershell
                    | TerminalLaunchKind::ManagedZsh
                    | TerminalLaunchKind::ManagedBash
                    | TerminalLaunchKind::ManagedFish,
                ) if self.origin == Origin::Created => {
                    self.state = State::Watching {
                        until: self.accepted + FIRST_COMMAND_WATCH,
                        seen: false,
                    };
                    self.watch(Some(observation), input, awaited, now)
                }
                Some(
                    TerminalLaunchKind::ManagedPowershell
                    | TerminalLaunchKind::ManagedZsh
                    | TerminalLaunchKind::ManagedBash
                    | TerminalLaunchKind::ManagedFish
                    | TerminalLaunchKind::Cmd,
                ) => {
                    self.state = State::Offering {
                        not_before: self.accepted,
                    };
                    self.offer(Some(observation), touched, now)
                }
            },
            (
                State::Unread,
                Event::Read {
                    observation: None,
                    awaited: false,
                    ..
                },
            ) if now >= deadline => self.untyped(Command::End(None)),
            (State::Unread, Event::Read { .. }) => Command::ReadAt(now + POLL),
            (
                State::Offering { .. },
                Event::Read {
                    observation,
                    touched,
                    ..
                },
            ) => self.offer(observation, touched, now),
            (State::Sending, Event::Accepted) => {
                self.typed = true;
                self.state = State::Watching {
                    until: now + TYPED_WATCH,
                    seen: false,
                };
                Command::ReadAt(now + POLL)
            }
            // A running terminal's shell that is not at a fresh, empty prompt stays so until the
            // person acts, so only a prompt still settling or a shell still starting is asked again.
            (State::Sending, Event::Refused(Refusal::Unconfirmed))
                if self.origin == Origin::Running =>
            {
                Command::End(Some(AgentStartFailureReason::PromptUnconfirmed))
            }
            (State::Sending, Event::Refused(refusal)) => {
                let pause = match refusal {
                    Refusal::Settling => SETTLING,
                    Refusal::Unmarked | Refusal::Unconfirmed => POLL,
                };
                let not_before = now + pause;
                if not_before >= deadline {
                    return Command::End(Some(AgentStartFailureReason::PromptUnconfirmed));
                }
                self.state = State::Offering { not_before };
                Command::ReadAt(not_before)
            }
            (State::Sending, Event::Touched) => self.untyped(Command::Leave(None)),
            (State::Sending, Event::GateUnsupported) => {
                Command::End(Some(AgentStartFailureReason::TerminalTooOld))
            }
            (State::Sending, Event::CommandUnsupported) => {
                Command::End(Some(AgentStartFailureReason::UnsupportedShell))
            }
            (
                State::Watching { .. },
                Event::Read {
                    observation,
                    input,
                    awaited,
                    ..
                },
            ) => self.watch(observation, input, awaited, now),
            (
                State::Overtime { .. },
                Event::Read {
                    observation,
                    input,
                    awaited,
                    ..
                },
            ) => self.overtime(observation, input, awaited, now),
            (
                State::Ending { fact, since },
                Event::Read {
                    observation, input, ..
                },
            ) => self.ending(fact, since, observation, input, now),
            // A send's answer outside a send, a read during one, or a failed send: whatever was
            // typed stays as it is, and nothing is sent again.
            _ => Command::End(None),
        }
    }

    /// A shell before its line was accepted. Client input or a command makes a creation's marked
    /// cmd a person's, and ends a running terminal as unconfirmed; a prompt worth the Host's gate
    /// takes the line; the deadline ends it as unconfirmed. A running terminal's shell is also worth
    /// the gate while silent, since a repainted screen keeps no prompt mark, and ends as unconfirmed
    /// at once when a command runs in it.
    fn offer(&mut self, observation: Option<Observation>, touched: bool, now: Instant) -> Command {
        let State::Offering { not_before } = self.state else {
            return Command::End(None);
        };
        if touched {
            return self.untyped(Command::Leave(None));
        }
        let prompt = observation.map_or(Prompt::Unknown, |observation| observation.prompt);
        let worth = match self.origin {
            Origin::Created => prompt == Prompt::Marked,
            Origin::Running if prompt == Prompt::Busy => {
                return Command::End(Some(AgentStartFailureReason::PromptUnconfirmed));
            }
            Origin::Running => matches!(prompt, Prompt::Marked | Prompt::Silent),
        };
        if now >= self.deadline() {
            return Command::End(Some(AgentStartFailureReason::PromptUnconfirmed));
        }
        if now >= not_before && worth {
            self.state = State::Sending;
            return Command::Send;
        }
        Command::ReadAt(not_before.max(now + POLL))
    }

    /// The early check: a command that ended, by the shell's marks or, where they tell nothing, by
    /// an idle shell, is `exited` once a process of the provider was seen and `not-found`
    /// otherwise; an idle shell alone counts as `not-found` only at the end of the watch, since a
    /// shell that starts up looks idle too. A process of the provider running at the end of the
    /// watch, or no sample then, ends it with no fact, unless a message still waits for the Agent;
    /// anything else goes into overtime. A running terminal's shell that reports its command still
    /// running is not idle yet: the person's own function of the Agent's name may run with no
    /// process to show.
    fn watch(
        &mut self,
        observation: Option<Observation>,
        input: Option<Instant>,
        awaited: bool,
        now: Instant,
    ) -> Command {
        let running = self.origin == Origin::Running;
        let State::Watching { until, seen } = &mut self.state else {
            return Command::End(None);
        };
        let settled = now >= *until;
        let runs = observation.is_some_and(|observation| observation.provider);
        if let Some(left) = followed(observation, *seen) {
            return left;
        }
        *seen |= runs;
        let seen = *seen;
        let over = observation.is_some_and(|observation| match observation.command {
            StartCommand::Untold => {
                let command_runs = running && observation.prompt == Prompt::Busy;
                observation.idle && !command_runs && (seen || settled)
            }
            StartCommand::Ended => !observation.provider,
            StartCommand::Runs | StartCommand::Followed => false,
        });
        if over {
            return self.over(seen, input.filter(|_| awaited), now);
        }
        if !settled {
            return Command::ReadAt(now + POLL);
        }
        if (runs || observation.is_none()) && !awaited {
            return Command::End(None);
        }
        self.state = State::Overtime { sampled: now, seen };
        Command::ReadAt(now + OVERTIME_POLL)
    }

    /// Overtime, while the command still runs past its watch: a process of the provider is watched
    /// for an early exit like one seen in time, unless a message still waits for the Agent, which
    /// keeps this going; the command's end by the shell's marks, or the shell back at its own
    /// prompt, ends it at that read, `exited` where the Agent was seen and `not-found` otherwise;
    /// the cap, or a terminal without a sample for the deadline's length since `sampled`, the last
    /// read that had one, ends with no fact, but never while a message waits, whose person learns
    /// only here that the command ended. An idle shell alone does not count: a script runs its
    /// children from the shell one after another, and between two of them the shell looks idle
    /// while its command still runs.
    fn overtime(
        &mut self,
        observation: Option<Observation>,
        input: Option<Instant>,
        awaited: bool,
        now: Instant,
    ) -> Command {
        let State::Overtime { sampled, seen } = &mut self.state else {
            return Command::End(None);
        };
        if let Some(left) = followed(observation, *seen) {
            return left;
        }
        match observation {
            Some(observation) if observation.provider => {
                if !awaited {
                    self.state = State::Watching {
                        until: now + LATE_WATCH,
                        seen: true,
                    };
                    return Command::ReadAt(now + POLL);
                }
                *seen = true;
                *sampled = now;
            }
            Some(observation)
                if observation.prompt == Prompt::Marked
                    || observation.command == StartCommand::Ended =>
            {
                let seen = *seen;
                return self.over(seen, input.filter(|_| awaited), now);
            }
            Some(_) => *sampled = now,
            None if now >= *sampled + DEADLINE && !awaited => return Command::End(None),
            None => {}
        }
        if now >= self.accepted + OVERTIME && !awaited {
            Command::End(None)
        } else {
            Command::ReadAt(now + OVERTIME_POLL)
        }
    }

    /// The start's command ended, and the Agent with it where it was `seen`. While a message waits,
    /// `input` tells of a person who typed into the terminal, as to answer what the command asked:
    /// the shell may be theirs from now on, so the end counts once they left it alone.
    fn over(&mut self, seen: bool, input: Option<Instant>, now: Instant) -> Command {
        let fact = fact(seen);
        if input.is_none() {
            return Command::End(Some(fact));
        }
        self.state = State::Ending { fact, since: now };
        Command::ReadAt(now + POLL)
    }

    /// The command ended at `since`: input after that, another line, or anything that still runs
    /// once the shell should be left alone makes it a person's; a process of the provider is
    /// watched like one seen in overtime; and the end counts otherwise.
    fn ending(
        &mut self,
        fact: AgentStartFailureReason,
        since: Instant,
        observation: Option<Observation>,
        input: Option<Instant>,
        now: Instant,
    ) -> Command {
        let left_alone = now >= since + LEFT_ALONE;
        if input.is_some_and(|input| input > since) {
            return Command::Leave(Some(fact));
        }
        match observation {
            Some(observation) if observation.command == StartCommand::Followed => {
                Command::Leave((!observation.provider).then_some(fact))
            }
            Some(observation) if observation.provider => {
                self.state = State::Watching {
                    until: now + LATE_WATCH,
                    seen: true,
                };
                Command::ReadAt(now + POLL)
            }
            Some(observation)
                if left_alone
                    && (!observation.idle || observation.command == StartCommand::Runs) =>
            {
                Command::Leave(Some(fact))
            }
            Some(_) if left_alone => Command::End(Some(fact)),
            None if now >= since + DEADLINE => Command::End(Some(fact)),
            _ => Command::ReadAt(now + POLL),
        }
    }
}

/// The fact of a start whose command ended, after the Agent was `seen` or not.
const fn fact(seen: bool) -> AgentStartFailureReason {
    if seen {
        AgentStartFailureReason::Exited
    } else {
        AgentStartFailureReason::NotFound
    }
}

/// The end of a candidate whose shell ran another line after the start's command: with the fact of
/// that command, unless the line started the Agent after all.
fn followed(observation: Option<Observation>, seen: bool) -> Option<Command> {
    let observation = observation?;
    (observation.command == StartCommand::Followed)
        .then(|| Command::Leave((!observation.provider).then(|| fact(seen))))
}
