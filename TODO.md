# TODO

## Public releases repo (source stays private)

This repo is private, so release downloads return 404 for anyone without access, and the in-app updater can't read
`latest*.yml` (unless it ships a token, which it must not). Fix: publish releases to a separate public repo,
`VirtualPirate/replix-releases`, that holds only releases and the apt repo.

Limits there: Releases have no bandwidth or total-size limit (each file under 2 GiB, up to 1000 files per release).
Pages has a soft 100 GB per month limit and a 1 GB site limit; at ~150 MB per deb that is ~680 apt installs or
upgrades a month. If that runs out, serve only the signed index from Pages and the debs from somewhere else.

- [ ] Create the public repo `VirtualPirate/replix-releases` with one commit (a README), so tags have a branch to
      point at.
- [ ] Add a fine-grained PAT secret (e.g. `RELEASES_TOKEN`) to this repo with Contents: write on the releases repo.
      `GITHUB_TOKEN` can't write to another repo.
- [ ] `package.json`: set `build.publish.repo` to `replix-releases`. The app's `app-update.yml` is generated from it.
- [ ] `.github/workflows/ci.yml`, release job: `GH_TOKEN: ${{ secrets.RELEASES_TOKEN }}`,
      `GH_REPO: VirtualPirate/replix-releases`, and drop `--verify-tag` (the tag doesn't exist there). Also replace
      `--generate-notes`, which would read the releases repo's commits, with notes from this repo (e.g.
      `gh api repos/VirtualPirate/replix-desktop/releases/generate-notes`).
- [ ] Move `.github/workflows/apt.yml` and `scripts/apt-repo.sh` to the releases repo. It runs on that repo's
      `published` event and downloads the deb from its own releases. Delete both here.
- [ ] Releases repo setup: Settings › Pages › Source = GitHub Actions, and the `APT_GPG_PRIVATE_KEY` secret
      (same key, so existing apt users keep trusting it).
- [ ] `src/main/updater.ts`: point `RELEASES_URL` at `replix-releases`.
- [ ] Update the URLs in `README.md` and `docs/install-apt.md` (`virtualpirate.github.io/replix-releases`,
      `github.com/VirtualPirate/replix-releases/releases`), and the Release section's steps and one-time setup.
- [ ] Update the URL in `apt.yml`'s header comment.
- [ ] Installs of v0.0.2 and earlier still point at the private repo, so they never see an update. Testers
      reinstall once from the new releases page.
- [ ] Test: tag the next version, check that the draft appears in `replix-releases` with every platform's files,
      publish it (not as a prerelease: `apt.yml` skips those), then check the apt repo and an in-app update from an
      install of the new repo's previous release.
