//! The pages Desktop windows show as their Peek, which no Workspace holds: each one's identity,
//! from the Session's one allocator, and what it shows. They live while the page host that
//! registered them stays attached; a page that opens under a Peek page's identity ends it, which is
//! how a Peek page enters the layout, with the title it showed. A Peek page moves to another
//! machine or profile as a page of the layout does, at a revision of its own. Their profiles count
//! as pages' do: a named profile a Peek page uses is in use, and a Temporary instance it uses is
//! live.

use std::collections::BTreeMap;

use orchbee_workbench_protocol::{
    MAXIMUM_PEEK_PAGES, MAXIMUM_REGISTERED_PAGES, PeekPage, WebContent, WebContentOpener,
    WebContentProfile, WebContentProfileChoice, WebContentTitle, WebContentUrl,
    WorkbenchBrowserProfileId, WorkbenchClientId, WorkbenchCommandOutcome, WorkbenchContentId,
    WorkbenchPlacement, WorkbenchTemporaryProfileId,
};

use super::{CommitPlan, PlanFailure, WorkbenchAuthority, allocate, browser_profiles, identity};

/// The Session's Peek pages by identity.
#[derive(Debug, Default)]
pub(super) struct PeekPages(BTreeMap<WorkbenchContentId, PeekPage>);

impl PeekPages {
    /// The profile of each Peek page.
    pub(super) fn profiles(&self) -> impl Iterator<Item = &WebContentProfile> {
        self.0.values().map(|peek| &peek.profile)
    }

    pub(super) fn contains(&self, content_id: &WorkbenchContentId) -> bool {
        self.0.contains_key(content_id)
    }

    /// The Peek page `content_id`.
    pub(super) fn get(&self, content_id: &WorkbenchContentId) -> Option<&PeekPage> {
        self.0.get(content_id)
    }

    /// The title the Peek page `content_id` shows.
    pub(super) fn title(&self, content_id: &WorkbenchContentId) -> Option<&WebContentTitle> {
        self.0.get(content_id).map(|peek| &peek.title)
    }

    pub(super) fn apply(&mut self, change: PeekChange) {
        match change {
            PeekChange::EnterLayout(content_id) => {
                self.0.remove(&content_id);
            }
            PeekChange::Replace(content_id, page) => {
                if let Some(peek) = self.0.get_mut(&content_id) {
                    *peek = page;
                }
            }
        }
    }
}

/// A change to the Session's Peek pages that a command commits.
#[derive(Debug)]
pub(super) enum PeekChange {
    /// A page of the layout opened under the Peek page's identity, so it is no Peek page now.
    EnterLayout(WorkbenchContentId),
    /// The Peek page runs on another machine or uses another profile.
    Replace(WorkbenchContentId, PeekPage),
}

/// Why a window's Peek page was not registered.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PeekRefusal {
    /// No named profile of the catalog, one being deleted, or no live Temporary instance.
    ProfileUnavailable,
    /// The Session holds as many pages, or as many Peek pages, as it may.
    ResourceLimit,
    /// The Session ended, or its identities ran out.
    Unavailable,
}

impl WorkbenchAuthority {
    /// Registers the Peek page a window of `client_id` opened at `url`, under the next identity,
    /// with the profile `choice` resolves to as a page's does: a new Temporary instance takes the
    /// identity below the page's.
    ///
    /// # Errors
    /// Returns why the page was not registered; nothing changes then.
    pub fn register_peek(
        &mut self,
        client_id: WorkbenchClientId,
        url: WebContentUrl,
        machine: WorkbenchPlacement,
        choice: &WebContentProfileChoice,
        opener: Option<WebContentOpener>,
    ) -> Result<(WorkbenchContentId, WebContentProfile), PeekRefusal> {
        if self.retired {
            return Err(PeekRefusal::Unavailable);
        }
        if self.peeks.0.len() >= MAXIMUM_PEEK_PAGES
            || self.web_pages().count() + self.peeks.0.len() >= MAXIMUM_REGISTERED_PAGES
        {
            return Err(PeekRefusal::ResourceLimit);
        }
        let chosen = browser_profiles::page_profile(self.snapshot(), self.peeks.profiles(), choice)
            .map_err(|_| PeekRefusal::ProfileUnavailable)?;
        let top = allocate(self.last_identity, 1 + u128::from(chosen.is_none()))
            .map_err(|_| PeekRefusal::Unavailable)?;
        let content_id =
            WorkbenchContentId::parse(&identity(top)).map_err(|_| PeekRefusal::Unavailable)?;
        let profile = match chosen {
            Some(profile) => profile,
            None => WebContentProfile::Temporary {
                temporary_id: WorkbenchTemporaryProfileId::parse(&identity(top - 1))
                    .map_err(|_| PeekRefusal::Unavailable)?,
            },
        };
        self.last_identity = top;
        self.peeks.0.insert(
            content_id.clone(),
            PeekPage {
                client_id,
                machine,
                opener,
                profile: profile.clone(),
                title: WebContentTitle::default(),
                url: Some(url),
            },
        );
        Ok((content_id, profile))
    }

