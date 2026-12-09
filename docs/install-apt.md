# Installing from apt (Debian, Ubuntu)

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://virtualpirate.github.io/replix-desktop-release/replix.asc \
  | sudo tee /etc/apt/keyrings/replix.asc >/dev/null
echo "deb [signed-by=/etc/apt/keyrings/replix.asc] https://virtualpirate.github.io/replix-desktop-release ./" \
  | sudo tee /etc/apt/sources.list.d/replix.list
sudo apt update && sudo apt install replix
```

Then `replix`, or the launcher entry. Upgrades come from `apt upgrade` like any other package. The in-app
updater stands down on a deb build (`canInstall` in `src/main/updater.ts`): it says a new version is out
and links to the releases page, so it never races apt to install over the same files. Removal is
`sudo apt remove replix`; that leaves `~/.config/Replix` (projects, demos, videos) and `~/.cache/replix`
(cached voice clips) alone.

`signed-by` pins this repository to one key. Dropping it, or reaching for `[trusted=yes]`, tells apt to run
whatever that URL hands back as root. Check the key you fetched with `gpg --show-keys
/etc/apt/keyrings/replix.asc` against a copy from somewhere other than the web server that served it (the
git history of this file, a release announcement).

Not on Debian or Ubuntu? The [releases page](https://github.com/VirtualPirate/replix-desktop-release/releases) has
an AppImage, which updates itself, plus the mac and Windows builds.

## What the repository is

A flat, GPG-signed apt repository on GitHub Pages: the `.deb`, a `Packages` index, a `Release` file and its
signatures in one directory, no `dists/` tree. It lives in the public
[replix-desktop-release](https://github.com/VirtualPirate/replix-desktop-release) repo, where
`scripts/apt-repo.sh` builds it and `.github/workflows/apt.yml` publishes it when a GitHub release there is
**published**, never on the tag push:
the tag only makes a draft, and an apt repo is not the place to find out a release was not meant to ship.

It serves **one version at a time**: the Pages deployment replaces the whole site, so the current release is
what is installable. Enough to install and upgrade; to roll back, download an older deb from the releases
page.

## Running it yourself

The script takes a directory of debs and a signing key, and refuses to finish until a container's apt has
verified the signature and resolved the package out of the index it just built:

```bash
npm run build && npx electron-builder --linux deb --x64 --publish never
KEYID=<your key> ../replix-desktop-release/scripts/apt-repo.sh --debs dist   # needs dpkg-dev + apt-utils (or Docker), and Docker to verify
```

## The signing key

The signature on the index is the only thing between a user's `apt install` and whatever a hostile network
returns. Use a dedicated key that signs nothing else, with no expiry (an expired repository key locks out
every user who already has the old copy; the revocation certificate gpg writes at creation replaces expiry):

```bash
gpg --batch --passphrase '' --quick-gen-key "Replix APT Repository <artaza13020artaza@gmail.com>" rsa4096 sign never
gpg --armor --export-secret-keys <fingerprint> | gh secret set APT_GPG_PRIVATE_KEY -R VirtualPirate/replix-desktop-release
gpg --armor --export-secret-keys <fingerprint>    # and a copy in a password manager
```

No passphrase: CI signs unattended, and the secret store is the protection. Lose the private key with no
backup and the repository can't be updated again: a new key means every user installs it by hand before
`apt update` works.
