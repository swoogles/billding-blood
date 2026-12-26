# Import a School lunch menu

School can import a reviewed month without Scala. From the repository root,
after building the server:

```sh
./out/billding school validate menu.json menu.pdf https://finalsite.net/example/menu.pdf
./out/billding school save menu.json menu.pdf https://finalsite.net/example/menu.pdf
```

Supply the original local PDF and a plain UTF-8 JSON file in the shape used by
the Scala menu reader. Here is a fictional, deliberately incomplete example:

```json
{
  "month": "2028-02",
  "dailyNote": "Fruit is offered daily.",
  "days": [
    {"day": 1, "items": ["Bean soup", "Roll"], "vegetarian": true, "allergens": ["wheat"]},
    {"day": 2, "noSchool": true, "note": "School closed"}
  ]
}
```

Use the month in the PDF title and one square per weekday, including days
marked as no school. `dailyNote`, `items`, `vegetarian`, `allergens`, `noSchool`
and `note` are optional. A square with no nonblank items counts as no school.
The importer trims text, lowercases and deduplicates allergens, and sorts days
by date. It skips out-of-month dates and weekends, keeps the first duplicate
day, and warns about every missing weekday. At least one lunch is required.
Review warnings against the PDF. To save an intentionally incomplete or
otherwise warning-bearing month, add `--allow-warnings` at the end of `save`.

`validate` uses no database. `save` uses the database in `DATABASE_URL`, with
the School migration already applied. Run it as a trusted operator with a
PostgreSQL login authorized to read and write the School menu tables. Configure
PostgreSQL to authenticate that login; the importer records PostgreSQL's
authenticated session role in `school.menus.read_by`. It replaces the menu
and all its existing days in one transaction, using the same tables as Scala.
Other months are unaffected.

## In the app

School also reads a menu from its link, as the Scala app does (`server/school_read.blood`). "Add a menu" takes a pasted link, and the
installed page is a share target (`share_target` in its manifest, `GET /?title&text&url`), so sharing the menu PDF's link from a phone
reads it too; the link may be anywhere in the shared text. `POST /api/menus {"url": …}` fetches the PDF, sends it whole to Claude with the
Scala prompt (`school.menu_prompt`), checks the reply with the same `parse_menu` as the command, and saves the month. Like Scala, nothing
waits for review: what's saved is shown with its warnings and a link to the PDF to check it against, and a month read again is replaced.

- Anyone who may use School may add a menu, as in Scala (`Access.Members(family)`). `read_by` is their email.
- Only `https` links on `finalsite.net` or a subdomain, with a path ending `.pdf`; no redirects are followed (20 seconds, 15 MiB, must start `%PDF`).
  Only on a laptop (`BASE_DOMAIN` localhost) may `http://127.0.0.1` or `localhost` be fetched, for tests.
- Claude is `ANTHROPIC_API_KEY` with `LLM_MODEL_CHEAP` (default `claude-haiku-5-5`); `ANTHROPIC_URL` points at a stand-in for tests.
  Without a key, adding says it isn't set up. The PDF goes to Anthropic and nowhere else.
- `e2e/school_read.cjs` tests it with a stand-in school host and a stand-in Claude.

The command above stays for a month read by hand: it neither downloads URLs nor sends files to an AI provider. The public HTTPS Finalsite
PDF URL is kept as provenance; omit credentials, query parameters and fragments. The PDF
must be a regular file up to 15 MiB and start with `%PDF-`; JSON may be up to
256 KiB. The operator checks that the PDF opens and the JSON represents that
PDF. School and its existing PDF link read the saved records as before.
