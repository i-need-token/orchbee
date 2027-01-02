//! What a menu knows of the repositories in reach of the Workspace that its work starts from: what
//! the sidebar already shows, the last answer for that Workspace, and the one it waits for.

use crate::workbench_state::worktree_launch::Survey;
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{WorktreeReference, stands_in_repository};
use std::time::Duration;

/// How long after the last key a typed text is asked about.
const TYPING_PAUSE: Duration = Duration::from_millis(200);

/// What a read of a Workspace's reach ended with.
#[derive(Clone)]
pub(in crate::workbench_client::ui::action_menus) enum Answer {
    Found(Box<Survey>),
    /// Nobody in reach stands in a repository, or Git does not trust the one there.
    NotGit,
    /// Nobody could tell, or not in time. Such an answer is never reused, so the next opening of
    /// the menu asks again.
    Failed,
}

/// The reach of one Workspace, as a menu reads it.
pub(in crate::workbench_client::ui::action_menus) struct Discovery {
    source: AddressedWorktreeSource,
    /// When a menu gives up waiting; none while nobody waits for an answer.
    deadline: Option<Instant>,
    /// None while the source is still to be read.
    answer: Option<Answer>,
    /// The last answer for this source, which the rows show until `answer` is there and in place of
    /// a failed one. Kept only while the first terminal stands where it speaks for.
    earlier: Option<Answer>,
    /// The Workspace's sidebar row shows a branch or repositories for this directory, or did for
    /// one above it.
    known_git: bool,
    typed: Typed,
}

/// What a text typed into a list of branches finds beyond those it lists.
#[derive(Default)]
struct Typed {
    text: String,
    /// The text still to be asked about, and when.
    wanted: Option<(WorktreeReference, Instant)>,
    /// The last answer and the text it was asked with, whose rows stand while the query still
    /// holds that text.
    found: Option<(WorktreeReference, Box<Survey>)>,
}

impl Discovery {
    pub(super) fn begin(
        source: AddressedWorktreeSource,
        deadline: Option<Instant>,
        known_git: bool,
        earlier: Option<Answer>,
    ) -> Self {
        Self {
            source,
            deadline,
            answer: None,
            // A branch the sidebar shows now outweighs an older refusal.
            earlier: earlier.filter(|earlier| !(known_git && matches!(earlier, Answer::NotGit))),
            known_git,
            typed: Typed::default(),
        }
    }

    pub(in crate::workbench_client::ui::action_menus) const fn source(
        &self,
    ) -> &AddressedWorktreeSource {
        &self.source
    }

    /// Whether this serves a menu of `source` without another read: Git's own answer for an
    /// unchanged source holds until the source changes, and a read under way is awaited until its
    /// own deadline. A failure is no answer, and what nobody waited for is none where the menu
    /// `waits` for one.
    pub(in crate::workbench_client::ui::action_menus) fn serves(
        &self,
        source: &AddressedWorktreeSource,
        waits: bool,
        now: Instant,
    ) -> bool {
        self.source.stands_with(source)
            && match (&self.answer, self.deadline) {
                (Some(Answer::Found(_) | Answer::NotGit), _) => true,
                (Some(Answer::Failed), _) => false,
                (None, Some(deadline)) => now < deadline,
                (None, None) => !waits,
            }
    }

    /// What the rows show: the answer or, until one arrives, the earlier one; none while there is
    /// neither.
    pub(in crate::workbench_client::ui::action_menus) fn shown(&self) -> Option<&Answer> {
        match (&self.answer, &self.earlier) {
            (None | Some(Answer::Failed), Some(earlier)) => Some(earlier),
            (answer, _) => answer.as_ref(),
        }
    }

    /// Whether a repository is known to be in reach, of the Workspace or of others of its Project.
    pub(in crate::workbench_client::ui::action_menus) fn git_known(&self) -> bool {
        match self.shown() {
            Some(Answer::Found(_)) => true,
            Some(Answer::NotGit) => false,
            None | Some(Answer::Failed) => self.known_git,
        }
    }

    /// Whether the folder that the Workspace's row shows is known to stand in a repository.
    pub(in crate::workbench_client::ui::action_menus) fn stands_in_git(&self) -> bool {
        self.git_known()
            && (self.known_git
                || self
                    .recognized()
                    .zip(self.source.stands_in())
                    .is_some_and(|(survey, here)| {
                        stands_in_repository(survey.repositories(), here)
                    }))
    }

    /// The survey read for this very source, and not one from before its first terminal moved.
    pub(in crate::workbench_client::ui::action_menus) fn answered(&self) -> Option<&Survey> {
        match &self.answer {
            Some(Answer::Found(survey)) => Some(survey),
            _ => None,
        }
    }

    /// The survey that the menu's rows speak for, under the same rule as `shown`.
    pub(in crate::workbench_client::ui::action_menus) fn recognized(&self) -> Option<&Survey> {
        match self.shown() {
            Some(Answer::Found(survey)) => Some(survey),
            _ => None,
        }
    }

