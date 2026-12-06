# Backup philosophy

> **Draft for Paul to correct.** Section 2 lists only what has been recorded. Anything not recorded is marked **unknown** and is not assumed. Section 1 is a set of *proposed* principles: keep, change or delete them.

## 1. Principles (proposed)

1. **3-2-1:** at least three copies of anything that matters, on two different kinds of storage, with one copy off-site.
2. **Replication is not backup.** A sync or replica copies deletions and corruption as faithfully as good data. Examples are Nebula Sync between the Pi-holes and NFS shares. It gives availability, not recoverability.
3. **A backup isn't proven until a restore has been tested.** Each item in the inventory below should carry the date of its last test restore.
4. **Back up data, record configuration.** Services can be rebuilt from the configs in this repo. Data (photos, documents, databases) cannot be rebuilt and gets real backups.
5. **Secrets are backed up, but never here.** Credentials are kept out of git (see README), so they need their own backup. **Unknown:** where that is (password manager?).
6. **Rank by irreplaceability.** Photos and documents first, then service state (Home Assistant, databases), then anything that can be re-downloaded or rebuilt.

## 2. Current inventory (recorded facts only)

| What | Where it lives | Backup | Off-site | Last test restore |
|---|---|---|---|---|
| Laptop files | Laptop | Windows File History to QNAP `\\192.168.1.222\homes\P\Backup` (drive U:) | **Unknown** | **Unknown** |
| Immich photo library | USB 2TB SSD, NFS-mounted at `/mnt/qBprim/immich/` | Nightly rsync to QNAP at 03:00 | Amazon Photos | **Unknown** |
| Immich database | Immich server (192.168.1.12) | Nightly dump at 02:00, 14 kept on a rolling basis | **Unknown** (whether the dumps are included in the rsync) | **Unknown** |
| Paperless-NGX documents | LXC 107, `/mnt/sata1tb/paperless/` | Cron job exists, **but its path needed updating to `/mnt/sata1tb/paperless/media/`** (as of Aug 2026; current status unknown) | **Unknown** | **Unknown** |
| Nextcloud | LXC 107, `/mnt/sata1tb` | **Unknown** (may be disabled) | n/a | n/a |
| Home Assistant OS | VM, 192.168.1.13 | **Unknown** | **Unknown** | **Unknown** |
| Proxmox guests (LXC/VM) | pve, pve2 | **Unknown** (vzdump? Proxmox Backup Server? none?) | **Unknown** | **Unknown** |
| Pi-hole config | .10, replicated to .247 | Replica only (Nebula Sync, one-way, partial). Not a backup, see principle 2 | No | n/a |
| emonPi / emonCMS data | 192.168.1.244 | **Unknown** | **Unknown** | **Unknown** |
| QNAP NAS itself | 192.168.1.222 | **Unknown** (it holds several of the backups above) | **Unknown** | **Unknown** |
| Configs, scripts, docs | This repo | Git history, copy on GitHub and on the laptop | GitHub | n/a |

Supporting scripts: `Compare-Backup.ps1` and `Backup-Inventory.ps1`. **Their purpose isn't recorded yet.** To be described and added to `scripts/`.

## 3. Open questions / gaps

- **Is the Immich library on the pve host or elsewhere?** It's recorded as a "USB 2TB SSD NFS-mounted at `/mnt/qBprim/immich/`". Separately, `qBprim` is recorded as a local ext4 disk on the pve host. Are these the same disk?
- **Was the Paperless backup cron path ever fixed?**
- **Where does the QNAP fit?** It's the backup target for the laptop and for Immich. Does anything back up the QNAP, and is any of it off-site apart from Amazon Photos?
- **Proxmox guest backups:** is anything in place?
- **Home Assistant:** are its built-in backups enabled, and where do they go?
- **Restore tests:** has any restore been tested?
