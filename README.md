<div align="center">
  <img src=".github/assets/lilbox.svg" height="200"/>
</div>

<h1 align="center" style="margin-top: -10px;"> Homecrate </h1>
<p align="center" style="width: 100%;">
    <img src="https://img.shields.io/github/check-runs/frozenbug-dev/homecrate/main" alt="Github Checks"/>
    <img src="https://img.shields.io/github/license/frozenbug-dev/homecrate"/>
</p>

> This is a fork of [sysadminsmedia/homebox](https://github.com/sysadminsmedia/homebox) with a reworked UI and additional fixes.

## What is Homecrate

Homecrate is the inventory and organization system built for the Home User! With a focus on simplicity and ease of use, Homecrate is the perfect solution for your home inventory, organization, and management needs. While developing this project, We've tried to keep the following principles in mind:

- 🧘 _Simple but Expandable_ - Homecrate is designed to be simple and easy to use. No complicated setup or configuration required. But expandable to whatever level of infrastructure you want to put into it.
- 🚀 _Blazingly Fast_ - Homecrate is written in Go, which makes it extremely fast and requires minimal resources to deploy. In general, idle memory usage is less than 50MB for the whole container.
- 📦 _Portable_ - Homecrate is designed to be portable and run on anywhere. We use SQLite and an embedded Web UI to make it easy to deploy, use, and backup.

### Key Features
- 📇 Rich Organization - Organize your items into categories, locations, and tags. You can also create custom fields to store additional information about your items.
- 🔍 Powerful Search - Quickly find items in your inventory using the powerful search feature.
- 📸 Image Upload - Upload images of your items to make it easy to identify them.
- 📄 Document and Warranty Tracking - Keep track of important documents and warranties for your items.
- 💰 Purchase & Maintenance Tracking - Track purchase dates, prices, and maintenance schedules for your items.
- 📱 Responsive Design - Homecrate is designed to work on any device, including desktops, tablets, and smartphones.

## Screenshots
![Login Screen](.github/assets/1.png)
![Dashboard](.github/assets/2.png)
![Item View](.github/assets/3.png)
![Create Item](.github/assets/9.png)
![Search](.github/assets/8.png)

## Quick Start

Configuration options are documented in the [upstream docs](https://homebox.software/en/quick-start/).

```bash
# Save pepper to local file
openssl rand -base64 48 > hbox.pepper
chmod 400 hbox.pepper
# If using the rootless or hardened image, ensure data 
# folder has correct permissions
mkdir -p /path/to/data/folder
chown 65532:65532 -R /path/to/data/folder
docker run -d \
  --name homecrate \
  --restart unless-stopped \
  --publish 3100:7745 \
  --env TZ=Europe/Bucharest \
  --env HBOX_AUTH_API_KEY_PEPPER=$(cat hbox.pepper) \
  --volume /path/to/data/folder/:/data \
  ghcr.io/frozenbug-dev/homecrate:latest
# ghcr.io/frozenbug-dev/homecrate:latest-rootless
# ghcr.io/frozenbug-dev/homecrate:latest-hardened
```

### Upgrading from `ghcr.io/frozenbug-dev/homebox`

This project used to be called Homebox. To upgrade, switch the image to `ghcr.io/frozenbug-dev/homecrate` and keep the same `/data` volume.

- **SQLite:** on first start, `/data/homebox.db` is renamed to `/data/homecrate.db`. If you set `HBOX_DATABASE_SQLITE_PATH` yourself, nothing is renamed.
- **Settings:** `HBOX_*` environment variables and `HB.*` CSV columns are unchanged.
- **Search:** the default Meilisearch index is now `homecrate_entities`. Set `HBOX_SEARCH_MEILISEARCH_INDEX=homebox_entities` to keep the old one, or let it rebuild.
- **Tracing:** the default OpenTelemetry service name is now `homecrate`.

## Credits
- Original project by [@hay-kot](https://github.com/hay-kot)
- Logo by [@lakotelman](https://github.com/lakotelman)
