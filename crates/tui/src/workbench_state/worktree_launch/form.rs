//! The form of a new branch: its name, the repositories that take part, each with where the branch
//! starts there, and the folder of another one. In its other mode it gives a Workspace the worktree
//! of one more repository.
use super::survey::{Making, Survey};
use super::{Origin, WorktreeNotice, WorktreeWork};
use crate::existing_branch::{ExistingBranch, Opens};
use crate::localization::{
    WorktreeAttempt, WorktreeFieldError, WorktreeFolderRefusal, WorktreeSubject, WorktreeSubmit,
};
use crate::typed_folder::TypedFolders;
use crate::workbench_state::field_window::{FieldWindow, field_window};
use crate::workbench_state::line_editor::{LengthLimit, LineEditor, LineKey};
use orchbee_workbench_protocol::{
    SurveyedCheckout, SurveyedRepository, WorkbenchDirectoryPath, WorkbenchTerminalGeometry,
    WorkbenchWorkspaceId, WorktreeIntent, WorktreeOperationFailure, WorktreeReference,
    same_directory_spelling, workspace_worktrees,
};
use std::borrow::Cow;

/// The most bytes a name or a base takes.
const REFERENCE_BYTES: usize = 1024;
/// The most bytes a folder takes.
const FOLDER_BYTES: usize = 4096;
/// The name proposed for a new branch; a taken one gets the first free number behind it.
const PROPOSED_NAME: &str = "new-branch";

/// What holds the form's keys.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FormFocus {
    Name,
    /// The box of the repository in this place.
    Tick(usize),
    /// Where the branch starts in it.
    Base(usize),
    /// The box that makes the typed bases their repositories' own defaults.
    KeepBases,
    /// Another Repository….
    Another,
    /// The folder that it asks for.
    Folder,
}

/// The places of the form's fields, which a press names: the name, the link with its folder, then
/// each repository's base.
pub(crate) const NAME_FIELD: usize = 0;
pub(crate) const ANOTHER_FIELD: usize = 1;
pub(crate) const FIRST_BASE_FIELD: usize = 2;

