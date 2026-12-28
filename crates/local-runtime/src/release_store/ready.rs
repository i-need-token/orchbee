//! The ready record `ready.json` beside the pointer: the version an automatic run downloaded and
//! staged in the store, which nothing has activated yet, and its window part when that is staged
//! too. Only a person's action activates it, `install <version>` or opening Orchbee; until then the
//! Clients offer it as Update. It is a record of its own, so no Client that reads only
//! `active.json` ever meets it. Writers replace it whole under `install.lock`, as they replace the
//! pointer; readers take no lock.
//!
//! The record is closed JSON:
//! `{ "version": 1, "ready": <entry>, "window": <entry> }`, where each entry is
//! `{ "product": <version>, "manifest": <lowercase SHA-256> }`. `ready` names
//! `versions/<version>` and binds its `release.json`; the optional `window` names
//! `desktop/versions/<version>` of the same version and binds its `desktop-files.json`. Bytes that
//! are not such a record name no ready version.
use super::{RELEASE_POINTER, RELEASE_POINTER_LIMIT, RELEASE_VERSIONS, held_versions};
use crate::{PrivateCache, automatic_updates_live, compare_product_versions};
use orchbee_release_records::{
    Entry, Pointer, closed_object, lowercase_sha256, parse_object, valid_version,
};
use serde_json::Value;
use std::{
    cmp::Ordering,
    io,
    path::{Path, PathBuf},
};

/// The ready record, beside the pointer in the store root.
pub const RELEASE_READY: &str = "ready.json";
/// The window store's folder in the store root.
const WINDOW_STORE: &str = "desktop";

/// The staged version the ready record names, with its window part when that is staged.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReadyRecord {
    pub runtime: Entry,
    /// Present only when the window part of the same version is staged.
    pub window: Option<Entry>,
}

impl ReadyRecord {
    /// The record in `bytes`, or `None` when they hold anything else.
    pub fn parse(bytes: &[u8]) -> Option<Self> {
        let root = Value::Object(parse_object(bytes)?);
        let object = closed_object(&root, &["version", "ready"], &["window"])?;
        if object.get("version")?.as_u64()? != 1 {
            return None;
        }
        let runtime = entry(object.get("ready")?)?;
        let window = match object.get("window") {
            // A window entry of another version is no record at all.
            Some(value) => Some(entry(value).filter(|window| window.product == runtime.product)?),
            None => None,
        };
        Some(Self { runtime, window })
    }

    /// The record in its written member order, ending in a newline. Every member is a validated
    /// token, so nothing needs escaping.
    pub fn encode(&self) -> Vec<u8> {
        let entry = |entry: &Entry| {
            format!(
                "{{ \"product\": \"{}\", \"manifest\": \"{}\" }}",
                entry.product, entry.manifest
            )
        };
        let mut text = format!(
            "{{\n  \"version\": 1,\n  \"ready\": {}",
            entry(&self.runtime)
        );
        if let Some(window) = &self.window {
            text.push_str(&format!(",\n  \"window\": {}", entry(window)));
        }
        text.push_str("\n}\n");
        text.into_bytes()
    }

    /// Whether this record still offers a version over `pointer`: its version orders above the
    /// active one and, where automatic updates run, no fallback holds it.
    pub fn offered_over(&self, pointer: &Pointer) -> bool {
        compare_product_versions(&self.runtime.product, &pointer.active.product)
            == Ordering::Greater
            && !(automatic_updates_live() && held_versions(pointer).contains(&self.runtime.product))
    }
}

fn entry(value: &Value) -> Option<Entry> {
    let object = closed_object(value, &["product", "manifest"], &[])?;
    let product = object.get("product")?.as_str()?;
    let manifest = object.get("manifest")?.as_str()?;
    (valid_version(product) && lowercase_sha256(manifest)).then(|| Entry {
        product: product.to_owned(),
        manifest: manifest.to_owned(),
    })
}

/// The version a store offers as ready: staged by an automatic run and not yet active.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReadyRelease {
    pub version: String,
    /// Its runtime version folder, `<root>/versions/<version>`.
    pub directory: PathBuf,
    /// Whether its window part is staged in `<root>/desktop/versions/<version>`.
    pub window: bool,
}

/// The store's ready version, read without a lock as [`super::active_release`] reads the pointer:
/// the record counts only when it orders above the active version, no fallback holds it, and its
/// runtime version folder exists; its window part counts only when that folder exists too. A
/// missing or malformed record or pointer means none; an unsafe root or record is an error.
pub fn ready_release(root: &Path) -> io::Result<Option<ReadyRelease>> {
    let Some(record) = PrivateCache::read_existing(root, RELEASE_READY, RELEASE_POINTER_LIMIT)?
        .and_then(|bytes| ReadyRecord::parse(&bytes))
    else {
        return Ok(None);
    };
    let Some(pointer) = PrivateCache::read_existing(root, RELEASE_POINTER, RELEASE_POINTER_LIMIT)?
        .and_then(|bytes| Pointer::parse(&bytes))
    else {
        return Ok(None);
    };
    if !record.offered_over(&pointer) {
        return Ok(None);
    }
    let directory = root.join(RELEASE_VERSIONS).join(&record.runtime.product);
    if !real_directory(&directory) {
        return Ok(None);
    }
    let window = record.window.is_some_and(|window| {
        real_directory(
            &root
                .join(WINDOW_STORE)
                .join(RELEASE_VERSIONS)
                .join(&window.product),
        )
    });
    Ok(Some(ReadyRelease {
        version: record.runtime.product,
        directory,
        window,
    }))
}

fn real_directory(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|metadata| metadata.is_dir())
}
