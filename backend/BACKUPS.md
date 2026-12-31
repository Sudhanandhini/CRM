# CRM database backups

Open **Backups** as a Super Admin (or a role given Backups on the Permissions page) to check status or download an encrypted archive. The backend checks at startup and every minute for a new day in India. It retries failures every 15 minutes. Keep the process running. A restart creates the current day's missing backup, but cannot recreate days missed during downtime.

Completed archives cover today and the previous six calendar days. Cleanup runs after success. Failed runs preserve earlier copies. Downloads and external copies have their own retention requirements.

## Deployment

- Use a private, persistent volume with hard link support for BACKUP_DIR. The default is backend/backups. Use separate directories for separate environments. Never serve this directory over HTTP.
- Set BACKUP_KEY to 32 random bytes encoded as 64 hexadecimal characters in the server secret manager, or preserve the automatically generated backend/.backup-key across deployments. **Store a separate secure copy of the key.** Losing the key prevents recovery. A changed key stops rotation to protect existing backups.
- Store encrypted copies separately from the database host for disaster recovery. Back up backend/uploads separately. Database archives contain file references only.
- This is a logical export of regular MongoDB collections and indexes. Writes during export can appear at different times across collections. Use database snapshots if point-in-time consistency is required.

## Recovery drill

Use an isolated host with the matching key and a private working directory. Run from the built backend folder. The output directory must be new.

```sh
node dist/unpack.js CRM-2026-12-24.vqbackup recovery
mongorestore --uri="mongodb://127.0.0.1:27017" --db=crm_recovery_test --stopOnError recovery
```

Replace the example filename with the downloaded archive. The first command verifies the archive and extracts plaintext BSON and index metadata. The second requires MongoDB Database Tools and an empty test database. Check record counts, indexes and document references before using the recovered data. Protect and securely remove plaintext files after the drill.
