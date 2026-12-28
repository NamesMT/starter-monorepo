# @local/locales

The translations of every app, kept in CSV sheets and converted to JSON by [spreadsheet-i18n](https://github.com/NamesMT/spreadsheet-i18n--mono).

| Sheet in `src/sheets` | Used by |
| --- | --- |
| `*.csv` | All apps |
| `frontend/*.csv` | The frontends |
| `chat/*.csv` | The chat layer; part of the frontends' JSON |
| `backend/*.csv` | `backend` |

Name each sheet after the first part of its keys (`errorPage.home` → `errorPage.csv`). For `pages`, `components` and `chat`, use two parts when a third follows (`pages.home.hero.title` → `pages.home.csv`). Keys without a dot go in `common.csv`. Copy the header from a nearby sheet when creating a file.

* **Change or add a text:** edit the sheet. The dev server picks it up, and `build` converts it again. Translate it as [AGENTS.md](../../AGENTS.md#translations) says. Projects with human translators can use Tolgee or Crowdin, which both support CSV with one column per language; Tolgee drops the `Description` column and renames `KEY`, so restore both.
* **Add a language:**
  1. Add it to [`src/index.ts`](./src/index.ts).
  2. Add its column to every sheet, with at least one text in each: a column without any makes no file.
  3. Add its imports to the backend's [`i18n.ts`](../../apps/backend/src/helpers/i18n.ts), which need these files: `pnpm -F=@local/locales postinstall` makes them without a dev server.
* `nuxtSiteConfig.name` and `nuxtSiteConfig.description` are the site's name and description for search engines and social previews. Keep the keys.

`dist/` is generated: don't edit it.
