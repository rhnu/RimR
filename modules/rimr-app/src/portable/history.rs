//! Readers for the v1 and v2 portable payloads with name-derived identifiers.

use std::collections::HashMap;

use rimr_core::{EntryId, LibrarySettings, ModList, ModListId, TagId};
use serde_json::{Map, Value, json};

use super::invalid;
use crate::AppResult;

fn payload(value: &mut Value) -> AppResult<&mut Map<String, Value>> {
    let object = value
        .as_object_mut()
        .ok_or_else(|| invalid("legacy payload must be an object"))?;
    // Some exports repeated a payload version inside the document, others omitted it.
    for key in ["formatVersion", "format_version"] {
        if let Some(version) = object.remove(key)
            && !matches!(version.as_u64(), Some(1 | 2))
        {
            return Err(invalid("unsupported legacy payload version"));
        }
    }
    object.insert("revision".into(), json!(0));
    Ok(object)
}

pub(super) fn mod_list(mut value: Value) -> AppResult<ModList> {
    let object = payload(&mut value)?;
    object.insert("id".into(), json!(ModListId::new()));
    if !object.contains_key("entries") {
        let active = object
            .get("activeMods")
            .or_else(|| object.get("active_mods"))
            .and_then(Value::as_array)
            .ok_or_else(|| invalid("legacy mod list has neither entries nor activeMods"))?;
        let entries = active
            .iter()
            .map(|id| {
                let id = id
                    .as_str()
                    .ok_or_else(|| invalid("legacy package ID is not a string"))?;
                Ok(json!({"kind":"mod","active":true,"identity":{"packageId":id}}))
            })
            .collect::<AppResult<Vec<_>>>()?;
        object.insert("entries".into(), json!(entries));
    }
    object.remove("activeMods");
    object.remove("active_mods");
    let entries = object
        .get_mut("entries")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| invalid("legacy entries must be an array"))?;
    for entry in entries {
        let entry = entry
            .as_object_mut()
            .ok_or_else(|| invalid("legacy entry must be an object"))?;
        entry.insert("id".into(), json!(EntryId::new()));
        if entry.get("kind").and_then(Value::as_str) == Some("group") {
            let children = entry
                .get_mut("entries")
                .and_then(Value::as_array_mut)
                .ok_or_else(|| invalid("legacy group children must be an array"))?;
            for child in children {
                child
                    .as_object_mut()
                    .ok_or_else(|| invalid("legacy group child must be an object"))?
                    .insert("id".into(), json!(EntryId::new()));
            }
        }
    }
    serde_json::from_value(value).map_err(Into::into)
}

pub(super) fn settings(mut value: Value) -> AppResult<LibrarySettings> {
    let object = payload(&mut value)?;
    object.entry("aliases").or_insert(json!([]));
    let mut tags = HashMap::new();
    if let Some(defs) = object.get_mut("tagDefs") {
        for tag in defs
            .as_array_mut()
            .ok_or_else(|| invalid("legacy tagDefs must be an array"))?
        {
            let old_id = tag
                .get("id")
                .and_then(Value::as_str)
                .ok_or_else(|| invalid("legacy tag has no ID"))?
                .to_string();
            let id = TagId::new();
            if tags.insert(old_id, id).is_some() {
                return Err(invalid("duplicate legacy tag ID"));
            }
            tag["id"] = json!(id);
        }
    }
    if let Some(bindings) = object.get_mut("modTags") {
        for binding in bindings
            .as_array_mut()
            .ok_or_else(|| invalid("legacy modTags must be an array"))?
        {
            let refs = binding
                .get_mut("tagIds")
                .and_then(Value::as_array_mut)
                .ok_or_else(|| invalid("legacy tagIds must be an array"))?;
            for id in refs {
                let old = id
                    .as_str()
                    .ok_or_else(|| invalid("legacy tag reference is not a string"))?;
                *id = json!(
                    tags.get(old)
                        .ok_or_else(|| invalid("legacy tag reference is missing"))?
                );
            }
        }
    }
    serde_json::from_value(value).map_err(Into::into)
}
