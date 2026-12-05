# Security and privacy

Device tokens authorize access to your charger. Treat them like passwords. Do not publish tokens, Xiaomi credentials, HA access tokens, complete Bluetooth addresses, `.storage` files, configuration backups, databases or unredacted logs/screenshots.

## Reporting a vulnerability

Do not put exploit details or credentials in public issues. If GitHub offers **Security → Report a vulnerability**, use that private channel. Otherwise open an issue containing only a request for a private reporting channel, with no sensitive details. This project does not publish a security-response SLA.

Report the affected integration/HA versions, impact and minimal reproduction using synthetic data. If a credential has already leaked, remove it from public attachments and rotate/revoke it through the system that issued it; deleting a post or commit alone does not invalidate a secret.

## Scope

The current release line is 0.1.1 experimental; reproducible software tests target HA 2026.11.3. Other versions are not a promised support matrix. The integration communicates locally with the charger, but local token import reads existing owner-installed Xiaomi integration caches. Protect your HA configuration and backups accordingly. The integration is not a charging-safety interlock.
