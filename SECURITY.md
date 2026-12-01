# Security

Treat incoming pull requests as hostile. The `desk-check` workflow runs
trusted code and reads item specifications and existing geometry from
the base checkout. It fetches the merge commit into a bare repository
and extracts one bounded, regular file as data. The workflow uses a
read-only token for the fetch and has no project secrets. It never
checks out or executes the proposed change. The final step requires an
accepted verdict from the island stage.

The sole exception to the add-only rule is a request by the project
creator through the desk to remove an island. Only the app user identified
by `desk_bot_id` in the base project configuration can open the authorised
single-file removal. Its branch comes from this repository and begins
with `desk/remove-`.

Report suspected bypasses privately using the repository's **Security**
tab or contact the project creator, `@msanchezgrice`. Include the file
path, the relevant data and the result you expected. Use a regular content
report for an island that passes geometry checks but raises moderation or
licensing concerns.
