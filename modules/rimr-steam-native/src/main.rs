use std::io::{self, BufRead, Write};

use anyhow::{Context, Result};
use rimr_steam::{NativeEvent, NativeRequest};
use rimr_steam_native::SteamSession;

fn main() -> Result<()> {
    #[cfg(all(windows, target_env = "msvc"))]
    suppress_system_dialogs();

    let mut request = String::new();
    io::stdin()
        .lock()
        .read_line(&mut request)
        .context("Could not read the Steam helper request")?;
    let request: NativeRequest =
        serde_json::from_str(&request).context("Invalid Steam helper request")?;
    if matches!(&request, NativeRequest::Unsubscribe { ids } if ids.is_empty()) {
        return Ok(());
    }

    let mut output = io::stdout().lock();
    let mut session = match SteamSession::connect() {
        Ok(session) => session,
        Err(error) => {
            return write_event(
                &mut output,
                &NativeEvent::Unavailable {
                    detail: error.to_string(),
                },
            );
        },
    };
    match request {
        NativeRequest::SubscriptionOrder => {
            let event = match session.subscription_order() {
                Ok(ids) => NativeEvent::SubscriptionOrder { ids },
                Err(error) => NativeEvent::Unavailable {
                    detail: error.to_string(),
                },
            };
            write_event(&mut output, &event)
        },
        NativeRequest::Unsubscribe { ids } => {
            session.unsubscribe(ids, |event| write_event(&mut output, &event))
        },
    }
}

#[cfg(all(windows, target_env = "msvc"))]
fn suppress_system_dialogs() {
    use windows_sys::Win32::System::Diagnostics::Debug::{
        GetErrorMode, SEM_FAILCRITICALERRORS, SEM_NOGPFAULTERRORBOX, SEM_NOOPENFILEERRORBOX,
        SetErrorMode,
    };

    // SAFETY: Reading the current process flags has no preconditions.
    let inherited = unsafe { GetErrorMode() };
    let silent = SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX;
    // SAFETY: Only this child changes its process flags, before Steam starts any threads.
    // The parent handles failure via IPC or exit status.
    unsafe { SetErrorMode(inherited | silent) };
}

fn write_event(output: &mut impl Write, event: &NativeEvent) -> Result<()> {
    serde_json::to_writer(&mut *output, event)
        .context("Could not write the Steam helper result")?;
    output
        .write_all(b"\n")
        .and_then(|()| output.flush())
        .context("Could not flush the Steam helper result")
}
