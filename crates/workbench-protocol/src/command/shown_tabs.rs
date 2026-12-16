//! The Tab each Area of Tabs of the Workspace one Client's view shows.
use crate::{ContractError, WorkbenchTabId};
use serde::{Deserialize, Deserializer, Serialize, de};
use std::collections::HashSet;

/// The most shown Tabs one view names, so that a list of the most views stays within one result.
pub const MAXIMUM_SHOWN_TABS: usize = 16;

/// A nonempty, bounded, duplicate-free list of the Tabs one Client shows of its shown Workspace,
/// one for each Area of Tabs, docked or floating: the focused Area's first, then the others in
/// layout order. It never changes once checked, so it holds a boxed slice.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct ShownTabs(Box<[WorkbenchTabId]>);

impl ShownTabs {
    pub fn new(ids: Vec<WorkbenchTabId>) -> Result<Self, ContractError> {
        if ids.is_empty()
            || ids.len() > MAXIMUM_SHOWN_TABS
            || ids.iter().collect::<HashSet<_>>().len() != ids.len()
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(ids.into_boxed_slice()))
    }

    #[must_use]
    pub fn ids(&self) -> &[WorkbenchTabId] {
        &self.0
    }
}

impl<'de> Deserialize<'de> for ShownTabs {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::new(Vec::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}
