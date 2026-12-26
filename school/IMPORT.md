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

This is a CLI, with no browser import or share target. It neither downloads
URLs nor sends files to an AI provider. The public HTTPS Finalsite PDF URL is
kept as provenance; omit credentials, query parameters and fragments. The PDF
must be a regular file up to 15 MiB and start with `%PDF-`; JSON may be up to
256 KiB. The operator checks that the PDF opens and the JSON represents that
PDF. School and its existing PDF link read the saved records as before.
