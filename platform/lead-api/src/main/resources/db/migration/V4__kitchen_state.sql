-- Per-tenant kitchen menu, per-item daily batch caps, and live booking counts.
-- Portable across PostgreSQL and H2 (PostgreSQL mode) for tests.

CREATE TABLE tenant_kitchen_state (
    tenant_id  VARCHAR(64) PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    state_json TEXT        NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);
