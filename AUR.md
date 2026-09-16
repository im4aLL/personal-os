# Build the Arch Linux package

This project does not publish to the AUR. Instead we build a native Arch
package (`.pkg.tar.zst`) from the already-built Tauri bundles so it can be
installed locally with `pacman` and uploaded to GitHub Releases for others.

## 1. Build the Tauri bundles

From the project root:

```sh
NO_STRIP=1 APPIMAGE_EXTRACT_AND_RUN=1 npm run tauri build -- --bundles deb,rpm
```

This produces, among others, the extracted deb tree at:

```
src-tauri/target/release/bundle/deb/Personal OS_1.5.0_amd64/data
```

The Arch package is built from that `data/` tree. The same build also emits
the `.rpm` for Fedora/RHEL/OpenSUSE under
`src-tauri/target/release/bundle/rpm/`.

## 2. Update the PKGBUILD

Edit `pkgbuild/PKGBUILD` and bump:

- `pkgver=` — match the new app version (e.g. `1.5.0`)
- `_debdata=` — point at the new extracted deb `data` folder

The deb data path uses the Tauri `productName` (`Personal OS`), not the
package name, so keep the space in the folder name.

## 3. Build the package

```sh
cd pkgbuild
makepkg --nodeps
```

`--nodeps` skips the runtime dependency check (you install those with `pacman`
yourself). The output is:

```
pkgbuild/personal-os-x.y.z-1-x86_64.pkg.tar.zst
```

## 4. Install locally

```sh
sudo pacman -U pkgbuild/personal-os-x.y.z-1-x86_64.pkg.tar.zst
```

If `pacman` reports a missing dependency, install it first (e.g.
`libappindicator-gtk3`). Then launch `Personal OS` from the app menu or run
`personal-os`.

Uninstall:

```sh
sudo pacman -R personal-os
```

## 5. Upload to GitHub Releases

```sh
gh release upload vX.Y.Z pkgbuild/personal-os-x.y.z-1-x86_64.pkg.tar.zst
```

Others can then download it and install with `sudo pacman -U`.

## Notes

- `pkgbuild/` only holds the local build and its output; the built
  `.pkg.tar.zst` artifact is gitignored.
- The package depends on `webkit2gtk-4.1`, `libappindicator-gtk3`, `librsvg`,
  `gtk3`, and `openssl`.
- The `.deb` and `.rpm` artifacts from step 1 can be published directly to
  GitHub Releases for Debian/Ubuntu and Fedora/OpenSUSE users.