/// Single-line edits and movement among the controls; never interpreted as terminal input.
pub enum WorktreeEdit<'a> {
    /// The retained removal's Stop Tracking button, the same as its `x` key.
    Abandon,
    /// A press on a box: the removal question's for the worktree in this place, or the form's for
    /// the repository in it. The box that keeps the bases comes after the last repository.
    Choose(usize),
    /// The next control of the form or the question.
    NextField,
    /// A press on a field, by its place.
    Field(usize),
    Append(&'a str),
    Paste(&'a str),
    Backspace,
    Left,
    Right,
    Home,
    End,
    Delete,
    /// A shared readline key (`Ctrl+U`/`K`/`W`/`Y`, `Alt+B`/`F`/`D`).
    Line(LineKey),
    Fault,
    Completeness(bool),
    /// `↑`, to the line before.
    Previous,
    /// `↓`, to the line after.
    Next,
}

/// The Workspace that takes one more repository: beside its own worktrees, on their branch.
#[derive(Clone, Debug)]
pub(crate) struct Addition {
    pub(crate) workspace: String,
    branch: WorktreeReference,
    folder: WorkbenchDirectoryPath,
}

impl Addition {
    /// What the addressed Workspace takes one in; `None` for one without a folder that holds its
    /// worktrees and a branch they all have.
    pub(crate) fn of(survey: &Survey) -> Option<Self> {
        let (branch, folder) = survey.addition()?;
        Some(Self {
            workspace: survey.addressed.label().to_owned(),
            branch,
            folder,
        })
    }
}

/// What the person answered for one repository of the survey.
#[derive(Clone, Debug)]
struct Choice {
    ticked: bool,
    /// The Workspace that takes another one has it already.
    present: bool,
    base: LineEditor,
}

impl Choice {
    fn new(ticked: bool, present: bool) -> Self {
        Self {
            ticked,
            present,
            base: LineEditor::new(String::new(), LengthLimit::Bytes(REFERENCE_BYTES)),
        }
    }
}

/// The folder in which the person looks for another repository.
#[derive(Clone, Debug)]
struct Lookup {
    folder: LineEditor,
    state: LookupState,
}

#[derive(Clone, Debug, Eq, PartialEq)]
enum LookupState {
    Typing,
    /// The Server is asked for what is there.
    Reading(WorkbenchDirectoryPath),
    Refused(WorktreeFolderRefusal),
}

/// Why the Server refused a submission, and the repository it had come to.
#[derive(Clone, Debug)]
pub(super) struct Refused {
    pub(super) reason: WorktreeOperationFailure,
    pub(super) repository: Option<String>,
    /// Some of its files were on disk already.
    pub(super) opening: bool,
}

/// What submitting the form does.
pub(super) enum Submission {
    /// Goes to the Workspace that has the branch.
    Enter(WorkbenchWorkspaceId),
    Start(Box<WorktreeIntent>, WorktreeWork),
}

#[derive(Clone, Debug)]
pub(super) struct Form {
    pub(super) survey: Survey,
    adds: Option<Addition>,
    focus: FormFocus,
    /// What the listed base with the keys was before its field opened.
    before: Option<LineEditor>,
    /// The repository whose line Tab comes back to, and which a short list keeps in sight.
    line: usize,
    name: LineEditor,
    /// What a blank name takes.
    proposal: String,
    choices: Vec<Choice>,
    /// The person turned a repository's box over.
    reticked: bool,
    /// The typed bases become their repositories' own defaults.
    keeps_bases: bool,
    lookup: Option<Lookup>,
    complete: bool,
    fault: bool,
    /// The Agent the new Workspace's first shell runs, for a form the Start Agent picker opened.
    agent: Option<&'static str>,
    /// Why the Server refused the last submission, until the person enters something else.
    pub(super) refused: Option<Refused>,
}

impl Form {
    /// The form over `survey`, for a new branch or, with `adds`, for that Workspace. The boxes
    /// start as `ticked` remembers them.
    pub(super) fn new(
        survey: Survey,
        adds: Option<Addition>,
        agent: Option<&'static str>,
        ticked: &Ticked,
    ) -> Self {
        let present: Vec<usize> = adds
            .as_ref()
            .and_then(|_| survey.worktrees())
            .map(|found| {
                found
                    .members
                    .iter()
                    .map(|(repository, _)| *repository)
                    .collect()
            })
            .unwrap_or_default();
        let remembered = adds.is_none().then(|| ticked.recall(&survey)).flatten();
        let choices: Vec<_> = survey
            .repositories()
            .iter()
            .enumerate()
            .map(|(place, repository)| {
                let present = present.contains(&place);
                let ticked = match remembered {
                    Some(remembered) => remembered.contains(repository),
                    None => adds.is_none() && repository.checkout.is_some(),
                };
                Choice::new(ticked || present, present)
            })
            .collect();
        let proposal = free_name(
            &agent.map_or_else(
                || PROPOSED_NAME.to_owned(),
                |agent| format!("agent/{agent}"),
            ),
            survey.repositories(),
        );
        let mut form = Self {
            survey,
            focus: FormFocus::Name,
            before: None,
            line: 0,
            name: LineEditor::new(String::new(), LengthLimit::Bytes(REFERENCE_BYTES)),
            proposal,
            choices,
            reticked: false,
            keeps_bases: false,
            lookup: None,
            complete: true,
            fault: false,
            agent,
            refused: None,
            adds,
        };
        form.keep_one_ticked();
        if form.adds.is_some() {
            let offered: Vec<usize> = form.offered().collect();
            if let [only] = offered.as_slice() {
                form.choices[*only].ticked = true;
            }
            form.line = offered.first().copied().unwrap_or(0);
            form.focus = offered
                .first()
                .map_or(FormFocus::Another, |first| FormFocus::Tick(*first));
        }
        form
    }

    /// What the form makes, as its title names it.
    pub(super) fn subject(&self) -> WorktreeSubject {
        match &self.adds {
            Some(adds) => WorktreeSubject::Added {
                workspace: adds.workspace.clone(),
            },
            None => WorktreeSubject::New {
                place: self.survey.place().map(str::to_owned),
            },
        }
    }

    pub(super) const fn keeps_bases(&self) -> bool {
        self.keeps_bases
    }

    pub(super) const fn focus(&self) -> FormFocus {
        self.focus
    }

    /// The boxes, by place, that a person may turn over.
    fn offered(&self) -> impl Iterator<Item = usize> {
        self.choices
            .iter()
            .enumerate()
            .filter(|(_, choice)| !choice.present)
            .map(|(place, _)| place)
    }

    /// Whether the repositories stand as lines of their own, rather than the only one's base.
    pub(super) fn listed(&self) -> bool {
        self.adds.is_some() || self.choices.len() > 1
    }

    fn keep_one_ticked(&mut self) {
        if !self.choices.iter().any(|choice| choice.ticked)
            && let Some(first) = self.choices.first_mut()
        {
            first.ticked = true;
        }
    }

    /// The branch that the form makes or opens; `None` while the name cannot be one.
    fn branch(&self) -> Option<WorktreeReference> {
        WorktreeReference::parse(&self.branch_text()).ok()
    }

    /// The checkout of the named branch in the repository in `place`.
    fn checkout(&self, place: usize) -> Option<&SurveyedCheckout> {
        let branch = self.branch()?;
        self.survey
            .repositories()
            .get(place)?
            .checkouts
            .iter()
            .find(|checkout| checkout.branch.as_ref() == Some(&branch) && !checkout.missing)
    }

    /// Where the named branch is checked out, by the place of its repository: away from the
    /// worktrees that it is wanted beside, or at all for an Agent, which starts in a Workspace made
    /// for it.
    fn elsewhere(&self) -> Option<(usize, &SurveyedCheckout)> {
        let taking_part = self.taking_part();
        if self.adds.is_none() && self.agent.is_none() && taking_part.len() < 2 {
            return None;
        }
        let beside = self.shared_folder().filter(|_| self.agent.is_none());
        let repositories = self.survey.repositories();
        taking_part
            .into_iter()
            .filter(|place| !self.choices[*place].present)
            .filter_map(|place| Some((place, self.checkout(place)?)))
            .find(|(_, checkout)| {
                let folder = workspace_worktrees(repositories, &checkout.path)
                    .and_then(|found| found.folder);
                !matches!((&beside, &folder), (Some(beside), Some(folder))
                    if same_directory_spelling(beside.as_str(), folder.as_str()))
            })
    }

    /// Whether the repository in `place` has the branch already.
    fn has_branch(&self, place: usize) -> bool {
        let (Some(branch), Some(repository)) =
            (self.branch(), self.survey.repositories().get(place))
        else {
            return false;
        };
        holds(repository, &branch)
    }

    /// Whether every repository that takes part has the branch already, so nothing new is made.
    fn exists(&self) -> bool {
        self.adds.is_none()
            && self
                .choices
                .iter()
                .enumerate()
                .filter(|(_, choice)| choice.ticked)
                .all(|(place, _)| self.has_branch(place))
    }

    /// Whether the repository in `place` takes a base: it takes part and lacks the branch.
    fn takes_base(&self, place: usize) -> bool {
        self.choices
            .get(place)
            .is_some_and(|choice| choice.ticked && !choice.present)
            && !self.has_branch(place)
    }

    /// The link to another repository, or the folder it asks for.
    const fn another(&self) -> FormFocus {
        if self.lookup.is_some() {
            FormFocus::Folder
        } else {
            FormFocus::Another
        }
    }

    /// The lines from top to bottom, each by its first control. `boxed` says whether the box that
    /// keeps the bases is there.
    fn lines(&self, boxed: bool) -> Vec<FormFocus> {
        let mut lines = Vec::new();
        if self.adds.is_none() {
            lines.push(FormFocus::Name);
        }
        let keeps = boxed.then_some(FormFocus::KeepBases);
        if self.listed() {
            lines.extend(self.offered().map(FormFocus::Tick));
            lines.push(self.another());
            lines.extend(keeps);
        } else {
            if self.survey.sets() {
                lines.push(self.another());
            }
            lines.extend(self.takes_base(0).then_some(FormFocus::Base(0)));
            lines.extend(keeps);
        }
        lines
    }

    /// `Tab`: the name, the line of a repository with its base, the link, the box, and round again.
    fn next(&self, boxed: bool) -> FormFocus {
        use FormFocus::{Another, Base, Folder, KeepBases, Name, Tick};
        let another = self.another();
        let base = |place: usize| self.takes_base(place).then_some(Base(place));
        if self.listed() {
            let tick = || {
                self.offered()
                    .find(|place| *place == self.line)
                    .or_else(|| self.offered().next())
                    .map(Tick)
            };
            match self.focus {
                Name => tick().unwrap_or(another),
                Tick(place) => base(place).unwrap_or(another),
                Base(_) => another,
                Another | Folder if boxed => KeepBases,
                Another | Folder | KeepBases if self.adds.is_none() => Name,
                Another | Folder | KeepBases => tick().unwrap_or(another),
            }
        } else {
            let first = base(0).unwrap_or(Name);
            match self.focus {
                Name if self.survey.sets() => another,
                Name | Another | Folder => first,
                Base(_) if boxed => KeepBases,
                Tick(_) | Base(_) | KeepBases => Name,
            }
        }
    }

    /// `↑` and `↓`: the line before or after, in the column the keys are in.
    fn beside(&self, down: bool, boxed: bool) -> Option<FormFocus> {
        let lines = self.lines(boxed);
        let in_base = matches!(self.focus, FormFocus::Base(_));
        let here = match self.focus {
            FormFocus::Base(place) if self.listed() => FormFocus::Tick(place),
            focus => focus,
        };
        let index = lines.iter().position(|line| *line == here)?;
        let line = if down {
            *lines.get(index + 1)?
        } else {
            *lines.get(index.checked_sub(1)?)?
        };
        Some(match line {
            FormFocus::Tick(place) if in_base && self.takes_base(place) => FormFocus::Base(place),
            line => line,
        })
    }

    fn focus_on(&mut self, focus: FormFocus) -> bool {
        if let FormFocus::Tick(place) | FormFocus::Base(place) = focus {
            self.line = place;
        }
        let moved = std::mem::replace(&mut self.focus, focus) != focus;
        if moved {
            self.before = match focus {
                FormFocus::Base(place) if self.listed() => {
                    self.choices.get(place).map(|choice| choice.base.clone())
                }
                _ => None,
            };
        }
        moved
    }

    /// The text of the control `focus`; `None` for a box or the link.
    fn text_of(&self, focus: FormFocus) -> Option<&LineEditor> {
        match focus {
            FormFocus::Name => Some(&self.name),
            FormFocus::Base(place) => self.choices.get(place).map(|choice| &choice.base),
            FormFocus::Folder => self.lookup.as_ref().map(|lookup| &lookup.folder),
            FormFocus::Tick(_) | FormFocus::KeepBases | FormFocus::Another => None,
        }
    }

    /// The text that holds the keys.
    fn field(&self) -> Option<&LineEditor> {
        self.text_of(self.focus)
    }

    fn field_mut(&mut self) -> Option<&mut LineEditor> {
        match self.focus {
            FormFocus::Name => Some(&mut self.name),
            FormFocus::Base(place) => self.choices.get_mut(place).map(|choice| &mut choice.base),
            FormFocus::Folder => self.lookup.as_mut().map(|lookup| &mut lookup.folder),
            FormFocus::Tick(_) | FormFocus::KeepBases | FormFocus::Another => None,
        }
    }

    /// How many more bytes the focused text takes.
    pub(super) fn remaining_bytes(&self) -> usize {
        let limit = if self.focus == FormFocus::Folder {
            FOLDER_BYTES
        } else {
            REFERENCE_BYTES
        };
        limit.saturating_sub(self.field().map_or(0, |field| field.text().len()))
    }

    /// Turns the repository's box over; the last one ticked stays so.
    fn tick(&mut self, place: usize) -> bool {
        let ticked = self.choices.iter().filter(|choice| choice.ticked).count();
        match self.choices.get_mut(place) {
            Some(choice) if !choice.present && (!choice.ticked || ticked > 1) => {
                choice.ticked = !choice.ticked;
                self.reticked = true;
                true
            }
            _ => false,
        }
    }

    /// A turn of the wheel over the repositories: the line before or after, with the keys where
    /// they are on one of these lines.
    pub(super) fn scroll(&mut self, up: bool) -> bool {
        let next = if up {
            self.line.checked_sub(1)
        } else {
            Some(self.line + 1)
        };
        let Some(next) = next.filter(|next| *next < self.choices.len()) else {
            return false;
        };
        match self.focus {
            FormFocus::Tick(_) | FormFocus::Base(_) if self.listed() => self
                .beside(!up, false)
                .filter(|line| matches!(line, FormFocus::Tick(_) | FormFocus::Base(_)))
                .is_some_and(|line| self.focus_on(line)),
            _ => {
                self.line = next;
                true
            }
        }
    }

    /// Opens the field in which the person names the folder of another repository.
    fn look_up(&mut self) -> bool {
        if self.lookup.is_none() {
            self.lookup = Some(Lookup {
                folder: LineEditor::new(String::new(), LengthLimit::Bytes(FOLDER_BYTES)),
                state: LookupState::Typing,
            });
        }
        self.focus_on(FormFocus::Folder)
    }

    /// Gives up the field with the keys where it opened inside the form: the folder's goes away
    /// again, and a listed repository's base is what it was. False where the keys are in neither.
    pub(super) fn leave_field(&mut self) -> bool {
        let back = match self.focus {
            FormFocus::Folder => {
                self.lookup = None;
                FormFocus::Another
            }
            FormFocus::Base(place) if self.listed() => {
                if let Some((choice, before)) = self.choices.get_mut(place).zip(self.before.take())
                {
                    choice.base = before;
                }
                FormFocus::Tick(place)
            }
            _ => return false,
        };
        self.fault = false;
        self.focus_on(back)
    }

    /// `boxed` says whether the form shows the box that keeps the bases, which takes the keys and
    /// presses only then.
    pub(super) fn edit(
        &mut self,
        edit: WorktreeEdit<'_>,
        boxed: bool,
    ) -> Result<bool, WorktreeNotice> {
        match edit {
            WorktreeEdit::Completeness(complete) => {
                self.complete = complete;
                return Ok(false);
            }
            WorktreeEdit::Fault => {
                self.fault = true;
                return Err(WorktreeNotice::InvalidInput);
            }
            _ => {}
        }
        if self.focus == FormFocus::KeepBases && !boxed {
            self.focus = self.unboxed();
        }
        let enters = matches!(
            edit,
            WorktreeEdit::Append(_)
                | WorktreeEdit::Paste(_)
                | WorktreeEdit::Backspace
                | WorktreeEdit::Delete
                | WorktreeEdit::Line(_)
                | WorktreeEdit::Choose(_)
        );
        let changed = match edit {
            WorktreeEdit::NextField => {
                let next = self.next(boxed);
                self.focus_on(next)
            }
            WorktreeEdit::Previous => self
                .beside(false, boxed)
                .is_some_and(|focus| self.focus_on(focus)),
            WorktreeEdit::Next => self
                .beside(true, boxed)
                .is_some_and(|focus| self.focus_on(focus)),
            WorktreeEdit::Field(NAME_FIELD) if self.adds.is_none() => {
                self.focus_on(FormFocus::Name)
            }
            WorktreeEdit::Field(ANOTHER_FIELD) => self.look_up(),
            WorktreeEdit::Field(field) => match field.checked_sub(FIRST_BASE_FIELD) {
                Some(place) if self.takes_base(place) => self.focus_on(FormFocus::Base(place)),
                _ => false,
            },
            WorktreeEdit::Choose(place) if place < self.choices.len() => self.press_tick(place),
            WorktreeEdit::Choose(_) => {
                self.keeps_bases ^= boxed;
                boxed
            }
            WorktreeEdit::Right if matches!(self.focus, FormFocus::Tick(_)) => {
                let FormFocus::Tick(place) = self.focus else {
                    return Ok(false);
                };
                self.takes_base(place) && self.focus_on(FormFocus::Base(place))
            }
            // A control takes Space and no other text.
            WorktreeEdit::Append(text) if self.field().is_none() => match self.focus {
                _ if text != " " => false,
                FormFocus::Tick(place) => self.tick(place),
                FormFocus::KeepBases => {
                    self.keeps_bases ^= true;
                    true
                }
                _ => self.look_up(),
            },
            WorktreeEdit::Left
                if self.listed()
                    && matches!(self.focus, FormFocus::Base(_))
                    && self.field().is_some_and(|field| field.cursor() == 0) =>
            {
                let line = self.line;
                self.focus_on(FormFocus::Tick(line))
            }
            edit => self.edit_text(edit)?,
        };
        if changed {
            self.fault = false;
            if enters {
                self.refused = None;
            }
        }
        Ok(changed)
    }

    /// Where the keys are once the box that held them is gone.
    fn unboxed(&self) -> FormFocus {
        if self.listed() {
            self.another()
        } else if self.takes_base(0) {
            FormFocus::Base(0)
        } else {
            FormFocus::Name
        }
    }

    fn press_tick(&mut self, place: usize) -> bool {
        if !self.offered().any(|offered| offered == place) {
            return false;
        }
        let moved = self.focus_on(FormFocus::Tick(place));
        self.tick(place) || moved
    }

    fn edit_text(&mut self, edit: WorktreeEdit<'_>) -> Result<bool, WorktreeNotice> {
        let folder = self.focus == FormFocus::Folder;
        let moves = matches!(
            edit,
            WorktreeEdit::Left | WorktreeEdit::Right | WorktreeEdit::Home | WorktreeEdit::End
        );
        let Some(field) = self.field_mut() else {
            return Ok(false);
        };
        let changed = match edit {
            WorktreeEdit::Append(text) | WorktreeEdit::Paste(text) => {
                if text.chars().any(char::is_control) {
                    if let Some(lookup) = self.lookup.as_mut().filter(|_| folder) {
                        lookup.state = LookupState::Refused(WorktreeFolderRefusal::Invalid);
                        return Ok(true);
                    }
                    self.fault = true;
                    return Err(WorktreeNotice::InvalidInput);
                }
                field.insert(text).map(|()| true)
            }
            WorktreeEdit::Backspace => Ok(field.backspace()),
            WorktreeEdit::Left => Ok(field.left()),
            WorktreeEdit::Right => Ok(field.right()),
            WorktreeEdit::Home => Ok(field.home()),
            WorktreeEdit::End => Ok(field.end()),
            WorktreeEdit::Delete => Ok(field.delete()),
            WorktreeEdit::Line(key) => field.apply(key),
            _ => Ok(false),
        };
        match changed {
            Ok(changed) => {
                // Another folder ends the read of the last one and what it said.
                if changed
                    && folder
                    && !moves
                    && let Some(lookup) = &mut self.lookup
                {
                    lookup.state = LookupState::Typing;
                }
                Ok(changed)
            }
            Err(_) if folder => {
                if let Some(lookup) = &mut self.lookup {
                    lookup.state = LookupState::Refused(WorktreeFolderRefusal::TooLong);
                }
                Ok(true)
            }
            Err(_) => Err(WorktreeNotice::InputLimit),
        }
    }

    /// What the control with the keys does in place of submitting: in the folder's field both
    /// `Enter` and the primary button look for the repositories, and on the link `enter` asks for
    /// that folder. False everywhere else.
    pub(super) fn activate(&mut self, folders: &TypedFolders, enter: bool) -> bool {
        match self.focus {
            FormFocus::Another if enter => self.look_up(),
            FormFocus::Folder => {
                let Some(lookup) = &mut self.lookup else {
                    return false;
                };
                if matches!(lookup.state, LookupState::Reading(_)) {
                    return true;
                }
                lookup.state = match folders.directory(lookup.folder.text()) {
                    Some(folder) if !lookup.folder.text().trim().is_empty() => {
                        LookupState::Reading(folder)
                    }
                    _ => LookupState::Refused(WorktreeFolderRefusal::Invalid),
                };
                true
            }
            _ => false,
        }
    }

    /// The folder whose repositories the form waits for.
    pub(super) fn folder_wanted(&self) -> Option<&WorkbenchDirectoryPath> {
        match &self.lookup.as_ref()?.state {
            LookupState::Reading(folder) => Some(folder),
            _ => None,
        }
    }

    /// What the Server found in `folder`; `None` when it did not say. Its repository then takes
    /// part, and of several the person says which. False for a folder they no longer wait for.
    pub(super) fn settle_folder(
        &mut self,
        folder: &WorkbenchDirectoryPath,
        found: Option<Vec<SurveyedRepository>>,
    ) -> bool {
        let Some(lookup) = self
            .lookup
            .as_mut()
            .filter(|lookup| lookup.state == LookupState::Reading(folder.clone()))
        else {
            return false;
        };
        match found {
            Some(found) if !found.is_empty() => {
                self.lookup = None;
                let places = self.survey.add(found);
                self.choices
                    .resize(self.survey.repositories().len(), Choice::new(false, false));
                if let [only] = places.as_slice() {
                    self.choices[*only].ticked = true;
                }
                let first = places
                    .into_iter()
                    .find(|place| !self.choices[*place].present);
                self.focus_on(first.map_or(FormFocus::Another, FormFocus::Tick));
            }
            Some(_) => {
                lookup.state =
                    LookupState::Refused(WorktreeFolderRefusal::Empty(folder.as_str().to_owned()));
            }
            None => lookup.state = LookupState::Refused(WorktreeFolderRefusal::Unread),
        }
        true
    }

    /// The first control whose value keeps the form from being submitted.
    pub(super) fn first_invalid(&self) -> Option<FormFocus> {
        if self.adds.is_none() && self.branch().is_none() {
            return Some(FormFocus::Name);
        }
        if let Some((place, _)) = self.elsewhere() {
            if self.adds.is_some() {
                return Some(FormFocus::Tick(place));
            }
            if self.agent.is_some() {
                return Some(FormFocus::Name);
            }
        }
        let base = (0..self.choices.len()).find(|place| {
            let base = self.choices[*place].base.text();
            self.takes_base(*place) && !base.is_empty() && WorktreeReference::parse(base).is_err()
        });
        if let Some(place) = base {
            return Some(FormFocus::Base(place));
        }
        let adds_none = self.adds.is_some()
            && !self
                .choices
                .iter()
                .any(|choice| choice.ticked && !choice.present);
        adds_none.then(|| {
            self.offered()
                .next()
                .map_or(FormFocus::Another, FormFocus::Tick)
        })
    }

    /// The field or box that [`Self::first_invalid`] named takes the keys.
    pub(super) fn correct(&mut self) -> bool {
        self.first_invalid()
            .is_some_and(|control| self.focus_on(control))
    }

    /// What submitting does, where the new Workspace's first terminal starts as large as the one
    /// in `origin`. `destination` gives the folder of a single worktree from its repository's main
    /// checkout and its branch: none where the Server places it, and no answer where it cannot be
    /// named.
    pub(super) fn submission(
        &self,
        origin: &Origin,
        destination: impl Fn(&WorkbenchDirectoryPath, &str) -> Option<Option<WorkbenchDirectoryPath>>,
    ) -> Option<Submission> {
        if !self.complete || self.fault || self.first_invalid().is_some() {
            return None;
        }
        let geometry = geometry(origin)?;
        let branch = self.branch()?;
        let taking_part = self.taking_part();
        // One that is on disk already opens as its row of the list does.
        if let Some(row) = self.on_disk() {
            return Some(match &row.opens {
                Opens::Workspace(workspace) => Submission::Enter(workspace.clone()),
                _ => Submission::Start(
                    Box::new(self.survey.opening(&row, geometry)?),
                    WorktreeWork::Opening,
                ),
            });
        }
        if let Some((_, checkout)) = self.elsewhere() {
            return Some(match checkout.workspaces.first() {
                Some(there) => Submission::Enter(there.workspace_id.clone()),
                None => Submission::Start(
                    Box::new(self.survey.open(&checkout.path, geometry)),
                    WorktreeWork::Opening,
                ),
            });
        }
        let repositories = taking_part
            .iter()
            .map(|place| (*place, self.changed_base(*place)))
            .collect();
        let together = self.adds.is_some() || self.survey.shares_folder();
        let folder = match &self.adds {
            Some(adds) => Some(adds.folder.clone()),
            None if together => self.shared_folder(),
            None => {
                let repository = self.survey.repositories().get(*taking_part.first()?)?;
                destination(&repository.root, branch.as_str())?
            }
        };
        let making = Making {
            branch,
            repositories,
            folder,
            agent: self.agent,
        };
        // Worktrees that join others of the branch open with them.
        let joins = self.adds.is_none()
            && taking_part
                .iter()
                .any(|place| self.checkout(*place).is_some());
        Some(Submission::Start(
            Box::new(self.survey.create(making, together, geometry)?),
            if joins {
                WorktreeWork::Opening
            } else {
                WorktreeWork::Creating
            },
        ))
    }

    /// The base the person gave the repository in `place`, where the branch starts there.
    pub(super) fn changed_base(&self, place: usize) -> Option<WorktreeReference> {
        let base = self.choices.get(place)?.base.text();
        (self.takes_base(place) && !base.is_empty())
            .then(|| WorktreeReference::parse(base).ok())
            .flatten()
    }

    /// The places of the repositories that take part.
    pub(super) fn taking_part(&self) -> Vec<usize> {
        (0..self.choices.len())
            .filter(|place| self.choices[*place].ticked)
            .collect()
    }

    /// The list's row for the named branch, where it is on disk or open for just the repositories
    /// that take part.
    pub(super) fn on_disk(&self) -> Option<ExistingBranch> {
        let branch = self.branch().filter(|_| self.adds.is_none())?;
        let taking_part = self.taking_part();
        let survey = self.survey.only(&taking_part);
        let mut rows = survey
            .branches()
            .into_iter()
            .filter(|row| row.branch.as_ref() == Some(&branch));
        let row = rows.next().filter(|_| rows.next().is_none())?;
        let whole = taking_part.len() < 2 || row.repositories.len() == taking_part.len();
        (whole && !matches!(row.opens, Opens::Worktrees { .. })).then_some(row)
    }

    /// The folder that holds worktrees of the named branch already, which the missing ones join.
    pub(super) fn shared_folder(&self) -> Option<WorkbenchDirectoryPath> {
        if let Some(adds) = &self.adds {
            return Some(adds.folder.clone());
        }
        self.taking_part()
            .into_iter()
            .filter_map(|place| self.checkout(place))
            .find_map(|checkout| {
                workspace_worktrees(self.survey.repositories(), &checkout.path)?.folder
            })
    }

    /// The folder that has worktrees of the named branch already: the one that several share, or
    /// the checkout that opens as it is.
    pub(super) fn standing_folder(&self) -> Option<WorkbenchDirectoryPath> {
        if self.adds.is_none()
            && let Some((_, checkout)) = self.elsewhere()
        {
            return Some(checkout.path.clone());
        }
        self.shared_folder().or_else(|| {
            let taking_part = self.taking_part();
            let [only] = taking_part.as_slice() else {
                return None;
            };
            Some(self.checkout(*only)?.path.clone())
        })
    }

    /// The branch's name as it is typed, with a dash for each gap as a branch has no spaces, or
    /// what a blank one takes.
    pub(super) fn branch_text(&self) -> Cow<'_, str> {
        let name = self.name.text();
        match &self.adds {
            Some(adds) => adds.branch.as_str().into(),
            None if name.trim().is_empty() => self.proposal.as_str().into(),
            None if name.contains(char::is_whitespace) => {
                name.split_whitespace().collect::<Vec<_>>().join("-").into()
            }
            None => name.into(),
        }
    }

    /// The repositories that take part, for the next form over the same group; none where there
    /// was nothing to choose.
    pub(super) fn ticked(&self) -> Option<TickedGroup> {
        (self.adds.is_none() && self.listed()).then(|| {
            TickedGroup(
                self.taking_part()
                    .into_iter()
                    .map(|place| self.survey.repositories()[place].common_directory.clone())
                    .collect(),
            )
        })
    }

    /// What the form shows.
    pub(super) fn view(&self, notice: WorktreeNotice) -> FormView<'_> {
        FormView { form: self, notice }
    }
}

