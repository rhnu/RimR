//! Resolve the game's Steam API before the first MSVC delay-loaded call.
use std::{env, ffi::CStr, io, os::windows::ffi::OsStrExt, path::PathBuf, ptr};

use anyhow::{Context, Result, ensure};
use rimr_steam::STEAM_LIBRARY_ENV;
use steamworks::{Client, sys};
use windows_sys::Win32::{
    Foundation::{FreeLibrary, HMODULE},
    System::LibraryLoader::{
        GetModuleHandleW, GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
    },
};

// The system and C calling conventions coincide on 64-bit Windows.
type SteamUtils = unsafe extern "system" fn() -> *mut sys::ISteamUtils;

struct Library(HMODULE);

impl Drop for Library {
    fn drop(&mut self) {
        // SAFETY: The handle owns one reference obtained from LoadLibraryExW.
        unsafe { FreeLibrary(self.0) };
    }
}

pub(super) struct Runtime {
    _library: Library,
    utils: SteamUtils,
}

impl Runtime {
    pub(super) fn load() -> Result<Self> {
        let path = PathBuf::from(env::var_os(STEAM_LIBRARY_ENV).context("missing Steam DLL path")?);
        ensure!(
            path.is_absolute()
                && path
                    .file_name()
                    .is_some_and(|name| name == "steam_api64.dll"),
            "expected an absolute path to steam_api64.dll"
        );
        let wide = path
            .as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>();
        // The delay loader will use the already loaded module by basename. Do not let
        // the checks below and the Steam calls resolve to different copies of the DLL.
        // SAFETY: The string literal is NUL terminated.
        let loaded = unsafe { GetModuleHandleW(windows_sys::w!("steam_api64.dll")) };
        ensure!(loaded.is_null(), "steam_api64.dll was already loaded");

        // SAFETY: The environment value is NUL-free. Only dependencies in System32
        // are searched, never the working directory or PATH.
        let handle =
            unsafe { LoadLibraryExW(wide.as_ptr(), ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32) };
        if handle.is_null() {
            return Err(io::Error::last_os_error())
                .with_context(|| format!("cannot load {}", path.display()));
        }
        let library = Library(handle);
        let utils = resolve_exports(|name| {
            // SAFETY: The library is live and the export name is NUL terminated.
            unsafe { GetProcAddress(library.0, name.as_ptr().cast()) }
        })
        .with_context(|| format!("incompatible {}", path.display()))?;
        // SAFETY: Both SteamUtils exports are no-argument C accessors. Their opaque
        // pointers are only passed to the same DLL's flat GetAppID function.
        let utils = unsafe {
            std::mem::transmute::<unsafe extern "system" fn() -> isize, SteamUtils>(utils)
        };
        Ok(Self {
            _library: library,
            utils,
        })
    }

    pub(super) fn app_id(&self, _client: &Client) -> Result<u32> {
        // SAFETY: The caller holds an initialized client and self keeps the DLL live.
        let utils = unsafe { (self.utils)() };
        ensure!(
            !utils.is_null(),
            "Steam did not provide the SteamUtils interface"
        );
        // SAFETY: GetAppID and the non-null interface come from the same loaded DLL.
        Ok(unsafe { sys::SteamAPI_ISteamUtils_GetAppID(utils) })
    }
}

/// Check the calls used by both operations before Steam can accept any unsubscribe.
fn resolve_exports<T>(mut lookup: impl FnMut(&CStr) -> Option<T>) -> Result<T> {
    let utils = lookup(c"SteamAPI_SteamUtils_v011")
        .or_else(|| lookup(c"SteamAPI_SteamUtils_v010"))
        .context("missing SteamAPI_SteamUtils_v011 or SteamAPI_SteamUtils_v010")?;
    for name in [
        c"SteamAPI_InitFlat",
        c"SteamAPI_Shutdown",
        c"SteamAPI_ISteamUtils_GetAppID",
        c"SteamAPI_SteamUser_v023",
        c"SteamAPI_ISteamUser_BLoggedOn",
        c"SteamAPI_ISteamUser_GetSteamID",
        c"SteamAPI_SteamUGC_v021",
        c"SteamAPI_ISteamUGC_GetNumSubscribedItems",
        c"SteamAPI_ISteamUGC_GetSubscribedItems",
        c"SteamAPI_ISteamUGC_GetItemInstallInfo",
        c"SteamAPI_ISteamUGC_UnsubscribeItem",
        c"SteamAPI_GetHSteamPipe",
        c"SteamAPI_ManualDispatch_Init",
        c"SteamAPI_ManualDispatch_RunFrame",
        c"SteamAPI_ManualDispatch_GetNextCallback",
        c"SteamAPI_ManualDispatch_GetAPICallResult",
        c"SteamAPI_ManualDispatch_FreeLastCallback",
    ] {
        ensure!(lookup(name).is_some(), "missing {}", name.to_string_lossy());
    }
    Ok(utils)
}

#[cfg(test)]
mod tests;