    /// Records what the Peek page `content_id` shows now; an absent field stays. Answers whether
    /// it changed, none for an identity no Peek page holds.
    pub fn update_peek(
        &mut self,
        content_id: &WorkbenchContentId,
        url: Option<WebContentUrl>,
        title: Option<WebContentTitle>,
    ) -> Option<bool> {
        let peek = self.peeks.0.get_mut(content_id)?;
        let mut changed = false;
        if let Some(url) = url
            && peek.url.as_ref() != Some(&url)
        {
            peek.url = Some(url);
            changed = true;
        }
        if let Some(title) = title
            && peek.title != title
        {
            peek.title = title;
            changed = true;
        }
        Some(changed)
    }

    /// Ends the Peek page `content_id`; answers whether one ended.
    pub fn end_peek(&mut self, content_id: &WorkbenchContentId) -> bool {
        self.peeks.0.remove(content_id).is_some()
    }

    /// Ends every Peek page, once the page host that registered them left; answers whether any
    /// ended.
    pub fn end_peeks(&mut self) -> bool {
        let ended = !self.peeks.0.is_empty();
        self.peeks.0.clear();
        ended
    }

    /// The Session's Peek pages in identity order.
    pub fn peek_pages(&self) -> impl Iterator<Item = (&WorkbenchContentId, &PeekPage)> {
        self.peeks.0.iter()
    }

    /// Every page of the layout, in any Workspace.
    pub fn web_pages(&self) -> impl Iterator<Item = &WebContent> {
        browser_profiles::pages(self.snapshot())
    }

    /// The named profiles being deleted, whose logins the page host clears, in catalog order.
    pub fn deleting_profiles(&self) -> impl Iterator<Item = &WorkbenchBrowserProfileId> {
        browser_profiles::deleting(self.snapshot())
    }

    /// The last identity the Session's allocator gave out, which a Peek page advances without a
    /// commit, so a checkpoint keeps it and no identity is given out twice.
    #[must_use]
    pub const fn identity_mark(&self) -> u128 {
        self.last_identity
    }

    /// The plan that moves the Peek page `content_id` to `machine`, unchanged when it runs there.
    pub(super) fn peek_moved(
        &self,
        content_id: WorkbenchContentId,
        machine: &WorkbenchPlacement,
    ) -> Result<CommitPlan, PlanFailure> {
        match self.peeks.0.get(&content_id) {
            Some(peek) if &peek.machine != machine => {
                let mut next = peek.clone();
                next.machine = machine.clone();
                self.peek_changed(PeekChange::Replace(content_id, next), None)
            }
            _ => Ok(self.unchanged()),
        }
    }

    /// The plan that gives the Peek page `content_id` the profile `choice` names, a new Temporary
    /// instance taking the next identity; unchanged when it uses that profile.
    pub(super) fn peek_profiled(
        &self,
        content_id: WorkbenchContentId,
        choice: &WebContentProfileChoice,
    ) -> Result<CommitPlan, PlanFailure> {
        let Some(peek) = self.peeks.0.get(&content_id) else {
            return Ok(self.unchanged());
        };
        let (profile, last_identity) =
            match browser_profiles::page_profile(self.snapshot(), self.peeks.profiles(), choice)? {
                Some(profile) => (profile, None),
                None => {
                    let next = allocate(self.last_identity, 1)?;
                    let temporary_id = WorkbenchTemporaryProfileId::parse(&identity(next))
                        .map_err(|_| PlanFailure::Internal)?;
                    (WebContentProfile::Temporary { temporary_id }, Some(next))
                }
            };
        if peek.profile == profile {
            return Ok(self.unchanged());
        }
        let mut next = peek.clone();
        next.profile = profile;
        self.peek_changed(PeekChange::Replace(content_id, next), last_identity)
    }

    /// The plan that commits `change`, answered as a page's change. The layout stays as it is and
    /// takes the next revision all the same, so a replay of the command never finds the revision
    /// it named current again.
    fn peek_changed(
        &self,
        change: PeekChange,
        last_identity: Option<u128>,
    ) -> Result<CommitPlan, PlanFailure> {
        let revision = self.next_revision()?;
        let mut candidate = self.snapshot().clone();
        candidate.revision = revision;
        Ok(CommitPlan {
            projection: Some(self.prepare_projection(candidate)?),
            last_identity,
            catalog_next: None,
            peek: Some(change),
            outcome: WorkbenchCommandOutcome::WebContentUpdated { revision },
        })
    }
}

#[cfg(test)]
mod tests;