/// The form as its dialog shows it.
#[derive(Clone, Copy)]
pub(crate) struct FormView<'a> {
    form: &'a Form,
    notice: WorktreeNotice,
}

/// One repository's line.
pub(crate) struct RepositoryLine<'a> {
    pub(crate) name: &'a str,
    pub(crate) ticked: bool,
    /// The Workspace has it already, so its box says so and takes no press.
    pub(crate) present: bool,
    /// It has the branch already, which stands in place of its base.
    pub(crate) has_branch: bool,
    /// Where the branch starts there: what the person typed, else what the Server takes.
    pub(crate) typed: &'a str,
    pub(crate) base: &'a str,
}

impl<'a> FormView<'a> {
    /// What holds the keys, in a form that shows the box which keeps the bases where `boxed`.
    pub(crate) fn focus(&self, boxed: bool) -> FormFocus {
        match self.form.focus {
            FormFocus::KeepBases if !boxed => self.form.unboxed(),
            focus => focus,
        }
    }

    /// The visible part of the text of the control `focus`, in a field of `cells`.
    pub(crate) fn window(&self, focus: FormFocus, cells: usize) -> Option<FieldWindow<'a>> {
        field_window(self.form.text_of(focus)?, cells)
    }

    /// Whether the form gives a Workspace one more repository, rather than making a branch.
    pub(crate) fn adds(&self) -> bool {
        self.form.adds.is_some()
    }

    pub(crate) fn listed(&self) -> bool {
        self.form.listed()
    }

    /// Whether the form offers Another Repository….
    pub(crate) fn takes_another(&self) -> bool {
        self.form.survey.sets()
    }

    pub(crate) fn name(&self) -> &'a str {
        self.form.name.text()
    }

    /// The name that a blank one takes.
    pub(crate) fn proposal(&self) -> &'a str {
        &self.form.proposal
    }

    /// The branch that a typed name with spaces in it stands for.
    pub(crate) fn becomes(&self) -> Option<Cow<'a, str>> {
        let branch = self.form.branch_text();
        (branch != self.form.name.text()
            && !self.form.name.text().trim().is_empty()
            && WorktreeReference::parse(&branch).is_ok())
        .then_some(branch)
    }

    /// Nothing new is made: every repository that takes part has the branch.
    pub(crate) fn exists(&self) -> bool {
        self.form.exists()
    }

    /// The branch that submitting makes or opens, as it is typed.
    pub(crate) fn branch(&self) -> Cow<'a, str> {
        self.form.branch_text()
    }

    /// Where the branch is checked out away from the worktrees that it is wanted beside.
    pub(crate) fn elsewhere(&self) -> Option<&'a WorkbenchDirectoryPath> {
        self.form.elsewhere().map(|(_, checkout)| &checkout.path)
    }

    /// Whether that keeps the form from being submitted, rather than being where it goes.
    pub(crate) fn elsewhere_blocks(&self) -> bool {
        self.form.adds.is_some() || self.form.agent.is_some()
    }

    /// Whether submitting opens what exists, rather than making something.
    pub(crate) fn opens(&self) -> bool {
        self.exists() || (!self.elsewhere_blocks() && self.elsewhere().is_some())
    }

    /// What the primary button does.
    pub(crate) fn submits(&self) -> WorktreeSubmit {
        if self.adds() {
            WorktreeSubmit::Add
        } else if self.opens() {
            WorktreeSubmit::Open
        } else {
            WorktreeSubmit::Create
        }
    }

    /// Whether closing the form loses nothing that the person entered.
    pub(crate) fn untouched(&self) -> bool {
        let form = self.form;
        form.name.text().is_empty()
            && form.lookup.is_none()
            && !form.reticked
            && form
                .choices
                .iter()
                .all(|choice| choice.base.text().is_empty())
    }

    /// The repository that a list too short for all of them keeps in sight.
    pub(crate) fn line(&self) -> usize {
        self.form.line
    }

    pub(crate) fn repositories(&self) -> impl Iterator<Item = RepositoryLine<'a>> + use<'a> {
        let form = self.form;
        form.survey
            .repositories()
            .iter()
            .zip(&form.choices)
            .enumerate()
            .map(move |(place, (repository, choice))| RepositoryLine {
                name: &repository.name,
                ticked: choice.ticked,
                present: choice.present,
                has_branch: !choice.present && form.has_branch(place),
                typed: choice.base.text(),
                base: repository.base.as_str(),
            })
    }

    /// Whether the typed bases are to become defaults.
    pub(crate) fn keeps_bases(&self) -> bool {
        self.form.keeps_bases
    }

    /// The folder typed for another repository, while the form asks for one, and why it adds none.
    pub(crate) fn lookup(&self) -> Option<(&'a str, Option<&'a WorktreeFolderRefusal>)> {
        let lookup = self.form.lookup.as_ref()?;
        let refusal = match &lookup.state {
            LookupState::Refused(refusal) => Some(refusal),
            LookupState::Typing | LookupState::Reading(_) => None,
        };
        Some((lookup.folder.text(), refusal))
    }

    /// The Server is reading the folder.
    pub(crate) fn looking(&self) -> bool {
        self.form.folder_wanted().is_some()
    }

    /// The error of the name, or of a repository's base, shown as soon as an edit makes the value
    /// invalid. A refused insertion reports the focused field until that field changes.
    pub(crate) fn field_error(&self, field: FormFocus) -> Option<WorktreeFieldError> {
        let form = self.form;
        if form.focus == field {
            match self.notice {
                WorktreeNotice::InputLimit => return Some(WorktreeFieldError::TooLong),
                WorktreeNotice::InvalidInput if form.fault => {
                    return Some(WorktreeFieldError::Invalid);
                }
                _ => {}
            }
        }
        let text = match field {
            FormFocus::Name => form.branch_text(),
            FormFocus::Base(place) if form.takes_base(place) => {
                form.choices[place].base.text().into()
            }
            _ => Cow::default(),
        };
        (!text.is_empty() && WorktreeReference::parse(&text).is_err())
            .then_some(WorktreeFieldError::Invalid)
    }

    /// Whether Enter submits now.
    pub(crate) fn submittable(&self) -> bool {
        self.form.first_invalid().is_none()
    }

    /// What the Server said against the last submission.
    pub(crate) fn refused(&self) -> Option<(&'a WorktreeOperationFailure, WorktreeAttempt<'a>)> {
        let refused = self.form.refused.as_ref()?;
        let attempt = WorktreeAttempt {
            branch: None,
            repository: refused.repository.as_deref(),
            opening: refused.opening,
        };
        Some((&refused.reason, attempt))
    }
}

