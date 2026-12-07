<h1 align="center" style="margin-top: -10px;"> Homecrate </h1>

> This is a fork of [sysadminsmedia/homebox](https://github.com/sysadminsmedia/homebox) with a reworked UI, fixes and a new React Native mobile app.

## What is Homecrate

I forked Homebox because I wanted a more modern UI and a better mobile experience, focused on quickly and easily adding new items. The default Homebox experience was quite slow and I wanted pretty big design changes that I didn't think fit the project's guidelines, so I decided to fork it and keep the API changes as minimal as possible so people can easily migrate.

_Screenshots work in progress_.

### Upgrading from `ghcr.io/sysadminsmedia/homebox` to `ghcr.io/frozenbug-dev/homecrate`

This project used to be called Homebox. To upgrade, switch the image to `ghcr.io/frozenbug-dev/homecrate` and keep the same `/data` volume.

- **SQLite:** on first start, `/data/homebox.db` is renamed to `/data/homecrate.db`. If you set `HBOX_DATABASE_SQLITE_PATH` yourself, nothing is renamed.
- **Settings:** `HBOX_*` environment variables and `HB.*` CSV columns are unchanged.
- **Search:** the default Meilisearch index is now `homecrate_entities`. Set `HBOX_SEARCH_MEILISEARCH_INDEX=homebox_entities` to keep the old one, or let it rebuild.
- **Tracing:** the default OpenTelemetry service name is now `homecrate`.

## Credits
- Original project by [@hay-kot](https://github.com/hay-kot)
- Logo by [@lakotelman](https://github.com/lakotelman)
