# How to publish a release

The manual workflow in `.github/workflows/release.yml` publishes with the
workflow token. GitHub records that account as `github-actions[bot]`. This is
why most releases in the other repos show a bot as the publisher.

Chess Wraith `v1.101.70` shows `ezurinho` because the release was made from a
machine signed in as `ezurinho`. The tag and every commit still use the same
name and email. Only the account that calls the GitHub API changes.

Do not put a token in a file, a commit or a workflow log.

## Publish as ezurinho from a workstation

Use this path when the publisher must be `ezurinho`.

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

3. Commit and tag with the project identity:

   ```bash
   git config user.name ezurinho
   git config user.email 300234059+ezurinho@users.noreply.github.com
   git add package.json package-lock.json src README.md CHANGELOG.md chess-wraith.user.js chess-wraith.meta.js update.json
   git commit -m "release: 1.101.71 [skip ci]"
   git tag -a v1.101.71 -m "CHESS WRAITH 1.101.71"
   git push origin main
   git push origin v1.101.71
   ```

4. Create the release with the local `gh` login:

   ```bash
   sha256sum chess-wraith.user.js chess-wraith.meta.js update.json > SHA256SUMS.txt
   gh release create v1.101.71 --verify-tag \
     --title "CHESS WRAITH — 1.101.71" \
     --notes-file .release-notes.md \
     chess-wraith.user.js chess-wraith.meta.js update.json SHA256SUMS.txt
   ```

   The same command from a machine signed in as `ezurinho` makes `ezurinho`
   the release author. The `gh release create` reference is at
   https://cli.github.com/manual/gh_release_create

## Publish with a repository token

To keep the workflow and publish as `ezurinho`, store a fine-grained token as
the `RELEASE_TOKEN` secret and pass it to the publish step as `GH_TOKEN`.
GitHub documents the permission at
https://docs.github.com/en/rest/releases/releases#create-a-release

That token change is not part of this round. The workflow keeps using
`secrets.GITHUB_TOKEN` until the owner changes it.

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
