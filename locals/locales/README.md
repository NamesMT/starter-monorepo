# @local/locales

The translations of every app, kept in CSV sheets and converted to JSON by [spreadsheet-i18n](https://github.com/NamesMT/spreadsheet-i18n--mono).

| Sheet in `src/sheets` | Used by |
| --- | --- |
| `i18n.csv` | All apps |
| `frontend/i18n.csv` | The frontends |
| `chat/i18n.csv` | The chat layer; part of the frontends' JSON |
| `backend/i18n.csv` | `backend` |

* **Change or add a text:** edit the sheet. The dev server picks it up, and `build` converts it again. `pnpm run i18n` fills in missing languages with [lingo.dev](https://lingo.dev/); a missing one shows in English.
* **Add a language:** add it to [`src/index.ts`](./src/index.ts), to `locale.targets` in the root [`i18n.json`](../../i18n.json), and as a column in each sheet. Then add its imports to the backend's [`i18n.ts`](../../apps/backend/src/helpers/i18n.ts), and run `pnpm install` once.
* `nuxtSiteConfig.name` and `nuxtSiteConfig.description` are the site's name and description for search engines and social previews. Keep the keys.

`dist/` is generated: don't edit it.
