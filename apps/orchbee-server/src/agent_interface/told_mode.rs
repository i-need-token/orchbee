//! The mode agy works in as its screens told it last. agy's footer names it wherever it has room,
//! but a status line of the person's may stand in its place: then only the empty prompt box does,
//! from a switch until something is typed, and it never names the default one.
use super::{Composer, Mode, Reading, Surface};

/// How the title of agy's settings begins, the one page that changes the mode.
const SETTINGS: &str = "Settings";

/// The last reading named the mode beside an empty prompt box, with no intent under way.
#[derive(Clone, Copy)]
struct Named {
    /// A turn ran.
    busy: bool,
    /// No recognizer read a screen since.
    unread: bool,
}

#[derive(Default)]
pub(crate) struct ToldMode {
    mode: Option<Mode>,
    named: Option<Named>,
}

impl ToldMode {
    pub(crate) const fn last(&self) -> Option<Mode> {
        self.mode
    }

    /// An intent has brought agy into `mode`; none where it left that open.
    pub(crate) const fn reached(&mut self, mode: Option<Mode>) {
        self.mode = mode;
    }

    /// Takes the next `reading` of one agy, none where no recognizer read its screen, and tells its
    /// mode there where the screen does not. `acting` says that an intent is under way, whose own
    /// end tells what became of the mode.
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
            Some(Surface::Models(list)) => (&mut list.main, None),
            Some(Surface::Survey(main)) => (main, None),
            Some(Surface::Transcript(transcript)) => (&mut transcript.main, None),
            Some(Surface::AgentPage(page)) => {
                // The prompt box names the mode after a change here, but for the default one.
                if page.view.title.starts_with(SETTINGS) && self.mode != Some(Mode::Default) {
                    self.mode = None;
                }
                return;
            }
            Some(Surface::Dialog(_) | Surface::Question(_) | Surface::Page(_)) => return,
        };
        let busy = main.busy();
        if main.mode.is_some() {
            self.mode = main.mode;
            self.named = (!acting && main.composer == Composer::Placeholder).then_some(Named {
                busy,
                unread: false,
            });
        } else if !acting {
            self.mode = match (&main.composer, named, self.mode) {
                // A switch beside a text shows nowhere, not even once the text is gone.
                (Composer::Draft(_), ..) => None,
                // The default mode follows this one. Where a turn began or ended since, or a screen
                // was not read, a message may have taken the name out of the box instead.
                (Composer::Empty, Some(named), Some(Mode::Plan)) => {
                    (named.busy == busy && !named.unread).then_some(Mode::Default)
                }
                (.., mode) => mode,
            };
        }
        main.mode = self.mode;
    }
}
