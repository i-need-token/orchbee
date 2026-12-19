//! A recognized screen as the Panel Agent contract carries it to a conversation view.
use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceDialog, AgentInterfaceMeaning, AgentInterfaceMode,
    AgentInterfaceModel, AgentInterfaceModels, AgentInterfaceOption, AgentInterfaceQueued,
    AgentInterfaceSideQuestion, AgentInterfaceSideState, AgentInterfaceSubagent,
    AgentInterfaceSurface, MAXIMUM_AGENT_INTERFACE_TEXT_BYTES,
};

use super::{
    Choice, Composer, DialogKind, Efforts, Main, Meaning, Mode, ModelList, OptionMeaning, Reading,
    Recognizers, Screen, Side, Surface,
};
use crate::agent_screen::Version;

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
                    Meaning::WriteIn => AgentInterfaceMeaning::WriteIn,
                    Meaning::Trust => AgentInterfaceMeaning::Trust,
                    Meaning::Exit => AgentInterfaceMeaning::Exit,
                }),
                writes_settings: known.is_some_and(|known| known.settings),
            }
        })
        .collect()
}

/// The prompt box as the contract carries it, with the list of models while it is open.
fn main(main: &Main, models: Option<Box<AgentInterfaceModels>>) -> AgentInterfaceSurface {
    AgentInterfaceSurface::Main {
        busy: main.busy(),
        draft: matches!(main.composer, Composer::Draft(_)),
        menu: main.menu.is_some(),
        queued: main
            .queued
            .iter()
            .map(|queued| AgentInterfaceQueued {
                text: queued.text.clone(),
                sendable: queued.send_key.is_some(),
            })
            .collect(),
        subagent: main
            .subagent
            .as_ref()
            .map(|request| AgentInterfaceSubagent {
                name: request.name.clone(),
                tool: request.tool.clone(),
                call: request.call.clone(),
            }),
        mode: main.mode.map(|mode| match mode {
            Mode::Default => AgentInterfaceMode::Default,
            Mode::AcceptEdits => AgentInterfaceMode::AcceptEdits,
            Mode::Auto => AgentInterfaceMode::Auto,
            Mode::Plan => AgentInterfaceMode::Plan,
        }),
        model: main.model.clone(),
        models,
        side_question: main.side.as_ref().map(side_question),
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

/// A recognized screen as the contract carries it.
fn surface(reading: &Reading) -> AgentInterfaceSurface {
    let meanings = reading.meanings();
    match &reading.surface {
        Surface::Main(shown) => main(shown, None),
        Surface::Models(list) => main(&list.main, Some(Box::new(models(list)))),
        Surface::Dialog(dialog) => {
            let subject = dialog.subject.clone();
            let options = options(&dialog.options, meanings);
            match dialog.kind {
                DialogKind::Command => AgentInterfaceSurface::Dialog {
                    dialog: AgentInterfaceDialog::Command,
                    subject,
                    options,
                },
                DialogKind::FileWrite => AgentInterfaceSurface::Dialog {
                    dialog: AgentInterfaceDialog::FileWrite,
                    subject,
                    options,
                },
                DialogKind::Trust => AgentInterfaceSurface::Trust { subject, options },
            }
        }
        Surface::Question(question) => AgentInterfaceSurface::Question {
            index: question.index,
            total: question.total,
            question: question.text.clone(),
            options: options(&question.options, meanings),
            skippable: question.skip_key.is_some(),
            writing: question.answer.is_some(),
            side_question: question.side.as_ref().map(side_question),
        },
        Surface::Conversations(_) => AgentInterfaceSurface::Conversations {},
        // A sub-agent's page that asks about a call names no key for going back: Esc answers it.
        Surface::Page(page) => AgentInterfaceSurface::Page {
            asking: page.back_key.is_none(),
        },
        Surface::AgentPage(_) => AgentInterfaceSurface::Page { asking: false },
    }
}

/// What a screen of an agy of `version` reads as: a surface the contract carries whole, else
/// `unknown`.
pub(crate) fn interface(
    recognizers: &Recognizers,
    screen: &Screen<'_>,
    version: Option<&Version>,
) -> AgentInterface {
    recognizers
        .read(screen, version)
        .map(|reading| AgentInterface::Read {
            surface: surface(&reading),
        })
        .filter(AgentInterface::valid)
        .unwrap_or(AgentInterface::Unknown {})
}
