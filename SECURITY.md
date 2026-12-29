# Security and privacy

## Report a concern privately

Use the repository's private vulnerability reporting option if enabled. Otherwise contact a maintainer through an established private channel. Avoid public issue threads, pull requests and the evidence inbox for security incidents. A useful report includes the affected commit, the operating mode, a minimal reproduction with synthetic data, expected behavior and observed impact.

Remove live credentials, account identifiers, private URLs and receipt IDs from the reproduction. If a real secret was exposed, revoke it promptly and tell the operator where it appeared. Deleting a file from the latest commit cannot remove it from existing clones or archives.

## Choose an operating mode

| Mode | Exposure | Operator responsibility |
| --- | --- | --- |
| Static directory | Visitors can read the built site and JSON payloads | Inspect every file in the output before distribution. Exclude private artifacts and review third-party terms. |
| Private contribution server | People with preview access can also submit evidence | Authenticate access at the proxy, restrict the service to the intended network and protect the separate database. |
| Review CLI | The operator can read submissions, decisions and reasons | Limit shell and filesystem access to authorized reviewers. Keep CLI output out of shared logs. |

The Bun service depends on an external access boundary. It has no user accounts. Header checks and input validation cannot authenticate a contributor. Before opening submissions beyond the private group, define access roles, abuse limits, storage quotas, backups, deletion and retention rules, and a private reporting channel.

## Handle submissions safely

- Start the [inbox](CONTRIBUTING.md#private-cloud-inbox) with a dedicated low-privilege account. Keep the database, journal files and backups in a private directory outside the checkout and the served tree. Use a disposable inbox for automated tests.
- Treat submitted text, model responses and URLs as untrusted. The server records citations without retrieving the referenced pages. Inspect the destination before opening any link. Do not execute snippets, open private endpoints, or paste untrusted content into a shell.
- Ask only for public evidence. Filter and redact sensitive material before sharing excerpts. A duplicate submission can return its original receipt ID. Receipts do not prove identity or provide authorization.
- Keep the review queue separate from the released API. Require independent review of source rights, exact IDs, values, units and methods before including a result.

## Protect the release

Use a clean checkout and the frozen dependency lockfile. Review changes to workflow permissions, package URLs, source registries and binary or dataset pins. Run tests without production credentials. Pin a trusted commit, then compare payloads to its manifest and schemas. A digest detects a change in bytes. It cannot establish trust in an unknown publisher.
