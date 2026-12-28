//! A recognized screen as the Panel Agent contract carries it to a conversation view.
use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceAtWork, AgentInterfaceDialog, AgentInterfaceDraft,
    AgentInterfaceEnding, AgentInterfaceMeaning, AgentInterfaceMode, AgentInterfaceModel,
    AgentInterfaceModels, AgentInterfaceOption, AgentInterfaceQueued, AgentInterfaceRetry,
    AgentInterfaceShell, AgentInterfaceShellState, AgentInterfaceSideQuestion,
    AgentInterfaceSideState, AgentInterfaceSubagent, AgentInterfaceSurface,
    MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES, MAXIMUM_AGENT_INTERFACE_QUEUED,
    MAXIMUM_AGENT_INTERFACE_SHELLS, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES,
};

use super::{
    Choice, Composer, DialogKind, Efforts, Ended, Foot, Main, Meaning, Mode, ModelList,
    OptionMeaning, Reading, Shell, ShellState, Side, SubagentPage, Surface, requests_in_part,
};

impl From<Mode> for AgentInterfaceMode {
    fn from(mode: Mode) -> Self {
        match mode {
            Mode::Default => Self::Default,
            Mode::AcceptEdits => Self::AcceptEdits,
            Mode::Auto => Self::Auto,
            Mode::Plan => Self::Plan,
        }
    }
}

impl From<AgentInterfaceMode> for Mode {
    fn from(mode: AgentInterfaceMode) -> Self {
        match mode {
            AgentInterfaceMode::Default => Self::Default,
            AgentInterfaceMode::AcceptEdits => Self::AcceptEdits,
            AgentInterfaceMode::Auto => Self::Auto,
            AgentInterfaceMode::Plan => Self::Plan,
        }
    }
}

/// The options as the contract carries them, each with what the recognizer knows it does.
fn options(choices: &[Choice], meanings: &[Option<OptionMeaning>]) -> Vec<AgentInterfaceOption> {
    choices
        .iter()
        .enumerate()
        .map(|(index, choice)| {
            let known = meanings.get(index).copied().flatten();
            AgentInterfaceOption {
                number: choice.number,
                label: choice.label.clone(),
                meaning: known.map(|known| match known.meaning {
                    Meaning::Allow => AgentInterfaceMeaning::Allow,
                    Meaning::AllowInConversation => AgentInterfaceMeaning::AllowInConversation,
                    Meaning::AllowAlways => AgentInterfaceMeaning::AllowAlways,
                    Meaning::Deny => AgentInterfaceMeaning::Deny,
                    Meaning::DenyInConversation => AgentInterfaceMeaning::DenyInConversation,
                    Meaning::DenyAlways => AgentInterfaceMeaning::DenyAlways,
                    Meaning::WriteIn => AgentInterfaceMeaning::WriteIn,
                    Meaning::Trust => AgentInterfaceMeaning::Trust,
                    Meaning::Exit => AgentInterfaceMeaning::Exit,
                }),
                writes_settings: known.is_some_and(|known| known.settings),
                checked: choice.checked,
            }
        })
        .collect()
}