    /// The survey whose branches the list shows: the one a typed text brought, else
    /// [`Self::recognized`].
    pub(in crate::workbench_client::ui::action_menus) fn listed(&self) -> Option<&Survey> {
        match &self.typed.found {
            Some((_, survey)) => Some(survey),
            None => self.recognized(),
        }
    }

    /// Whether the branches of a typed text are still to come.
    pub(in crate::workbench_client::ui::action_menus) const fn searches(&self) -> bool {
        self.typed.wanted.is_some()
    }

    /// Whether the sidebar's evidence still speaks for `next`, where the first terminal moved.
    pub(super) fn known_git_for(&self, next: &AddressedWorktreeSource) -> bool {
        self.known_git
            && self.source.moved_to(next)
            && self
                .source
                .stands_in()
                .is_some_and(|known| next.stands_under(known))
    }

    /// The source whose reach somebody waits for.
    pub(super) fn wanted(&self) -> Option<&AddressedWorktreeSource> {
        (self.deadline.is_some() && self.answer.is_none()).then_some(&self.source)
    }

    /// Gives up a read still awaited at its deadline; reports whether it did.
    pub(super) fn expire(&mut self, now: Instant) -> bool {
        let late = self.answer.is_none() && self.deadline.is_some_and(|deadline| now >= deadline);
        if late {
            self.answer = Some(Answer::Failed);
        }
        late
    }

    /// Takes what was found around `source`, where this one is still to be read.
    pub(super) fn settle(&mut self, source: &AddressedWorktreeSource, answer: Answer) -> bool {
        if self.answer.is_some() || !self.source.stands_with(source) {
            return false;
        }
        self.answer = Some(answer);
        true
    }

    /// Follows `text`, what the list's query holds: it asks the Server for the branches the list
    /// cannot name once the person paused. Reports whether the list reads otherwise now.
    pub(super) fn follow(&mut self, text: &str, now: Instant) -> bool {
        let text = text.trim();
        if self.typed.text == text {
            return false;
        }
        text.clone_into(&mut self.typed.text);
        let before = (self.searches(), self.typed.found.is_some());
        let lower = text.to_lowercase();
        self.typed.found = self
            .typed
            .found
            .take()
            .filter(|(asked, _)| lower.contains(&asked.as_str().to_lowercase()));
        let answered = self
            .typed
            .found
            .as_ref()
            .is_some_and(|(asked, _)| asked.as_str() == text);
        let more = !answered && self.listed().is_some_and(Survey::more_branches);
        self.typed.wanted = WorktreeReference::parse(text)
            .ok()
            .filter(|_| more)
            .map(|text| (text, now + TYPING_PAUSE));
        before != (self.searches(), self.typed.found.is_some())
    }

    pub(super) fn typed_wanted(
        &self,
        now: Instant,
    ) -> Option<(&AddressedWorktreeSource, &WorktreeReference)> {
        let (text, at) = self.typed.wanted.as_ref()?;
        (now >= *at).then_some((&self.source, text))
    }

    pub(super) fn typed_wake(&self) -> Option<Instant> {
        self.typed.wanted.as_ref().map(|(_, at)| *at)
    }

    /// Takes the branches whose names hold `text`; `None` when nobody said which.
    pub(super) fn settle_typed(
        &mut self,
        source: &AddressedWorktreeSource,
        text: &WorktreeReference,
        found: Option<Survey>,
    ) -> bool {
        let wanted = self.source.stands_with(source)
            && matches!(&self.typed.wanted, Some((wanted, _)) if wanted == text);
        if !wanted {
            return false;
        }
        self.typed.wanted = None;
        if let Some(survey) = found {
            self.typed.found = Some((text.clone(), Box::new(survey)));
        }
        true
    }
}

/// Recent sources whose last answer a later menu may show, across menus and moves.
const REMEMBERED_ANSWERS: usize = 16;

/// The newest answer for each of the most recent sources, newest first.
#[derive(Default)]
pub(super) struct Remembered(Vec<(AddressedWorktreeSource, Answer)>);

impl Remembered {
    /// What `next` shows until it is answered: a survey while `next` stands where it was read or in
    /// a checkout it describes, and that there is no repository only in the very directory it was
    /// read for, since a folder outside Git may hold one below it.
    pub(super) fn recall(&self, next: &AddressedWorktreeSource) -> Option<Answer> {
        let (source, answer) = self.0.iter().find(|(source, _)| source.moved_to(next))?;
        let speaks = match answer {
            Answer::Found(survey) => source.stands_with(next) || survey.stands_around(next),
            Answer::NotGit => next.stands_in().is_some() && source.stands_in() == next.stands_in(),
            Answer::Failed => false,
        };
        speaks.then(|| answer.clone())
    }

    /// Keeps `answer` for `source` in place of what was known of its Workspace. A failure speaks
    /// for nothing, so it leaves what was known.
    pub(super) fn keep(&mut self, source: &AddressedWorktreeSource, answer: &Answer) {
        if matches!(answer, Answer::Failed) {
            return;
        }
        self.0
            .retain(|(known, _)| known.workspace_id() != source.workspace_id());
        self.0.insert(0, (source.clone(), answer.clone()));
        self.0.truncate(REMEMBERED_ANSWERS);
    }
}
