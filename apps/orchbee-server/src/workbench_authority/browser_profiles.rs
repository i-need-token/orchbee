//! The Session's catalog of named browser profiles: the profile a page takes, creating one, and
//! deleting one in two steps, since the page host clears its logins on every machine before it
//! leaves the catalog. A profile's standing and the events that change it are explicit, so every
//! order of requests has one answer and no page ever loses its profile. A Peek page counts as a
//! page of the layout does.

use orchbee_workbench_protocol::{
    BrowserProfile, BrowserProfileName, MAXIMUM_BROWSER_PROFILES, Snapshot, WebContent,
    WebContentProfile, WebContentProfileChoice, WorkbenchBrowserProfileId,
    WorkbenchRejectionReason,
};

use super::{PlanFailure, allocate, identity};

/// Where a named profile stands in the catalog.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Standing {
    /// The catalog does not list it.
    Absent,
    /// Listed: a page may take it.
    Listed,
    /// Listed as `deleting`: no page takes it while the page host clears its logins.
    Deleting,
}

/// A request that changes a profile's standing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Event {
    /// `browser-profile.delete`.
    Delete,
    /// `browser-profile.delete-complete`, which the page host sends once every machine's logins
    /// are cleared.
    DeleteComplete,
}

/// What an event does to a profile.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Step {
    /// It becomes `deleting`.
    MarkDeleting,
    /// It leaves the catalog.
    Remove,
    /// It is already deleting: nothing changes, and the page host is asked to clear its logins
    /// again.
    AskAgain,
}

/// The answer to `event` for a profile at `standing` that a page uses when `in_use`. A profile in
/// use is neither marked nor removed; completion comes only after a delete.
pub(super) const fn step(
    standing: Standing,
    event: Event,
    in_use: bool,
) -> Result<Step, WorkbenchRejectionReason> {
    match (standing, event) {
        (Standing::Absent, _) | (Standing::Listed, Event::DeleteComplete) => {
            Err(WorkbenchRejectionReason::ProfileUnavailable)
        }
        (Standing::Deleting, Event::Delete) => Ok(Step::AskAgain),
        (Standing::Listed, Event::Delete) | (Standing::Deleting, Event::DeleteComplete)
            if in_use =>
        {
            Err(WorkbenchRejectionReason::ProfileInUse)
        }
        (Standing::Listed, Event::Delete) => Ok(Step::MarkDeleting),
        (Standing::Deleting, Event::DeleteComplete) => Ok(Step::Remove),
    }
}

/// Applies `event` to the profile `profile_id` of `candidate`, whose Peek pages use `peeks`.
pub(super) fn change<'a>(
    candidate: &mut Snapshot,
    peeks: impl IntoIterator<Item = &'a WebContentProfile>,
    profile_id: &WorkbenchBrowserProfileId,
    event: Event,
) -> Result<Step, PlanFailure> {
    let step = step(
        standing(candidate, profile_id),
        event,
        in_use(candidate, peeks, profile_id),
    )
    .map_err(PlanFailure::Rejected)?;
    let profiles = &mut candidate.navigation.browser_profiles;
    match step {
        Step::MarkDeleting => {
            profiles
                .iter_mut()
                .find(|profile| &profile.profile_id == profile_id)
                .ok_or(PlanFailure::Internal)?
                .deleting = true;
        }
        Step::Remove => profiles.retain(|profile| &profile.profile_id != profile_id),
        Step::AskAgain => {}
    }
    Ok(step)
}

/// Adds a profile named `name` to `candidate`'s catalog, under the identity after
/// `last_identity`. A name the catalog holds in any case, a deleting profile's included, is
/// `profile-name-taken`.
pub(super) fn create(
    candidate: &mut Snapshot,
    last_identity: &mut u128,
    name: &BrowserProfileName,
) -> Result<WorkbenchBrowserProfileId, PlanFailure> {
    let profiles = &mut candidate.navigation.browser_profiles;
    if profiles
        .iter()
        .any(|profile| profile.name.names(name.as_str()))
    {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ProfileNameTaken,
        ));
    }
    if profiles.len() >= MAXIMUM_BROWSER_PROFILES {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    let top = allocate(*last_identity, 1)?;
    let profile_id =
        WorkbenchBrowserProfileId::parse(&identity(top)).map_err(|_| PlanFailure::Internal)?;
    let index = profiles.partition_point(|profile| profile.profile_id < profile_id);
    profiles.insert(
        index,
        BrowserProfile {
            deleting: false,
            name: name.clone(),
            profile_id: profile_id.clone(),
        },
    );
    *last_identity = top;
    Ok(profile_id)
}

/// The profile a new or moved page takes for `choice`, none for a new Temporary instance. A named
/// profile the catalog does not list or is deleting, or a Temporary instance no page of `snapshot`
/// uses and no Peek page, whose profiles are `peeks`, is `profile-unavailable`.
pub(super) fn page_profile<'a>(
    snapshot: &Snapshot,
    peeks: impl IntoIterator<Item = &'a WebContentProfile>,
    choice: &WebContentProfileChoice,
) -> Result<Option<WebContentProfile>, PlanFailure> {
    let profile = match choice {
        WebContentProfileChoice::Default {} => WebContentProfile::Default {},
        WebContentProfileChoice::Named { profile_id } => {
            if standing(snapshot, profile_id) != Standing::Listed {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ProfileUnavailable,
                ));
            }
            WebContentProfile::Named {
                profile_id: profile_id.clone(),
            }
        }
        WebContentProfileChoice::Temporary { temporary_id: None } => return Ok(None),
        WebContentProfileChoice::Temporary {
            temporary_id: Some(temporary_id),
        } => {
            let profile = WebContentProfile::Temporary {
                temporary_id: temporary_id.clone(),
            };
            if !pages(snapshot).any(|page| page.profile == profile)
                && !peeks.into_iter().any(|used| *used == profile)
            {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ProfileUnavailable,
                ));
            }
            profile
        }
    };
    Ok(Some(profile))
}

/// How `profile_id` stands in `snapshot`'s catalog.
fn standing(snapshot: &Snapshot, profile_id: &WorkbenchBrowserProfileId) -> Standing {
    snapshot
        .navigation
        .browser_profiles
        .iter()
        .find(|profile| &profile.profile_id == profile_id)
        .map_or(Standing::Absent, |profile| {
            if profile.deleting {
                Standing::Deleting
            } else {
                Standing::Listed
            }
        })
}

/// Whether a page of `snapshot`, in any Workspace, or a Peek page, whose profiles are `peeks`, uses
/// the named profile `profile_id`.
fn in_use<'a>(
    snapshot: &Snapshot,
    peeks: impl IntoIterator<Item = &'a WebContentProfile>,
    profile_id: &WorkbenchBrowserProfileId,
) -> bool {
    let named = |profile: &WebContentProfile| matches!(profile, WebContentProfile::Named { profile_id: used } if used == profile_id);
    pages(snapshot).any(|page| named(&page.profile)) || peeks.into_iter().any(named)
}

/// The named profiles of `snapshot`'s catalog being deleted, in catalog order.
pub(super) fn deleting(snapshot: &Snapshot) -> impl Iterator<Item = &WorkbenchBrowserProfileId> {
    snapshot
        .navigation
        .browser_profiles
        .iter()
        .filter(|profile| profile.deleting)
        .map(|profile| &profile.profile_id)
}

/// Every page of `snapshot`'s layout.
pub(super) fn pages(snapshot: &Snapshot) -> impl Iterator<Item = &WebContent> {
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .filter_map(|panel| panel.content.web())
}

#[cfg(test)]
mod tests;
