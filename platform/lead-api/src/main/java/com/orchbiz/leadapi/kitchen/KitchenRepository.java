package com.orchbiz.leadapi.kitchen;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/** Scoped per tenant_id so each client's menu, caps, and bookings stay isolated. */
@Repository
public class KitchenRepository {

    public record KitchenRow(String tenantId, String stateJson, OffsetDateTime updatedAt) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public KitchenRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<KitchenRow> find(String tenantId) {
        return jdbc.query(
                "SELECT tenant_id, state_json, updated_at FROM tenant_kitchen_state WHERE tenant_id = :tenantId",
                new MapSqlParameterSource("tenantId", tenantId),
                this::map).stream().findFirst();
    }

    public Optional<KitchenRow> findForUpdate(String tenantId) {
        return jdbc.query(
                "SELECT tenant_id, state_json, updated_at FROM tenant_kitchen_state WHERE tenant_id = :tenantId FOR UPDATE",
                new MapSqlParameterSource("tenantId", tenantId),
                this::map).stream().findFirst();
    }

    public KitchenRow upsert(String tenantId, String stateJson, OffsetDateTime now) {
        MapSqlParameterSource p = new MapSqlParameterSource()
                .addValue("tenantId", tenantId)
                .addValue("stateJson", stateJson)
                .addValue("now", now);
        int updated = jdbc.update("""
                UPDATE tenant_kitchen_state
                SET state_json = :stateJson, updated_at = :now
                WHERE tenant_id = :tenantId""", p);
        if (updated == 0) {
            jdbc.update("""
                    INSERT INTO tenant_kitchen_state (tenant_id, state_json, updated_at)
                    VALUES (:tenantId, :stateJson, :now)""", p);
        }
        return new KitchenRow(tenantId, stateJson, now);
    }

    private KitchenRow map(ResultSet rs, int row) throws SQLException {
        return new KitchenRow(
                rs.getString("tenant_id"),
                rs.getString("state_json"),
                rs.getObject("updated_at", OffsetDateTime.class));
    }
}
