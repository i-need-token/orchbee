//! Reads what is in reach of a Workspace for whoever waits for it: the form, a folder typed into
//! it, a text typed into the list of branches, an open menu, a removal that stopped partway, and the
//! offer of what a closed Workspace left. One read runs at a time, as a Server finds worktrees for
//! one request at a time, and its answer goes to everyone who asked about the same.
use super::{Coordinator, WorkbenchClientUi, WorktreeNotice};
use crate::session_capabilities::serves_worktree_sets;
use crate::workbench_client::worktree_port::Action;
use crate::workbench_port::PendingReply;
use crate::workbench_state::worktree_launch::Survey;
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProtocolVersion, RepositoriesFailure, RepositoriesOutcome, RepositoriesRequest,
    RepositoriesScope, SurveyedRepository, WorkbenchDirectoryPath, WorkbenchRequest,
    WorkbenchResponse, WorktreeReference, WorktreeSource,
};
use std::time::Duration;

/// How long a read waits for its reply; the Server reads for up to six seconds.
const REPLY: Duration = Duration::from_secs(8);

/// Where a read looks.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Place {
    /// What is in reach of the Workspace.
    Around,
    /// The repositories in a folder.
    Folder(WorkbenchDirectoryPath),
    /// What a Server without `worktree-sets` lists for an operation's source, where the focused
    /// Panel named it.
    Panel(WorktreeSource),
}

/// One thing that somebody waits for.
#[derive(Clone, Debug)]
pub(super) struct Wanted {
    source: AddressedWorktreeSource,
    place: Place,
    /// Only the branches whose names hold this text.
    like: Option<WorktreeReference>,
}

/// The read under way.
pub(super) struct Read {
    wanted: Wanted,
    carrier: Carrier,
}

enum Carrier {
    /// The Workbench connection, which an operation that runs never holds up.
    Port {
        sent: RepositoriesRequest,
        reply: Box<dyn PendingReply>,
        deadline: Instant,
    },
    /// The worktree lane, whose reply names nothing, as it runs one job at a time.
    Lane,
}

/// What a read brought.
enum Found {
    Repositories {
        group_name: Option<String>,
        repositories: Vec<SurveyedRepository>,
    },
    Listed(Box<Survey>),
    Refused(WorktreeNotice),
}

impl Coordinator {
    /// What the surfaces of this coordinator wait for.
    fn wanted(&self) -> Option<Wanted> {
        let sets = self.serves_sets();
        if let Some(reading) = self.launcher.survey_wanted() {
            return Some(Wanted {
                source: reading.addressed.clone(),
                place: match &reading.source {
                    Some(source) if !sets => Place::Panel(source.clone()),
                    _ => Place::Around,
                },
                like: None,
            });
        }
        self.launcher
            .folder_wanted()
            .map(|(source, folder)| Wanted {
                source: source.clone(),
                place: Place::Folder(folder.clone()),
                like: None,
            })
    }

    pub(in crate::workbench_client::ui) fn serves_sets(&self) -> bool {
        self.origin
            .as_ref()
            .is_some_and(|origin| serves_worktree_sets(origin.session_capabilities().as_ref()))
    }

    /// Asks over the Workbench connection.
    fn ask(&self, wanted: Wanted, now: Instant) -> Option<Read> {
        let origin = self.origin.as_ref()?;
        let sent = RepositoriesRequest {
            protocol_version: ProtocolVersion,
            request_id: origin.request_id().ok()?,
            session_id: wanted.source.cache.session_id().clone(),
            scope: match &wanted.place {
                Place::Folder(path) => RepositoriesScope::Directory { path: path.clone() },
                Place::Around | Place::Panel(_) => RepositoriesScope::Workspace {
                    workspace_id: wanted.source.workspace_id().clone(),
                },
            },
            branches_like: wanted.like.clone(),
            trust_repository: false,
        };
        let deadline = now + REPLY;
        let reply = origin
            .request(&WorkbenchRequest::Repositories(sent.clone()), deadline)
            .ok()?;
        Some(Read {
            wanted,
            carrier: Carrier::Port {
                sent,
                reply,
                deadline,
            },
        })
    }

    /// What the read over the Workbench connection brought, once it answered or ran out of time.
    fn answered(&self, now: Instant) -> Option<Found> {
        let Carrier::Port {
            sent,
            reply,
            deadline,
        } = &self.survey.as_ref()?.carrier
        else {
            return None;
        };
        let unavailable = Found::Refused(WorktreeNotice::ListingUnavailable);
        match reply.poll() {
            Some(Ok(WorkbenchResponse::Repositories(result))) if result.answers(sent) => {
                Some(match result.outcome {
                    RepositoriesOutcome::Found {
                        group_name,
                        repositories,
                        ..
                    } => Found::Repositories {
                        group_name,
                        repositories,
                    },
                    RepositoriesOutcome::Failed {
                        reason: RepositoriesFailure::NotFound | RepositoriesFailure::SourceChanged,
                    } => Found::Refused(WorktreeNotice::SourceChanged),
                    RepositoriesOutcome::Failed { .. } => unavailable,
                })
            }
            Some(_) => Some(unavailable),
            None => (now >= *deadline).then_some(unavailable),
        }
    }

