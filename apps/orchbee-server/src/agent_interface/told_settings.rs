//! The mode agy works in and the model it answers with, as its screens told them last. agy's footer
//! names both wherever it has room, but a status line of the person's may stand in its place. Then
//! only the empty prompt box names the mode, from agy's start or a switch until something is typed,
//! and never the default one; the model stands in the lines that open a conversation, until they
//! scroll away, in what agy answers once it changed, and in the list of models.
use std::mem;

use super::script::names;
use super::{Composer, Efforts, Main, Mode, ModelList, Reading, Surface};

/// How the title of agy's settings begins, the one page that changes the mode.
const SETTINGS: &str = "Settings";
/// How agy answers that the model's effort changed.
const EFFORT: &str = "Effort set to ";

/// The last reading named the mode beside an empty prompt box, with no intent under way.
#[derive(Clone, Copy)]
struct Named {
    /// A turn ran.
    busy: bool,
    /// No recognizer read a screen since.
    unread: bool,
    /// A key of the person's went to agy since.
    typed: bool,
}

#[derive(Default)]
pub(crate) struct ToldSettings {
    /// agy has shown no prompt box yet, so its first one names the mode it started in, unless that
    /// is the default one.
    opening: bool,
    mode: Option<Mode>,
    named: Option<Named>,
    model: Option<String>,
}

impl ToldSettings {
    /// For an agy that starts and has drawn nothing yet.
    pub(crate) fn opening() -> Self {
        Self {
            opening: true,
            ..Self::default()
        }
    }

    pub(crate) const fn mode(&self) -> Option<Mode> {
        self.mode
    }

    /// An intent has brought agy into `mode`; none where it left that open.
    pub(crate) const fn reached(&mut self, mode: Option<Mode>) {
        self.mode = mode;
    }

    /// A key of the person's goes to agy, which may switch its mode. A switch to the default one
    /// shows nowhere but where the prompt box named the one before.
    pub(crate) fn typed(&mut self) {
        match &mut self.named {
            Some(named) => named.typed = true,
            None if self.mode != Some(Mode::Default) => self.mode = None,
            None => {}
        }
    }

    /// Takes the next `reading` of one agy, none where no recognizer read its screen, and tells its
    /// mode and its model there where the screen does not. `acting` says that an intent is under
    /// way, whose own end tells what became of the mode.
    pub(crate) fn follow(&mut self, reading: Option<&mut Reading>, acting: bool) {
        let named = self.named.take().filter(|_| !acting);
        let (main, named) = match reading.map(|reading| &mut reading.surface) {
            None => {
                self.named = named.map(|named| Named {
                    unread: true,
                    ..named
                });
                return;
            }
            Some(Surface::Main(main)) => (main, named),
            Some(Surface::Models(list)) => {
                list.main.model =
                    (list.main.model.take()).or_else(|| current(list, self.model.as_deref()));
                (&mut list.main, None)
            }
            Some(Surface::Survey(main)) => (main, None),
            Some(Surface::Transcript(transcript)) => (&mut transcript.main, None),
            Some(Surface::AgentPage(page)) => {
                // The prompt box names the mode after a change here, but for the default one.
                if page.view.title.starts_with(SETTINGS) && self.mode != Some(Mode::Default) {
                    self.mode = None;
                }
                return;
            }
            Some(Surface::AgentView(view)) => {
                self.named = named;
                return self.follow(view.open.as_deref_mut(), acting);
            }
            Some(Surface::Dialog(_) | Surface::Question(_) | Surface::Page(_)) => return,
        };
        self.follow_model(main);
        let opening = mem::take(&mut self.opening);
        let busy = main.busy();
        if main.mode.is_some() {
            self.mode = main.mode;
            self.named = (!acting && main.composer == Composer::Placeholder).then_some(Named {
                busy,
                unread: false,
                typed: named.is_some_and(|named| named.typed),
            });
        } else if opening && !busy && main.composer == Composer::Empty {
            self.mode = Some(Mode::Default);
        } else if !acting {
            self.mode = match (&main.composer, named, self.mode) {
                // A switch beside a text shows nowhere, not even once the text is gone.
                (Composer::Draft(_), ..) => None,
                // The default mode follows this one. Where a turn began or ended since, or a screen
                // was not read, a message may have taken the name out of the box instead.
                (Composer::Empty, Some(named), Some(Mode::Plan)) => {
                    (named.busy == busy && !named.unread).then_some(Mode::Default)
                }
                // Two switches of the person's lead there from any other mode.
                (Composer::Empty, Some(Named { typed: true, .. }), Some(_)) => None,
                (.., mode) => mode,
            };
        }
        main.mode = self.mode;
    }

    fn follow_model(&mut self, main: &mut Main) {
        let effort = (main.said.as_ref()).and_then(|said| said.text.strip_prefix(EFFORT));
        if main.model.is_some() {
            self.model.clone_from(&main.model);
            return;
        }
        if let (Some(model), Some(effort)) = (&mut self.model, effort) {
            let name = model.rsplit_once(" · ").map_or(&**model, |(name, _)| name);
            *model = format!("{name} · {effort}");
        }
        main.model.clone_from(&self.model);
    }
}

/// The model `list` says agy answers with: `told`, the one known before, where it is the same, whose
/// effort the list shows only while its mark stands there.
fn current(list: &ModelList, told: Option<&str>) -> Option<String> {
    let (at, model) = (list.models.iter().enumerate()).find(|(_, model)| model.current)?;
    if let Some(told) = told.filter(|told| names(told, &model.label, None)) {
        return Some(told.to_owned());
    }
    Some(match &list.efforts {
        Efforts::Levels { names, chosen } if at == list.marked => {
            format!("{} · {}", model.label, names[*chosen])
        }
        _ => model.label.clone(),
    })
}
