//! Writes and reads a survey as the bytes a Worker hands over in parts.

use super::{
    PayloadReader,
    worktree_job::{
        read_bool, read_optional, read_path, read_reference, write_field, write_optional,
    },
};
use crate::{
    MAXIMUM_SURVEYED_BRANCHES, MAXIMUM_SURVEYED_REPOSITORIES, MAXIMUM_WORKTREE_SURVEY_BYTES,
    ProtocolError, WorktreeSurvey, WorktreeSurveyBranch, WorktreeSurveyCheckout,
    WorktreeSurveyRepository,
};

impl WorktreeSurvey {
    /// The bytes a Worker hands over in parts.
    ///
    /// # Errors
    /// Refuses a survey over one of the bounds.
    pub fn encode(&self) -> Result<Vec<u8>, ProtocolError> {
        let count = |actual: usize, maximum: usize| {
            u16::try_from(actual)
                .ok()
                .filter(|_| actual <= maximum)
                .ok_or(ProtocolError::PayloadTooLarge { actual, maximum })
        };
        let branches = self.repositories.iter().map(|one| one.branches.len()).sum();
        count(branches, MAXIMUM_SURVEYED_BRANCHES)?;
        let repositories = count(self.repositories.len(), MAXIMUM_SURVEYED_REPOSITORIES)?;
        let mut bytes = repositories.to_be_bytes().to_vec();
        for repository in &self.repositories {
            write_field(&mut bytes, repository.root.as_str().as_bytes());
            write_field(&mut bytes, repository.common_directory.as_str().as_bytes());
            bytes.push(u8::from(repository.standing.is_some()));
            bytes.extend(repository.standing.unwrap_or_default().to_be_bytes());
            bytes.push(u8::from(repository.more_branches));
            bytes.push(u8::from(repository.has_base));
            let checkouts = count(repository.checkouts.len(), usize::from(u16::MAX))?;
            bytes.extend(checkouts.to_be_bytes());
            for checkout in &repository.checkouts {
                write_field(&mut bytes, checkout.path.as_str().as_bytes());
                write_optional(&mut bytes, checkout.branch.as_ref());
                bytes.push(u8::from(checkout.linked));
                bytes.push(u8::from(checkout.missing));
            }
            let branches = count(repository.branches.len(), MAXIMUM_SURVEYED_BRANCHES)?;
            bytes.extend(branches.to_be_bytes());
            for branch in &repository.branches {
                write_field(&mut bytes, branch.name.as_str().as_bytes());
                bytes.push(u8::from(branch.local));
                write_optional(&mut bytes, branch.remote.as_ref());
                bytes.extend(branch.committed_at.to_be_bytes());
            }
        }
        if bytes.len() > MAXIMUM_WORKTREE_SURVEY_BYTES {
            return Err(ProtocolError::PayloadTooLarge {
                actual: bytes.len(),
                maximum: MAXIMUM_WORKTREE_SURVEY_BYTES,
            });
        }
        Ok(bytes)
    }

    /// Reads the bytes of [`Self::encode`] once all their parts are there.
    ///
    /// # Errors
    /// Refuses bytes that are no survey.
    pub fn decode(bytes: &[u8]) -> Result<Self, ProtocolError> {
        let mut reader = PayloadReader::whole(bytes);
        let repositories = (0..reader.read_u16()?)
            .map(|_| read_repository(&mut reader))
            .collect::<Result<Vec<_>, _>>()?;
        reader.finish()?;
        let survey = Self { repositories };
        // What it says stays within the bounds a Worker keeps.
        survey.encode()?;
        Ok(survey)
    }
}

fn read_repository(
    reader: &mut PayloadReader<'_>,
) -> Result<WorktreeSurveyRepository, ProtocolError> {
    let root = read_path(reader)?;
    let common_directory = read_path(reader)?;
    let stands = read_bool(reader)?;
    let standing = reader.read_u16()?;
    let more_branches = read_bool(reader)?;
    let has_base = read_bool(reader)?;
    let checkouts = (0..reader.read_u16()?)
        .map(|_| {
            Ok(WorktreeSurveyCheckout {
                path: read_path(reader)?,
                branch: read_optional(reader)?,
                linked: read_bool(reader)?,
                missing: read_bool(reader)?,
            })
        })
        .collect::<Result<Vec<_>, ProtocolError>>()?;
    let branches = (0..reader.read_u16()?)
        .map(|_| {
            Ok(WorktreeSurveyBranch {
                name: read_reference(reader)?,
                local: read_bool(reader)?,
                remote: read_optional(reader)?,
                committed_at: reader.read_u64()?,
            })
        })
        .collect::<Result<Vec<_>, ProtocolError>>()?;
    if stands && usize::from(standing) >= checkouts.len() {
        return Err(ProtocolError::InvalidPayload);
    }
    Ok(WorktreeSurveyRepository {
        root,
        common_directory,
        standing: stands.then_some(standing),
        checkouts,
        branches,
        more_branches,
        has_base,
    })
}
