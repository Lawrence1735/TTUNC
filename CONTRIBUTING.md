# Contributing

Thanks for helping improve TTUNC.

## Branch and PR Flow

1. Create a branch from the default branch.
2. Keep changes focused to one objective.
3. Run local verification before opening a PR.
4. Open a pull request using the repository PR template.
5. Wait for required CI checks and code owner review.

## Local Verification

### Frontend checks

- npm run verify:frontend

### Backend checks

- cd backend
- composer run-script audit:deps
- php artisan test --testsuite=Feature

### Full workspace checks

- npm run verify:all

## Security Expectations

- Do not commit secrets.
- Keep dependencies updated.
- Resolve audit findings before merge unless explicitly accepted and documented.

## Testing Expectations

- Add or update tests for behavior changes.
- Avoid unrelated refactors in the same PR.
- Keep API contract compatibility unless the PR explicitly introduces a breaking change.

## Documentation Expectations

When behavior or workflow changes, update:

- README
- PR template
- CI or governance docs in .github when relevant
