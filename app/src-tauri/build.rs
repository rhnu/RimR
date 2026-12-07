use std::{env, fs, io, path::PathBuf};

fn main() -> io::Result<()> {
    // Desktop builds stage the helper before Cargo starts. Plain Cargo checks have no sidecar input.
    println!("cargo:rerun-if-env-changed=RIMR_STEAM_HELPER");
    if let Some(source) = env::var_os("RIMR_STEAM_HELPER").map(PathBuf::from) {
        println!("cargo:rerun-if-changed={}", source.display());
        let out_dir = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo sets OUT_DIR"));
        // Cargo can nest the package and hash in separate directories under <profile>/build.
        let profile_dir = out_dir
            .ancestors()
            .find(|path| path.file_name().is_some_and(|name| name == "build"))
            .and_then(|build_dir| build_dir.parent())
            .ok_or_else(|| {
                io::Error::other(format!(
                    "cannot find the Cargo profile directory from {}",
                    out_dir.display()
                ))
            })?;
        let name = source
            .file_name()
            .expect("the staged Steam helper has a filename");
        let destination = profile_dir.join(name);
        fs::copy(&source, &destination).inspect_err(|error| {
            eprintln!(
                "could not copy the Steam helper from {} to {}: {error}",
                source.display(),
                destination.display()
            );
        })?;
    }
    tauri_build::build();
    Ok(())
}
