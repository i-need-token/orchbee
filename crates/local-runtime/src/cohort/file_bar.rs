//! The cohort's `file-bar.json`, which declares the digests of the File Bar's `orchbee-files` and of
//! the rg it searches with. Admission never reads it, so a missing or damaged sidecar fails only the
//! File Bar; the Worker reads it before each start of `orchbee-files`, and `orchbee-files` before
//! its first search. It stays apart from `cohort.json` because an updater up to 0.1.0-beta.26
//! admits the new version's `cohort.json` with only its five keys before it installs that version.
use super::{MANIFEST_LIMIT, SCHEMA_VERSION, declared_hash, filesystem, invalid};
use serde::Deserialize;
use std::{
    io::{self, Read},
    path::Path,
};

const FILE_NAME: &str = "file-bar.json";

/// The digests a cohort's `file-bar.json` declares.
#[derive(Debug)]
pub struct FileBarDigests {
    files: String,
    ripgrep: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Sidecar {
    schema_version: u32,
    artifacts: Artifacts,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Artifacts {
    #[serde(rename = "orchbee-files")]
    files: String,
    rg: String,
}

impl FileBarDigests {
    /// Reads the sidecar of the cohort in `directory`, opened as `cohort.json` is: bounded, strict,
    /// and only from a directory and file that the effective user or root alone can change.
    ///
    /// # Errors
    ///
    /// `NotFound` when the cohort holds no sidecar, `InvalidData` for any other version or shape,
    /// and the I/O or admission failure otherwise.
    pub fn read(directory: &Path) -> io::Result<Self> {
        let descriptor = filesystem::open_directory(directory)?;
        let mut encoded = Vec::new();
        filesystem::open_file(&descriptor, FILE_NAME, false, &directory.join(FILE_NAME))?
            .take(MANIFEST_LIMIT + 1)
            .read_to_end(&mut encoded)?;
        if encoded.len() as u64 > MANIFEST_LIMIT {
            return Err(invalid());
        }
        let sidecar: Sidecar = serde_json::from_slice(&encoded).map_err(|_| invalid())?;
        if sidecar.schema_version != SCHEMA_VERSION
            || !declared_hash(&sidecar.artifacts.files)
            || !declared_hash(&sidecar.artifacts.rg)
        {
            return Err(invalid());
        }
        Ok(Self {
            files: sidecar.artifacts.files,
            ripgrep: sidecar.artifacts.rg,
        })
    }

    /// The lowercase SHA-256 of the cohort's `orchbee-files`.
    #[must_use]
    pub fn files_sha256(&self) -> &str {
        &self.files
    }

    /// The lowercase SHA-256 of the rg beside it.
    #[must_use]
    pub fn ripgrep_sha256(&self) -> &str {
        &self.ripgrep
    }
}