fn holds(repository: &SurveyedRepository, branch: &WorktreeReference) -> bool {
    repository
        .branches
        .iter()
        .any(|known| known.name == *branch)
        || repository
            .checkouts
            .iter()
            .any(|checkout| checkout.branch.as_ref() == Some(branch))
}

/// `name`, or the first of its numbered ones that no repository has in either case, as a branch is
/// a file in some of them.
fn free_name(name: &str, repositories: &[SurveyedRepository]) -> String {
    let taken = |candidate: &str| {
        let same = |known: &WorktreeReference| known.as_str().eq_ignore_ascii_case(candidate);
        repositories.iter().any(|repository| {
            repository.branches.iter().any(|known| same(&known.name))
                || repository
                    .checkouts
                    .iter()
                    .any(|checkout| checkout.branch.as_ref().is_some_and(same))
        })
    };
    if !taken(name) {
        return name.to_owned();
    }
    (2_u32..)
        .map(|number| format!("{name}-{number}"))
        .find(|candidate| !taken(candidate))
        .unwrap_or_else(|| name.to_owned())
}

/// The size the first terminal of a new Workspace starts with.
pub(super) fn geometry(origin: &Origin) -> Option<WorkbenchTerminalGeometry> {
    let geometry = origin.geometry;
    WorkbenchTerminalGeometry::new(
        geometry.columns(),
        geometry.rows(),
        geometry.cell_pixel_width(),
        geometry.cell_pixel_height(),
    )
    .ok()
}

/// How many groups of repositories this run of the Client remembers.
const REMEMBERED_GROUPS: usize = 16;

/// The repositories that took part in a submitted form, by the folders of their Git databases.
#[derive(Clone, Debug)]
pub(super) struct TickedGroup(Vec<WorkbenchDirectoryPath>);

impl TickedGroup {
    fn contains(&self, repository: &SurveyedRepository) -> bool {
        self.0.iter().any(|known| {
            same_directory_spelling(known.as_str(), repository.common_directory.as_str())
        })
    }
}

/// The repositories that took part in the last forms, the newest first.
#[derive(Default)]
pub(super) struct Ticked(Vec<TickedGroup>);

impl Ticked {
    /// The newest that holds a repository the person stands in.
    fn recall(&self, survey: &Survey) -> Option<&TickedGroup> {
        self.0.iter().find(|group| {
            survey
                .repositories()
                .iter()
                .any(|repository| repository.checkout.is_some() && group.contains(repository))
        })
    }

    pub(super) fn keep(&mut self, group: TickedGroup) {
        self.0.insert(0, group);
        self.0.truncate(REMEMBERED_GROUPS);
    }
}