    /// When a read over the Workbench connection runs out of time; the lane says itself when it is
    /// done.
    pub(super) fn survey_deadline(&self) -> Option<Instant> {
        match &self.survey.as_ref()?.carrier {
            Carrier::Port { deadline, .. } => Some(*deadline),
            Carrier::Lane => None,
        }
    }
}

impl WorkbenchClientUi {
    /// Settles the read under way once it answered, then begins the next one somebody waits for.
    pub(super) fn drive_surveys(&mut self) -> bool {
        let now = self.clock.now();
        let mut changed = false;
        if let Some(found) = self.worktrees.answered(now) {
            changed |= self.settle_survey(found);
        }
        if self.worktrees.survey.is_some() {
            return changed;
        }
        let Some(wanted) = self
            .worktrees
            .wanted()
            .or_else(|| self.wanted_by_menu(now))
            .or_else(|| {
                Some(Wanted {
                    source: self.worktrees.launcher.left_wanted()?.clone(),
                    place: Place::Around,
                    like: None,
                })
            })
            .or_else(|| {
                let (source, folder) = self.left_folder_wanted()?;
                Some(Wanted {
                    source: source.clone(),
                    place: Place::Folder(folder.clone()),
                    like: None,
                })
            })
        else {
            return changed;
        };
        if self.worktrees.serves_sets() {
            match self.worktrees.ask(wanted.clone(), now) {
                Some(read) => self.worktrees.survey = Some(read),
                None => {
                    self.deliver_survey(
                        &wanted,
                        Found::Refused(WorktreeNotice::ListingUnavailable),
                    );
                }
            }
            return true;
        }
        let source = match &wanted.place {
            Place::Around => None,
            Place::Panel(source) => Some(source.clone()),
            // Only a Server with `worktree-sets` reads a folder.
            Place::Folder(_) => {
                self.deliver_survey(&wanted, Found::Refused(WorktreeNotice::ListingUnavailable));
                return true;
            }
        };
        // An operation that runs on the lane goes first.
        if self.worktrees.ensure_lane()
            && self
                .worktrees
                .lane
                .as_ref()
                .is_some_and(|lane| !lane.idle())
        {
            return changed;
        }
        if self.issue_worktree(Action::Listing {
            addressed: Box::new(wanted.source.clone()),
            source,
        }) {
            self.worktrees.survey = Some(Read {
                wanted,
                carrier: Carrier::Lane,
            });
        } else {
            self.deliver_survey(&wanted, Found::Refused(WorktreeNotice::ListingUnavailable));
        }
        true
    }

    /// What the list of branches and the open menu wait for.
    fn wanted_by_menu(&self, now: Instant) -> Option<Wanted> {
        if let Some((source, text)) = self.menus.typed_wanted(now) {
            return Some(Wanted {
                source: source.clone(),
                place: Place::Around,
                like: Some(text.clone()),
            });
        }
        self.menus.survey_wanted().map(|source| Wanted {
            source: source.clone(),
            place: Place::Around,
            like: None,
        })
    }

    /// What the lane listed for the read it carries.
    pub(super) fn settle_listing(&mut self, result: Result<Box<Survey>, WorktreeNotice>) -> bool {
        self.settle_survey(match result {
            Ok(survey) => Found::Listed(survey),
            Err(notice) => Found::Refused(notice),
        })
    }

    /// The lane ended, and with it the read that it carried.
    pub(super) fn lose_listing(&mut self) -> bool {
        matches!(
            &self.worktrees.survey,
            Some(Read {
                carrier: Carrier::Lane,
                ..
            })
        ) && self.settle_survey(Found::Refused(WorktreeNotice::ListingUnavailable))
    }

    fn settle_survey(&mut self, found: Found) -> bool {
        let Some(read) = self.worktrees.survey.take() else {
            return false;
        };
        self.deliver_survey(&read.wanted, found)
    }

    fn deliver_survey(&mut self, wanted: &Wanted, found: Found) -> bool {
        let Wanted {
            source,
            place,
            like,
        } = wanted;
        if let Place::Folder(folder) = place {
            let found = match found {
                Found::Repositories { repositories, .. } => Some(repositories),
                Found::Listed(_) | Found::Refused(_) => None,
            };
            let offered = self.settle_left_folder(folder, found.as_deref());
            return self.worktrees.launcher.settle_folder(folder, found) | offered;
        }
        let result = match found {
            Found::Repositories {
                group_name,
                repositories,
            } => Survey::found(source.clone(), group_name, repositories)
                .ok_or(WorktreeNotice::NotRepository),
            Found::Listed(survey) => Ok(*survey),
            Found::Refused(notice) => Err(notice),
        };
        if let Some(text) = like {
            return self.settle_typed_branches(source, text, result);
        }
        if *place == Place::Around {
            let mut changed = self.settle_sidebar_survey(source, &result);
            changed |= self
                .worktrees
                .launcher
                .settle_left(source, result.as_ref().ok());
            // What an older Server listed around the Workspace is not about the Panel's folder.
            let about_panel = self
                .worktrees
                .launcher
                .survey_wanted()
                .is_some_and(|reading| reading.source.is_some());
            if about_panel && !self.worktrees.serves_sets() {
                return changed;
            }
            return self.worktrees.launcher.surveyed(source, result) | changed;
        }
        self.worktrees.launcher.surveyed(source, result)
    }
}
