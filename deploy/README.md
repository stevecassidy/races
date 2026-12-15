# Deployment Guide: Single Droplet (Django + PostgreSQL)

This directory contains **Terraform** infrastructure code and **Ansible** server configuration to deploy the cabici Django application on a single DigitalOcean Droplet with a persistent volume for data.

## Architecture

- **Droplet**: Ubuntu 24.04 running Docker + Docker Compose + Nginx
- **Database**: PostgreSQL inside a Docker container
- **Persistent Storage**: DO Volume mounted at `/mnt/cabici-data` (Postgres data + media uploads + static files)
- **Reverse Proxy**: Nginx on the host (outside Docker) proxying to Gunicorn
- **SSL**: Let's Encrypt via Certbot
- **Static/Media Files**: Nginx serves `/static/` and `/media/` directly from the volume; everything else proxied to Django

## Prerequisites

- [Terraform](https://developer.hashicorp.com/terraform/downloads) >= 1.5
- [Ansible](https://docs.ansible.com/ansible/latest/installation_guide/index.html) >= 2.15
- A DigitalOcean account and API token
- An SSH public key [uploaded to DigitalOcean](https://cloud.digitalocean.com/account/security)
- A domain or subdomain pointing at the Droplet (for Certbot / HTTPS)

## Directory Layout

```
deploy/
├── README.md
├── docker-compose.production.yml
├── terraform/
│   ├── main.tf               -- Droplet, Volume, Firewall
│   ├── variables.tf
│   ├── outputs.tf
│   ├── provider.tf
│   ├── backend.tf            -- Remote state template (optional)
│   └── terraform.tfvars      -- NOT committed; see .tfvars.example
└── ansible/
    ├── inventory.ini         -- Generated after terraform apply
    ├── inventory.ini.example
    ├── playbook.yml
    ├── requirements.yml
    ├── group_vars/
    │   ├── all.yml           -- Plain variables
    │   └── all.yml.vault     -- Encrypted secrets (not committed)
    └── roles/
        ├── base/             -- System packages
        ├── docker/           -- Docker CE + Compose plugin
        ├── volume/           -- Format & mount DO Volume
        ├── app/              -- Clone repo, env file, start containers
        ├── nginx/            -- Reverse proxy
        └── certbot/          -- SSL certificate
```

## 1. Provision Infrastructure (Terraform)

```bash
cd deploy/terraform
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your DO token, SSH key name, and domain
terraform init
terraform plan
terraform apply
```

After apply finishes, note the **droplet_ip** output.

If you set `domain_name`, Terraform will also create the DNS zone and an A record
pointing to the Droplet (your domain's nameservers must be delegated to
DigitalOcean for this to resolve).

### Remote State (Recommended)

To store state in a DO Space, create `backend.tf`:

```hcl
terraform {
  backend "s3" {
    endpoint                    = "https://syd1.digitaloceanspaces.com"
    bucket                      = "your-state-bucket"
    key                         = "cabici/terraform.tfstate"
    region                      = "us-east-1"
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    use_path_style              = true
  }
}
```

## 2. Generate Ansible Inventory

```bash
cd deploy/terraform
terraform output -raw droplet_ip > ../ansible/inventory.ini
# Or manually create deploy/ansible/inventory.ini:
# [cabici]
# <droplet_ip>
# [cabici:vars]
# ansible_user=root
# ansible_python_interpreter=/usr/bin/python3
```

## 3. Configure Secrets (Ansible)

Edit `deploy/ansible/group_vars/all.yml` and set your domains and non-secret values.

To serve the app on multiple domains (aliases), list them all in `app_domains`.
The first entry is automatically treated as the primary domain (used for the
Let's Encrypt certificate path). Nginx will serve all of them, Certbot will
obtain a single certificate covering every domain, and `DJANGO_ALLOWED_HOSTS`
is generated automatically from the list:

```yaml
app_domains:
  - cabici.example.com      # first entry = primary domain (cert path)
  - www.cabici.example.com
default_from_email: "noreply@cabici.example.com"
```

For Terraform DNS, set `domain_name` for the primary domain and `domain_aliases`
in `terraform.tfvars` for any additional domains:

```hcl
domain_name    = "cabici.example.com"
domain_aliases = ["otherdomain.org", "www.cabici.example.com"]
```

Each full external domain (e.g. `otherdomain.org`) gets its own DNS zone on
DigitalOcean plus an `@` A record. Subdomains of the primary domain
(e.g. `www.cabici.example.com`) are created as A records inside the primary
zone. In all cases the domain's nameservers must be delegated to DigitalOcean.

**Sensitive values** (passwords, API keys) should be encrypted with Ansible Vault:

```bash
cd deploy/ansible
ansible-vault create group_vars/all.yml.vault
```

Key secrets to set (they are SOPS-encrypted via `sops-push.sh`):
- `django_secret_key` — generate with `openssl rand -base64 50`
- `db_password` — strong PostgreSQL password
- `mailgun_api_key` and `mailgun_sender_domain` — for Mailgun email delivery
- `aws_access_key_id` and `aws_secret_access_key` — DO **Spaces** access keys (not the DO API token) for S3 backups
- `s3_bucket`, `s3_prefix`, `s3_endpoint` — backup destination
- `geoposition_google_maps_api_key` — if using maps

## 4b. Backups

The `backup` Ansible role deploys `deploy/scripts/backup-postgres-to-s3.sh` to
the Droplet as `/usr/local/bin/backup-postgres-to-s3.sh`, writes the Spaces
credentials to `/etc/cabici/backup.env` (mode 0600), and installs a daily
cron job. Backups land in `s3://<s3_bucket>/<s3_prefix>/`.

Both backup and restore scripts automatically source `/etc/cabici/backup.env`
if it exists, so no manual `. /etc/cabici/backup.env` is needed.

To restore, copy `deploy/scripts/restore-postgres-from-s3.sh` to the Droplet
and run it:

```bash
ssh root@<droplet_ip>
cp /opt/cabici/deploy/scripts/restore-postgres-from-s3.sh /usr/local/bin/
/usr/local/bin/restore-postgres-from-s3.sh
```

## 4. Configure Server (Ansible)

Install required Ansible collections:

```bash
cd deploy/ansible
ansible-galaxy collection install -r requirements.yml
```

Only `ansible.posix` (for the volume mount module) is required.
The playbook uses standard `ansible.builtin` modules and raw `docker` CLI
to avoid dependency on the `community.docker` collection.

Run the playbook:

```bash
ansible-playbook -i inventory.ini playbook.yml
# If using vault:
# ansible-playbook -i inventory.ini playbook.yml --ask-vault-pass
```

This will:
1. Update system packages
2. Install Docker + Docker Compose
3. Format and mount the DO Volume at `/mnt/cabici-data`
4. Clone the application repository
5. Create the production environment file
6. Build and start the app with Docker Compose
7. Run Django migrations and collectstatic automatically
8. Install and configure Nginx as a reverse proxy
9. Obtain an SSL certificate via Certbot

## 5. Post-Deploy

After the playbook completes, the app should be available at your domain over HTTPS.

The `docker-compose.production.yml` declares `name: cabici`, so all
`docker compose` commands automatically use the correct project name
regardless of which directory you run them from.

To create a superuser or run management commands:

```bash
ssh root@<droplet_ip>
cd /opt/cabici
docker compose -f deploy/docker-compose.production.yml exec web python bin/production.py createsuperuser
```

### Viewing logs

All application logs (Django, Gunicorn access/error, and anything printed to
stdout) go to the container's stdout/stderr, so:

```bash
cd /opt/cabici

# everything, follow
docker compose -f deploy/docker-compose.production.yml logs -f

# just the Django/Gunicorn container
docker compose -f deploy/docker-compose.production.yml logs -f web

# last 200 lines with timestamps
docker compose -f deploy/docker-compose.production.yml logs --tail 200 -t web

# search for tracebacks
docker compose -f deploy/docker-compose.production.yml logs --no-color web | grep -A 30 Traceback
```

The container is named `cabici-web` (the compose project is `cabici`), so
`docker logs -f cabici-web` works too — note that `docker logs cabici` will
not, there is no container with that name.

Logs are rotated by Docker (`json-file`, 20MB x 5 files per container).

To turn up the verbosity temporarily, set `DJANGO_LOG_LEVEL=DEBUG` (and
optionally `DJANGO_DB_LOG_LEVEL=DEBUG` to log every SQL statement) in
`/opt/cabici/.env.production` and restart:

```bash
docker compose -f deploy/docker-compose.production.yml up -d web
```

Remember to set it back to `INFO` afterwards, or set `django_log_level` in
`deploy/ansible/group_vars/all.yml` and re-run the playbook.

Note: with `DEBUG=0`, Django's *built in* console logging is disabled by its
`require_debug_true` filter; `races/settings/base.py` defines its own `console`
handler so that errors are always logged regardless of `DEBUG`.

## 5b. Ongoing Maintenance

The Droplet handles OS maintenance automatically in two layers:

1. **Security patches** — `unattended-upgrades` (installed by the `base` role)
   runs daily via systemd timer and auto-reboots at 04:00 if needed.
2. **Full upgrades + app updates** — re-run the Ansible playbook periodically
   (e.g. monthly):

   ```bash
   cd deploy/ansible
   ./deploy/scripts/sops-pull.sh
   ansible-playbook -i inventory.ini playbook.yml
   ```

   This runs `apt upgrade: dist`, updates Docker images, and reapplies all
   configuration idempotently.

## 6. Backing Up Data

The DO Volume holds everything persistent. You should additionally back up the database:

```bash
# On the Droplet, run via cron daily
docker compose -f /opt/cabici/deploy/docker-compose.production.yml exec -T db pg_dump -U cabici cabici > /mnt/cabici-data/backups/cabici-$(date +%Y%m%d).sql
```

## 7. Recovering / Rebuilding the Droplet

Because data lives on the Volume (not the Droplet), you can safely rebuild:

1. `terraform destroy -target digitalocean_droplet.app`
2. `terraform apply` (creates a new Droplet and re-attaches the same Volume)
3. `ansible-playbook -i inventory.ini playbook.yml`

The database, media uploads, and collected static files will remain intact.

## Updating the Application

Push code to the repository, then on the Droplet:

```bash
ssh root@<droplet_ip>
cd /opt/cabici
git pull
docker compose -f deploy/docker-compose.production.yml up -d --build
```

Or automate via GitHub Actions / CI that SSHs in and runs the same commands.