/// The prompt box as the contract carries it, with the list of models while it is open.
fn main(main: &Main, models: Option<Box<AgentInterfaceModels>>) -> AgentInterfaceSurface {
    AgentInterfaceSurface::Main {
        busy: main.busy(),
        draft: match &main.composer {
            // What agy says there of a command it does not know is no draft.
            Composer::Draft(draft) if !main.refused && !draft.blank() => {
                Some(AgentInterfaceDraft { text: draft.text() })
            }
            Composer::Draft(_) | Composer::Empty | Composer::Placeholder => None,
        },
        queued: main
            .queued
            .iter()
            .take(MAXIMUM_AGENT_INTERFACE_QUEUED)
            .map(|queued| AgentInterfaceQueued {
                text: queued.text.clone(),
                cut: queued.cut,
                sending: queued.sending,
            })
            .collect(),
        reviews: u16::try_from(main.artifacts).unwrap_or(u16::MAX),
        subagent: main
            .subagent
            .as_ref()
            .map(|request| AgentInterfaceSubagent {
                name: request.name.clone(),
                tool: request.tool.clone(),
                call: request.call.clone(),
            })
            .map(Box::new),
        mode: main.mode.map(Into::into),
        model: main.model.clone(),
        models,
        side_question: main.side.as_ref().map(side_question).map(Box::new),
        ended: main.ended.as_ref().and_then(ending).map(Box::new),
        retry: main.retry.map(|retry| AgentInterfaceRetry {
            attempt: retry.attempt,
            attempts: retry.attempts,
            seconds: retry.seconds,
        }),
        at_work: main.at_work.map(|counted| AgentInterfaceAtWork {
            subagents: counted.subagents,
            tasks: counted.tasks,
        }),
        // The last ones, where there are more than the contract carries.
        shells: main.shells[main
            .shells
            .len()
            .saturating_sub(MAXIMUM_AGENT_INTERFACE_SHELLS)..]
            .iter()
            .map(shell)
            .collect(),
        // The stream reads both from agy's own files.
        reply: None,
        compacts_at: None,
    }
}

/// A command for the person's shell as the contract carries it, which leaves out more of the first
/// lines of a long output.
fn shell(shell: &Shell) -> AgentInterfaceShell {
    let output = shell.output.as_str();
    let mut from = output
        .len()
        .saturating_sub(MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES);
    while !output.is_char_boundary(from) {
        from += 1;
    }
    if from > 0 {
        from += output[from..].find('\n').map_or(0, |end| end + 1);
    }
    let before = u32::try_from(output[..from].matches('\n').count()).unwrap_or(u32::MAX);
    let shown = &output[from..];
    AgentInterfaceShell {
        command: within(&shell.command, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES).to_owned(),
        state: match shell.state {
            ShellState::Awaited => AgentInterfaceShellState::Awaited,
            ShellState::Running => AgentInterfaceShellState::Running,
            ShellState::Ended => AgentInterfaceShellState::Ended,
        },
        // Blank lines alone show nothing.
        output: if shown.trim().is_empty() {
            String::new()
        } else {
            shown.to_owned()
        },
        hidden: shell.hidden.saturating_add(before),
    }
}

/// How the last turn ended; none where agy says that of a message no turn came of.
fn ending(ended: &Ended) -> Option<AgentInterfaceEnding> {
    match ended {
        Ended::Interrupted => Some(AgentInterfaceEnding::Interrupted {}),
        Ended::Failed(failure) => Some(AgentInterfaceEnding::Failed {
            text: within(&failure.text, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES).to_owned(),
            step: failure.step,
        }),
        Ended::Unsent => None,
    }
}

/// A side question as the contract carries it, without its answer: only agy's own record of it
/// holds the answer as written, and the Server adds it there.
fn side_question(side: &Side) -> AgentInterfaceSideQuestion {
    AgentInterfaceSideQuestion {
        question: within(&side.question, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES).to_owned(),
        state: if side.answered {
            AgentInterfaceSideState::Answered
        } else {
            AgentInterfaceSideState::Answering
        },
        answer: None,
    }
}

/// `text` as far as `bytes` hold it, cut between two characters.
fn within(text: &str, bytes: usize) -> &str {
    let mut end = text.len().min(bytes);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text[..end]
}

/// agy's list of models as the contract carries it.
fn models(list: &ModelList) -> AgentInterfaceModels {
    let (efforts, effort) = match &list.efforts {
        Efforts::Levels { names, chosen } => (names.clone(), names.get(*chosen).cloned()),
        Efforts::Fixed | Efforts::Unread => (Vec::new(), None),
    };
    AgentInterfaceModels {
        choices: list
            .models
            .iter()
            .enumerate()
            .map(|(index, model)| AgentInterfaceModel {
                label: model.label.clone(),
                description: model.description.clone(),
                current: model.current,
                marked: index == list.marked,
            })
            .collect(),
        more: list.more,
        efforts,
        effort,
        // agy saves the model chosen in its list as the one it starts with.
        writes_settings: true,
    }
}

