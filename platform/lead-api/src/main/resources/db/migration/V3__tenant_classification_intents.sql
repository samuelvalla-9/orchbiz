-- Tenant-configurable classification intents; empty falls back to the platform default set.
ALTER TABLE tenants ADD COLUMN allowed_intents VARCHAR(2000) NOT NULL DEFAULT '';
