# How to publish a release

Only `ezurinho` creates a release. Run the local steps from a workstation
signed in as `ezurinho`. A workflow may build and attach assets to a release
that already exists; it must not create a release with `GITHUB_TOKEN`, because
that author is `github-actions[bot]`.

## Publish as ezurinho from a workstation

1. Sign in to the GitHub CLI as `ezurinho`:

   ```bash
   gh auth login
   gh auth status
   ```

   For a classic token, the `repo` scope is enough for a public repository.
   For a fine-grained token, give it `Contents: Read and write` on this
   repository. The CLI documentation lists the login flow:
   https://cli.github.com/manual/gh_auth_login

2. Build, run the full gate and prepare the version:

   ```bash
   npm ci
   npm run check
   npm run release:prepare -- 1.101.71
   npm run build
   npm run release:check
   ```

   `npm run build` writes `chess-wraith.user.js`, `chess-wraith.meta.js`,
   `update.json` and `SHA256SUMS.txt` from the same bytes. `npm run build:check`
   fails when any of the four is stale.

3. Commit and tag with the project identity:

   ```bash
   git config user.name ezurinho
   git config user.email 300234059+ezurinho@users.noreply.github.com
   git add package.json package-lock.json src README.md CHANGELOG.md chess-wraith.user.js chess-wraith.meta.js update.json SHA256SUMS.txt
   git commit -m "release: 1.101.71 [skip ci]"
   git tag -a v1.101.71 -m "CHESS WRAITH 1.101.71"
   git push origin main
   git push origin v1.101.71
   ```

4. Create the release locally as `ezurinho`:

   ```bash
   sha256sum -c SHA256SUMS.txt
   gh release create v1.101.71 --verify-tag \
     --title "CHESS WRAITH — 1.101.71" \
     --notes-file .release-notes.md \
     chess-wraith.user.js chess-wraith.meta.js update.json SHA256SUMS.txt
   ```

   The same command from a machine signed in as `ezurinho` makes `ezurinho`
   the release author. The `gh release create` reference is at
   https://cli.github.com/manual/gh_release_create

   `npm run ship -- 1.101.71` runs the same steps and uploads all four files.
   It verifies the tag with `--verify-tag` before the release is created.

5. Optional: run the manual workflow to repeat the full gates and refresh the
   assets on that existing release:

   ```bash
   gh workflow run release.yml -R ezurinho/chess-wraith -f version=1.101.71
   ```

## What the release workflow does

`.github/workflows/release.yml` never calls `gh release create`. It prepares
the version, commits and pushes the release tag when dispatched, then checks
that the release exists. If the release is missing it prints a notice and
stops; the owner creates it locally as `ezurinho`. When the release exists the
workflow uploads the four assets with `--clobber` and refreshes the release
notes.

## What the release must carry

- `chess-wraith.user.js`
- `chess-wraith.meta.js`
- `update.json`
- `SHA256SUMS.txt`

There is no `.exe` for this repo. The tag must point at the release commit.
Run `npm run release:check` and `sha256sum -c SHA256SUMS.txt` after download.

## Release ownership

Only `ezurinho` creates a release. Run this step from a local shell with the
owner token. A workflow may build files and attach them to a release that
already exists. A workflow must not create a release with `GITHUB_TOKEN`,
because that author is `github-actions[bot]`.

```bash
gh release create vX.Y.Z --verify-tag --title "PRODUCT X.Y.Z" \
  --notes-file RELEASE_NOTES.txt
```

Then upload the checked assets with `gh release upload`. Verify the author and
every file before you announce the release.