/// A sub-agent's own page as the contract carries it: its request reads as the one above the
/// prompt box does, the tool with what it is to do in parentheses.
fn subagent(page: &SubagentPage) -> AgentInterfaceSurface {
    let request = page.request.as_ref().zip(page.name.as_ref());
    AgentInterfaceSurface::Subagent {
        name: page.name.clone(),
        request: request.map(|(request, name)| {
            let rows: Vec<&str> = request.rows.iter().map(|(row, _)| row.as_str()).collect();
            AgentInterfaceSubagent {
                name: name.clone(),
                tool: request.tool.clone(),
                call: format!("{}({})", request.tool, rows.join("\n")),
            }
        }),
    }
}

/// A recognized screen as the contract carries it; none where the list of agy's Agent View stands
/// without a conversation that reads.
fn surface(reading: &Reading) -> Option<AgentInterfaceSurface> {
    let meanings = reading.meanings();
    Some(match &reading.surface {
        // Any message closes the survey agy shows by itself in the prompt box's place.
        Surface::Main(shown) | Surface::Survey(shown) => main(shown, None),
        // The conversation itself shows what the transcript mode does.
        Surface::Transcript(transcript) => main(&transcript.main, None),
        Surface::Models(list) => main(&list.main, Some(Box::new(models(list)))),
        Surface::Dialog(dialog) => {
            let options = options(&dialog.options, meanings);
            let kind = match dialog.kind {
                DialogKind::Command => AgentInterfaceDialog::Command,
                DialogKind::FileWrite => AgentInterfaceDialog::FileWrite,
                DialogKind::FileEdit => AgentInterfaceDialog::FileEdit,
                DialogKind::FileAccess => AgentInterfaceDialog::FileAccess,
                DialogKind::Tool => AgentInterfaceDialog::Tool,
                DialogKind::Other => AgentInterfaceDialog::Other,
                DialogKind::Trust => {
                    return Some(AgentInterfaceSurface::Trust {
                        subject: dialog.subject.clone(),
                        options,
                    });
                }
            };
            AgentInterfaceSurface::Dialog {
                dialog: kind,
                title: dialog.title.clone(),
                subject: dialog.subject.clone(),
                detail: dialog.detail.clone(),
                reason: dialog.reason.clone(),
                question: dialog.question.clone(),
                options,
            }
        }
        Surface::Question(question) => AgentInterfaceSurface::Question {
            index: question.index,
            total: question.total,
            question: question.text.clone(),
            multiple: question.multiple,
            options: options(&question.options, meanings),
            skippable: question.skip_key.is_some(),
            writing: question.answer.as_ref().map(|answer| AgentInterfaceDraft {
                // More of it may stand above the rows shown.
                text: (!answer.full).then(|| answer.text.clone()),
            }),
            side_question: (question.side.as_ref()).map(side_question).map(Box::new),
        },
        // What it asks lies out of sight, and nothing else on it takes a key.
        Surface::Page(page) if page.asks && page.request.is_none() => return None,
        Surface::Page(page) => subagent(page),
        Surface::AgentPage(page) => AgentInterfaceSurface::Page {
            page: Box::new(page.view.clone()),
        },
        // The person's Client shows their conversations itself.
        Surface::AgentView(view) => return surface(view.open.as_deref()?),
    })
}

/// What the `reading` of a screen of `rows` is for a conversation view: a surface the contract carries
/// whole, else `unknown`, as where no recognizer read the screen. Both without rows of the screen.
pub(crate) fn interface(reading: Option<&Reading>, rows: &[String]) -> AgentInterface {
    let exit_armed = reading.map_or_else(|| Foot::unread(rows).armed, |reading| reading.foot.armed);
    reading
        .and_then(surface)
        .map(|surface| AgentInterface::Read {
            surface,
            status_line: None,
            exit_armed,
        })
        .filter(AgentInterface::valid)
        .unwrap_or_else(|| AgentInterface::Unknown {
            request: requests_in_part(rows),
            screen: None,
            version: None,
            exit_armed,
        })
}
