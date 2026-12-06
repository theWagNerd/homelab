# homelab

Configuration, scripts and documentation for my homelab. This repo is a record and a reference only: nothing here is deployed automatically. Changes are applied to the lab by hand.

## Layout

| Path | Contents |
|---|---|
| `docs/` | Supporting documents: backup philosophy, network notes |
| `docs/decisions/` | Short notes on why something is set up the way it is |
| `hosts/pve/` | Proxmox node **pve** (NUC5i5MYBE, 192.168.1.250): `/etc/pve/lxc/*.conf`, fstab, network interfaces |
| `hosts/pve2/` | Proxmox node **pve2** (Bosgame B95 N95, 192.168.1.251): as above |
| `services/` | One folder per LXC/VM, e.g. `services/105-adsb/`: compose files, service configs |
| `scripts/` | Scripts that run in the lab or on the laptop |

The two Proxmox nodes are standalone, not clustered.

## Secrets: never commit them

Credentials must never go into this repo. That covers passwords, API keys, OAuth tokens, VPN configs and meter keys. A private repo is not the right place for secrets, and anything committed stays in the git history even after the file is deleted.

- Real secret files (`.env`, `token.json`, `*.ovpn` …) are excluded by `.gitignore`.
- Commit a `.env.example` with placeholder values in place of each real `.env`.
- If a config file mixes settings and secrets, replace the secret with a placeholder such as `<SECRET:surfshark-password>` before committing.
- A [gitleaks](https://github.com/gitleaks/gitleaks) pre-commit hook scans every commit and refuses any that contains a secret. See the setup steps below.

## Workflow

- The laptop is the only machine with push access to this repo. Configs are copied from the hosts to the laptop (scp, or by hand) and committed from there. No lab host holds GitHub credentials.
- Claude may read this repo and propose changes as pull requests. Merging is done by me.

## One-time setup on the laptop

```powershell
# Requires Python and Git for Windows
pip install pre-commit
cd <path-to>\homelab
pre-commit install          # installs the gitleaks hook into .git/hooks
pre-commit run --all-files  # optional: scan everything once
```
