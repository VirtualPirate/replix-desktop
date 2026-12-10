# TODO

## Releases

Releases are drafted in this repo by `ci.yml` on a `v*` tag and published by hand. The in-app updater and the
apt repository (this repo's Pages, built by `apt.yml`) read the published release.

Limits: Releases have no bandwidth or total-size limit (each file under 2 GiB, up to 1000 files per release).
Pages has a soft 100 GB per month limit and a 1 GB site limit; at ~150 MB per deb that is ~680 apt installs or
upgrades a month. If that runs out, serve only the signed index from Pages and the debs from somewhere else.

- [ ] Add the `APT_GPG_PRIVATE_KEY` secret (docs/install-apt.md › The signing key), then re-run `apt.yml`
      (workflow_dispatch). No key exists yet, so no apt user has trusted one.
- [ ] Check an in-app update from an installed v0.0.2 to the latest release.
