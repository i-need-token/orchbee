//! The file contents whose text one Client holds unsaved changes for, which its view names.
use crate::{ContractError, WorkbenchContentId};
use serde::{Deserialize, Deserializer, Serialize, de};
use std::collections::HashSet;

/// The most file contents one Client names as holding unsaved changes.
pub const MAXIMUM_UNSAVED_CONTENTS: usize = 256;

/// A nonempty, bounded, duplicate-free set of file contents whose text one Client holds unsaved
/// changes for, in the Client's order. It never changes once checked, so it holds a boxed slice,
/// which keeps a Synchronize action small.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct UnsavedContents(Box<[WorkbenchContentId]>);

impl UnsavedContents {
    pub fn new(ids: Vec<WorkbenchContentId>) -> Result<Self, ContractError> {
        if ids.is_empty()
            || ids.len() > MAXIMUM_UNSAVED_CONTENTS
            || ids.iter().collect::<HashSet<_>>().len() != ids.len()
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(ids.into_boxed_slice()))
    }

    #[must_use]
    pub fn ids(&self) -> &[WorkbenchContentId] {
        &self.0
    }
}

impl<'de> Deserialize<'de> for UnsavedContents {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::new(Vec::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}
