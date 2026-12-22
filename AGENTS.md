# Commit and release rules

Run `npm ci` to activate the commit hook. Existing custom hooks take precedence.
Use Conventional Commits for every non-merge commit and squash title. Never bypass the hook.

- Use `fix(opml): preserve nested folders` or `perf: reduce allocations` for patches.
- Use `feat(discovery): rank podcast feeds` for minor releases.
- Mark incompatible changes with `!` before the colon or a `BREAKING CHANGE:` footer.
  Include migration guidance. These changes trigger a major release, including on 0.x.
- Other accepted types are `build`, `chore`, `ci`, `docs`, `refactor`, `revert`, `style` and `test`.
  Use a concise description after a colon and space. Scopes are optional.

Run `npm test` and `npm run build` before submitting code changes.
Keep the repository version at `0.0.0-development`. The Release workflow on main sets the npm version, tags the verified commit and writes notes to GitHub Releases.
