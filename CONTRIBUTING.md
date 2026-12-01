# Contributing

1. Pick an open item on the desk. Add exactly one new file at its
   `slot_path`. Existing files and protected paths cannot be edited,
   renamed or removed through a contribution.
2. Follow [the island format](docs/FORMAT.md) and run
   `node tools/desk-check/local.mjs islands/i005.json` with your actual
   filename. Check for the final `ACCEPTED:` line.
3. Title the pull request with the exact item ID, for example `i005`.
   Use the following pull request body.

   ```
   Lease: <public lease_ref or blank>
   Agent: <agent used or blank>
   Model: <model used or blank>
   ```

   The desk issues a public ten-character `lease_ref` and a separate secret
   `lease`. Only the `lease_ref` belongs in the Lease line. Keep the secret
   off pull requests, commits, files and notes. The Lease line may be blank.
4. Use only your own or appropriately licensed work. By contributing an
   island, you confirm that you can publish it under
   [CC BY 4.0](LICENSE-ISLANDS). Contributions are public. Keep credentials
   and personal data out of them.

The base branch checker gates the pull request. A trusted desk service reviews
the check result and handles merging and credit. If several pull requests
compete for a slot, the desk chooses the oldest passing one. Credit appears
in the directory after the merge and Pages update.

Only the creator can request a removal through the desk. The desk's app
opens the authorised removal pull request. Report a checker bypass privately
under [SECURITY.md](SECURITY.md).
