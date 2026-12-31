<div align="center">

<img src="img/app-dark.svg" width="80" alt="Immich Integration">

# Immich Integration for Nextcloud

**Browse your [Immich](https://immich.app) photo library directly inside Nextcloud.**  
Timeline, albums, people, map, explore — all seamlessly integrated.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](COPYING)
[![Nextcloud](https://img.shields.io/badge/Nextcloud-33%2B-0082C9?logo=nextcloud&logoColor=white)](https://nextcloud.com)
[![Immich](https://img.shields.io/badge/Immich-compatible-4AC37C)](https://immich.app)

</div>

---

## 📸 Screenshots

<table>
  <tr>
    <td align="center"><strong>Timeline</strong></td>
    <td align="center"><strong>Albums</strong></td>
    <td align="center"><strong>People</strong></td>
  </tr>
  <tr>
    <td><img src="screenshots/allmedia.png" alt="Timeline view" width="280"></td>
    <td><img src="screenshots/album.png" alt="Albums view" width="280"></td>
    <td><img src="screenshots/people.png" alt="People view" width="280"></td>
  </tr>
</table>

---

## ✨ Features

| Feature | Description |
| --- | --- |
| 🖼️ **Timeline & Years** | Lazy-loaded photo & video timeline grouped by date with smooth infinite scroll, square grid or masonry layout, and a **Timeline \| Years** mode (Years → Months → Month overview with two-way position keeping) |
| 📁 **Albums** | Browse owned and shared Immich albums with cover thumbnails; create, rename and delete albums, and share them with other Immich users (Viewer / Editor roles) |
| 🔗 **Sharing & Shared Links** | Create, copy, edit and revoke public Immich share links (expiration, password, custom slug, metadata/download/upload options) from the lightbox, selection toolbar, albums or the dedicated **Shared links** view |
| 📚 **Photo Stacks** | Stack count badges on tiles, lightbox stack strip with `Shift+Arrow` navigation, create or unstack selections, set the stack cover, or remove individual assets from a stack |
| 🗂️ **Folders** | Browse your library by original file-system folder structure (requires *Folder view* enabled in Immich settings) |
| 👤 **People** | Face recognition — explore your library by recognized person |
| 🤝 **Partners** | Browse libraries shared with you by Immich partners and optionally include them in your timeline |
| 🗺️ **Map** | Interactive map of all geotagged photos with cluster markers |
| 🕰️ **Memories** | Photos and videos from this day in earlier years, and birthdays of recognized people (Immich 3.3 or newer) |
| 🔍 **Explore, Places & Recently added** | Discovery hub (**People**, **Places**, **Memories**, **Recently added**) with dedicated **Places** (cities grouped by country) and **Recently added** views |
| 🔎 **Search** | Search by content (Immich's smart search), by people, or both; narrow by date, place, album, tag, folder, camera, photo/video, file name, description and text in the photo (OCR), all of which can be combined, with recent searches, or find similar photos from the lightbox |
| 🖼️ **Lightbox** | Full-screen viewer with keyboard navigation, pinch-to-zoom, EXIF metadata panel, editable descriptions and stack navigation |
| ⭐ **Favorites** | Mark and unmark photos as favorites directly from Nextcloud |
| 🗄️ **Archive** | Browse archived photos and videos; archive or unarchive a selection |
| 🔒 **Locked Folder** | Browse the Locked Folder after signing in to Immich and entering your PIN; move a selection in or out, or upload into it from Nextcloud Files (*Add to Immich Locked Folder*), which needs no PIN |
| 🗑️ **Delete** | Delete files from Immich (moved to trash if enabled) via lightbox or selection menu |
| ♻️ **Trash** | Browse deleted photos and videos and restore a selection or everything |
| 💾 **Save to Nextcloud** | Select photos and videos and save the originals directly to your Nextcloud Files with progress and cancellation |
| ⬆️ **Upload to Immich** | Send photos and videos from Nextcloud Files to Immich via the file action menu |
| ☑️ **Multi-select** | Select multiple assets (including *Select all*) across views for batch operations |
| 🌍 **Translations** | German, French, Spanish, Dutch, Portuguese and Polish included |
| ⚙️ **Settings & Instance Defaults** | Configure the Immich server URL per user and sign in with the Immich account (password or OAuth SSO) or an API key, with optional instance defaults and local-address allowlist via `occ` |

---

## 🔧 Requirements

- **Nextcloud** 33 or newer
- **PHP** 8.2 or newer
- A running [Immich](https://immich.app) instance (with API access enabled)

---

## 🚀 Installation

### Via Nextcloud App Store *(recommended)*

1. Open **Nextcloud → Apps → Search** for `Immich Integration`
2. Click **Install**

### Via Release Tarball (manual)

1. Download `integration_immich.tar.gz` from the [latest release](https://github.com/xXRoxXeRXx/integration_immich/releases/latest)
2. Extract into your Nextcloud `apps/` directory:
   ```bash
   tar -xzf integration_immich.tar.gz -C /path/to/nextcloud/apps/
   ```
3. Enable the app:
   ```bash
   php occ app:enable integration_immich
   ```

---

## ⚙️ Configuration

1. Open **Nextcloud → Personal Settings → Immich Integration**
2. Enter your **Immich server URL** (e.g. `https://photos.example.com`)
3. Choose how to sign in:
   - **Immich account**: sign in with your e-mail and password, or with single sign-on when
     Immich uses OAuth. The sign-in saves the server URL too.
   - **API key**: enter a key from Immich's *Account Settings → API Keys*, then click
     **Test connection** to verify and **Save**
4. The **Immich** entry now appears in the Nextcloud top navigation

### 🏢 Defaults for an instance *(optional)*

When most people on an instance use the same Immich server, an administrator can suggest it,
and the sign-in with the Immich account, with `occ`:

```bash
occ config:app:set integration_immich default_server_url --value="https://photos.example.com"
occ config:app:set integration_immich default_auth_method --value="account"
```

People who have saved no connection yet then find the server URL filled in and **Immich account**
selected. They can change both, and each person still signs in to their own account: nothing is
saved until they do. With `default_auth_method` set to `account`, opening the settings asks the
default server which sign-ins it offers. Existing settings keep their values. `default_auth_method` is `account` or
`api_key` (the default); `occ config:app:delete integration_immich default_server_url` removes a
default.

### 🏠 Immich on a local address *(optional)*

Nextcloud refuses requests to private and local addresses (e.g. `192.168.x.x`, or a host that
resolves to one through split DNS). Instead of turning that protection off for everything with
`allow_local_remote_servers`, an administrator can allow it for trusted Immich servers only:

```bash
# One or more servers (index 0, 1, ...)
occ config:system:set integration_immich httpclient.allowlocal 0 --value="https://photos.example.lan"
# Or: the server set as default_server_url (see above)
occ config:system:set integration_immich httpclient.allowlocal --value=true --type=boolean
```

In `config.php` this is `'integration_immich' => ['httpclient.allowlocal' => ['https://photos.example.lan']]`
or `=> true`. It is kept in `config.php`, so Nextcloud All-in-One keeps it on a restart, unlike
`allow_local_remote_servers`. Servers match by scheme, host and port; requests to any other
server still go through Nextcloud's protection, because each person can enter their own server
URL. `occ config:system:delete integration_immich httpclient.allowlocal` removes it.

### 👤 Sign-in with the Immich account

Instead of an API key, the integration can use a sign-in to your Immich account:

- Nextcloud keeps the session's token, encrypted, in your settings; never your password. It
  shows in Immich's list of devices (*Account Settings → Authorized devices*) as *Nextcloud*.
- The **Locked Folder** then asks only for your PIN: each browser gets a session of its own made
  from the account's (`POST /api/sessions`, without credentials), so that the PIN opens the folder
  in that browser alone, and signing out of Nextcloud there signs that session out.
- **Sign out of Immich** in the settings signs the account out of Immich, and with it the Locked
  Folder's sessions made from it. A saved API key is used again afterwards. Saving another server
  URL signs the account out as well.
- Single sign-on returns to the same address as the Locked Folder's (see below), so an identity
  provider that allows that one needs nothing more.
- No permissions to choose: a session may do what the account may.

### 🔑 Required Immich API Key Permissions

When creating an API key in Immich (*Account Settings → API Keys → New API key*), the following permissions are required:

| Permission | Used for |
| --- | --- |
| `album.create` | Create new albums |
| `album.delete` | Delete albums |
| `album.read` | List all albums and album contents |
| `album.update` | Rename albums |
| `albumAsset.create` | Add assets to albums |
| `albumAsset.delete` | Remove assets from albums |
| `albumUser.create` | Share albums with other Immich users |
| `albumUser.delete` | Remove users from albums or leave shared albums |
| `albumUser.update` | Change Viewer / Editor roles of album members |
| `asset.delete` | Delete assets from Immich (moves to trash if enabled) and restore them from the trash |
| `asset.download` | Download originals and archives to Nextcloud |
| `asset.read` | Timeline, asset details, EXIF metadata, search, Explore, Places, Recently added |
| `asset.update` | Mark / unmark favorites, edit descriptions, archive, move into the Locked Folder |
| `asset.upload` | Upload files from Nextcloud to Immich |
| `asset.view` | Thumbnails and video streaming |
| `folder.read` | Browse the folder structure in the Folders view (requires *Administration → Features → Folder view* enabled in Immich) |
| `map.read` | Load map markers for the Map view |
| `memory.read` | Show the memories of the day |
| `partner.read` | List partners and browse libraries shared with you |
| `person.read` | List recognized people and their thumbnails |
| `sharedLink.create` | Create public share links for assets and albums |
| `sharedLink.delete` | Revoke public share links |
| `sharedLink.read` | List and inspect public share links |
| `sharedLink.update` | Edit public share link settings |
| `stack.create` | Create photo stacks |
| `stack.delete` | Unstack (dissolve) photo stacks |
| `stack.read` | Load stack members in the lightbox |
| `stack.update` | Set stack cover or remove a single asset from a stack |
| `tag.read` | List your tags for the tag filter of the Search view |
| `user.read` | Identify the current user and list Immich users when sharing albums |

> **Tip:** Immich lets you create multiple API keys with different scopes. Creating a dedicated key for the Nextcloud integration (with only the permissions above) is recommended over using a full-access key.
>
> The connection validation on the settings page (`POST /auth/validateToken`) does not require any additional permission — it works with any valid API key.

### 🔒 Locked Folder

Immich opens its Locked Folder only to a signed-in session unlocked with the person's PIN, never
to an API key. With an API key, the **Locked Folder** view therefore asks once for an Immich
sign-in (e-mail and password, or single sign-on when Immich uses OAuth), then for the PIN (signed
in with the account in the settings, it asks for the PIN alone):

- The session's token is kept encrypted in the person's Nextcloud session only (never in the
  database). It is used for the Locked Folder alone, and only when it belongs to the same Immich
  account as the API key.
- **Lock** locks the folder again; the PIN alone opens it until the person signs out of Nextcloud
  or chooses **Sign out of Immich**. Immich also locks it after 15 minutes without use; the view
  then hides the folder's photos and videos and asks for the PIN again. A save into Nextcloud that
  the lock interrupts keeps the files it saved and leaves the rest selected for the next try.
- The session shows in Immich's list of devices (*Account Settings → Authorized devices*) as
  *Nextcloud*.
- Putting files into the Locked Folder (the selection's *Move to Locked Folder*, the Files action
  *Add to Immich Locked Folder*) works with the API key alone, without a PIN.
- **Single sign-on** returns to Nextcloud, so the identity provider must allow this redirect URI
  for Immich's OAuth client (the dialog and the settings show the exact address):
  `https://<nextcloud>/apps/integration_immich/api/v1/locked/oauth/callback`
  (with `/index.php` before `/apps` when Nextcloud has no pretty URLs).

---

## 🛠️ Development

```bash
npm install
npm run test:unit  # frontend unit and lifecycle tests
npm run dev      # development build (unminified)
npm run watch    # watch mode with hot rebuild
npm run build    # production build
```

The app uses **Vue 3** + **Pinia** for state management and the official `@nextcloud/*` component libraries.

---

## 🤝 Contributing

Pull requests and bug reports are welcome!  
Please open an [issue](https://github.com/xXRoxXeRXx/integration_immich/issues) for feature requests or bug reports.

---

## 📄 License

This project is licensed under the [AGPL-3.0-or-later](COPYING) license.
