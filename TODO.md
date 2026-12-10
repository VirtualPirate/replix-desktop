# TODO

## Public releases repo

This repo was private, so release downloads returned 404 for anyone without access, and the in-app updater couldn't
read `latest*.yml` (unless it shipped a token, which it must not). Releases now go to the public
`VirtualPirate/replix-desktop-release`, which holds only releases and the apt repo (README, `apt.yml`,
`scripts/apt-repo.sh`). Its Pages source is GitHub Actions, and its `github-pages` environment lets `v*` tags deploy
(a release event runs on the tag, and the default rule allows only `main`).

Limits there: Releases have no bandwidth or total-size limit (each file under 2 GiB, up to 1000 files per release).
Pages has a soft 100 GB per month limit and a 1 GB site limit; at ~150 MB per deb that is ~680 apt installs or
upgrades a month. If that runs out, serve only the signed index from Pages and the debs from somewhere else.

- [ ] Add the `RELEASES_TOKEN` secret to this repo: a fine-grained PAT, repository access `replix-desktop-release`
      only, Contents: read and write. `GITHUB_TOKEN` can't write to another repo.
- [ ] Add the `APT_GPG_PRIVATE_KEY` secret to `replix-desktop-release` (docs/install-apt.md › The signing key). No
      key exists yet, so no apt user has trusted one.
- [ ] Installs of v0.0.2 and earlier still point at this repo's releases (from when it was private), so they
      never see an update. Testers reinstall once from the new releases page.
- [ ] Test: tag the next version, check that the draft appears in `replix-desktop-release` with every platform's
      files, publish it (not as a prerelease: `apt.yml` skips those), then check the apt repo and an in-app update
      from an install of the new repo's previous release.
