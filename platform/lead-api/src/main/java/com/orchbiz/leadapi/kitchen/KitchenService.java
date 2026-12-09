package com.orchbiz.leadapi.kitchen;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.orchbiz.leadapi.config.OrchbizProperties;
import com.orchbiz.leadapi.lead.ApiException;
import com.orchbiz.leadapi.lead.Tenant;
import com.orchbiz.leadapi.lead.TenantRepository;

@Service
public class KitchenService {

    private static final Pattern TENANT_ID = Pattern.compile(Tenant.ID_PATTERN);
    private static final Pattern ITEM_ID = Pattern.compile("^[a-z0-9][a-z0-9-]{0,79}$");
    private static final Pattern ISO_DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final Pattern ASSET_PATH = Pattern.compile("^assets/[a-zA-Z0-9._/-]+$");
    private static final int MAX_ITEMS = 50;
    private static final int MAX_DATES = 180;
    private static final int MAX_DAILY_CAP = 200;
    private static final int MAX_BOOKED = 1000;
    private static final int MAX_PRICE_INR = 50_000;

    public record KitchenView(
            boolean configured,
            Map<String, Map<String, Integer>> dateItemCaps,
            Map<String, Map<String, Integer>> bookedByDateItem,
            List<KitchenMenuItem> menuItems,
            String updatedAt) {
    }

    private final TenantRepository tenants;
    private final KitchenRepository kitchen;
    private final OrchbizProperties properties;
    private final ObjectMapper json;
    private final Clock clock;

    public KitchenService(TenantRepository tenants, KitchenRepository kitchen, OrchbizProperties properties,
                          ObjectMapper json, Clock clock) {
        this.tenants = tenants;
        this.kitchen = kitchen;
        this.properties = properties;
        this.json = json;
        this.clock = clock;
    }

    public KitchenView getState(String tenantId) {
        requireActiveTenant(tenantId);
        return kitchen.find(tenantId)
                .map(row -> {
                    KitchenStatePayload parsed = readState(row.stateJson());
                    return new KitchenView(
                            true,
                            parsed.dateItemCaps(),
                            parsed.bookedByDateItem(),
                            parsed.menuItems(),
                            row.updatedAt().toString());
                })
                .orElseGet(() -> new KitchenView(false, Map.of(), Map.of(), List.of(), null));
    }

    public void verifyPasscode(String tenantId, String presentedPasscode) {
        requireActiveTenant(tenantId);
        requireValidPasscode(presentedPasscode);
    }

    @Transactional
    public KitchenView saveState(String tenantId, String presentedPasscode, KitchenStatePayload raw) {
        requireActiveTenant(tenantId);
        requireValidPasscode(presentedPasscode);
        KitchenStatePayload clean = validateAndSanitize(raw);
        OffsetDateTime now = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC);
        KitchenRepository.KitchenRow saved = kitchen.upsert(tenantId, writeState(clean), now);
        return new KitchenView(
                true,
                clean.dateItemCaps(),
                clean.bookedByDateItem(),
                clean.menuItems(),
                saved.updatedAt().toString());
    }

    /**
     * When a tenant has persisted kitchen state and a submitted lead includes delivery_date + items_json,
     * enforce per-item availability, daily batch caps, and authoritative server menu prices atomically,
     * then increment bookedByDateItem in the same transaction.
     */
    @Transactional
    public void reserveOrderFromLead(String tenantId, Map<String, Object> fields) {
        Optional<KitchenRepository.KitchenRow> existing = kitchen.findForUpdate(tenantId);
        if (existing.isEmpty()) {
            return;
        }
        Object rawDate = fields.get("delivery_date");
        Object rawItemsJson = fields.get("items_json");
        if (!(rawDate instanceof String dateStr) || !(rawItemsJson instanceof String itemsJson)
                || dateStr.isBlank() || itemsJson.isBlank()) {
            return;
        }
        String deliveryDate = dateStr.trim();
        if (!ISO_DATE.matcher(deliveryDate).matches()) {
            throw ApiException.validation(Map.of("delivery_date", "invalid ISO date"));
        }

        List<Map<String, Object>> lines = parseOrderLines(itemsJson);
        if (lines.isEmpty()) {
            throw ApiException.validation(Map.of("items_json", "must contain at least one item"));
        }

        KitchenStatePayload state = readState(existing.get().stateJson());
        Map<String, KitchenMenuItem> itemsById = new LinkedHashMap<>();
        for (KitchenMenuItem item : state.menuItems()) {
            itemsById.put(item.id(), item);
        }

        Map<String, Integer> requestedByItem = new LinkedHashMap<>();
        for (Map<String, Object> line : lines) {
            Object rawId = line.get("id");
            Object rawQty = line.get("qty");
            if (!(rawId instanceof String id) || id.isBlank() || !(rawQty instanceof Number qtyNum)) {
                throw ApiException.validation(Map.of("items_json", "each item requires id and qty"));
            }
            int qty = qtyNum.intValue();
            if (qty <= 0 || qty > MAX_DAILY_CAP) {
                throw ApiException.validation(Map.of("items_json", "invalid quantity for " + id));
            }
            requestedByItem.merge(id.trim(), qty, Integer::sum);
        }

        Map<String, Integer> dayCaps = state.dateItemCaps().getOrDefault(deliveryDate, Map.of());
        Map<String, Integer> dayBooked = new LinkedHashMap<>(
                state.bookedByDateItem().getOrDefault(deliveryDate, Map.of()));

        int expectedTotalInr = 0;
        for (Map.Entry<String, Integer> entry : requestedByItem.entrySet()) {
            String itemId = entry.getKey();
            int qty = entry.getValue();
            KitchenMenuItem item = itemsById.get(itemId);
            if (item == null || !item.visible() || !item.inStock()) {
                throw new ApiException(HttpStatus.CONFLICT, "kitchen_item_unavailable",
                        Map.of(itemId, "This item is no longer available. Please refresh the menu."));
            }
            int cap = dayCaps.containsKey(itemId) ? dayCaps.get(itemId) : item.dailyCap();
            int booked = Math.max(0, dayBooked.getOrDefault(itemId, 0));
            int remaining = Math.max(0, cap - booked);
            if (qty > remaining) {
                throw new ApiException(HttpStatus.CONFLICT, "kitchen_cap_exceeded",
                        Map.of(itemId, "Only " + remaining + " left for " + item.name() + " on " + deliveryDate));
            }
            if (item.maxQty() > 0 && qty > item.maxQty()) {
                throw new ApiException(HttpStatus.CONFLICT, "kitchen_cap_exceeded",
                        Map.of(itemId, "Maximum " + item.maxQty() + " per order for " + item.name()));
            }
            expectedTotalInr += qty * item.priceInr();
            dayBooked.put(itemId, booked + qty);
        }

        Object rawTotal = fields.get("total_inr");
        if (rawTotal instanceof Number totalNum) {
            if (Math.round(totalNum.doubleValue()) != expectedTotalInr) {
                throw new ApiException(HttpStatus.CONFLICT, "kitchen_price_mismatch",
                        Map.of("total_inr", "Menu prices were updated. Please refresh and review your total."));
            }
        }

        Map<String, Map<String, Integer>> nextBooked = new LinkedHashMap<>();
        state.bookedByDateItem().forEach((date, map) -> nextBooked.put(date, new LinkedHashMap<>(map)));
        nextBooked.put(deliveryDate, dayBooked);

        KitchenStatePayload updated = new KitchenStatePayload(
                state.dateItemCaps(),
                nextBooked,
                state.menuItems());
        OffsetDateTime now = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC);
        kitchen.upsert(tenantId, writeState(updated), now);
    }

    private void requireActiveTenant(String tenantId) {
        if (tenantId == null || !TENANT_ID.matcher(tenantId).matches()) {
            throw ApiException.validation(Map.of("tenantId", "invalid"));
        }
        tenants.find(tenantId).filter(Tenant::active)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "tenant_not_accepting_leads"));
    }

    private void requireValidPasscode(String presented) {
        if (!properties.kitchenPasscodeEnabled()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "kitchen_controls_disabled");
        }
        String candidate = presented == null ? "" : presented.trim();
        boolean ok = !candidate.isEmpty() && MessageDigest.isEqual(
                candidate.getBytes(StandardCharsets.UTF_8),
                properties.kitchenPasscode().trim().getBytes(StandardCharsets.UTF_8));
        if (!ok) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "invalid_passcode");
        }
    }

    private KitchenStatePayload validateAndSanitize(KitchenStatePayload raw) {
        if (raw == null) {
            throw ApiException.validation(Map.of("body", "required"));
        }
        Map<String, String> errors = new LinkedHashMap<>();
        List<KitchenMenuItem> cleanItems = new ArrayList<>();
        if (raw.menuItems() == null || raw.menuItems().isEmpty()) {
            errors.put("menuItems", "must contain at least 1 item");
        } else if (raw.menuItems().size() > MAX_ITEMS) {
            errors.put("menuItems", "max " + MAX_ITEMS + " items");
        } else {
            Set<String> seenIds = new LinkedHashSet<>();
            for (int i = 0; i < raw.menuItems().size(); i++) {
                KitchenMenuItem item = raw.menuItems().get(i);
                if (item == null) {
                    errors.put("menuItems[" + i + "]", "required");
                    continue;
                }
                String id = item.id() == null ? "" : item.id().trim().toLowerCase(Locale.ROOT);
                if (!ITEM_ID.matcher(id).matches()) {
                    errors.put("menuItems[" + i + "].id", "invalid item id");
                } else if (!seenIds.add(id)) {
                    errors.put("menuItems[" + i + "].id", "duplicate item id: " + id);
                }
                String name = item.name() == null ? "" : item.name().trim();
                if (name.length() < 2 || name.length() > 120) {
                    errors.put("menuItems[" + i + "].name", "must be 2-120 characters");
                }
                String desc = item.description() == null ? "" : item.description().trim();
                if (desc.length() > 500) {
                    errors.put("menuItems[" + i + "].description", "max 500 characters");
                }
                if (item.priceInr() < 1 || item.priceInr() > MAX_PRICE_INR) {
                    errors.put("menuItems[" + i + "].priceInr", "must be between 1 and " + MAX_PRICE_INR);
                }
                if (item.dailyCap() < 0 || item.dailyCap() > MAX_DAILY_CAP) {
                    errors.put("menuItems[" + i + "].dailyCap", "must be between 0 and " + MAX_DAILY_CAP);
                }
                if (item.maxQty() < 0 || item.maxQty() > 50) {
                    errors.put("menuItems[" + i + "].maxQty", "must be between 0 and 50");
                }
                String rawBadge = item.badge() == null ? "" : item.badge().trim();
                if (rawBadge.length() > 40) {
                    errors.put("menuItems[" + i + "].badge", "max 40 characters");
                }
                String badge = rawBadge.isEmpty() ? (item.inStock() ? "Available" : "Out of Stock") : rawBadge;
                if (item.inStock() && "Out of Stock".equals(badge)) {
                    badge = "Available";
                }
                String stockNote = item.stockNote() == null || item.stockNote().isBlank() ? null : item.stockNote().trim();
                if (stockNote != null && stockNote.length() > 160) {
                    errors.put("menuItems[" + i + "].stockNote", "max 160 characters");
                }
                if (item.inStock() && stockNote != null && stockNote.toLowerCase(Locale.ROOT).contains("sold out")) {
                    stockNote = null;
                }
                String imageUrl = sanitizeImageUrl(item.imageUrl());
                if (item.imageUrl() != null && !item.imageUrl().isBlank() && imageUrl == null) {
                    errors.put("menuItems[" + i + "].imageUrl", "must be an assets/... path or https:// URL");
                }
                cleanItems.add(new KitchenMenuItem(
                        id, name, desc, item.priceInr(), badge, item.inStock(), item.visible(),
                        item.dailyCap(), item.maxQty(), stockNote, imageUrl));
            }
        }

        Map<String, Map<String, Integer>> cleanCaps = validateNestedCounts(
                raw.dateItemCaps(), "dateItemCaps", MAX_DAILY_CAP, errors);
        Map<String, Map<String, Integer>> cleanBooked = validateNestedCounts(
                raw.bookedByDateItem(), "bookedByDateItem", MAX_BOOKED, errors);

        if (!errors.isEmpty()) {
            throw ApiException.validation(errors);
        }
        return new KitchenStatePayload(cleanCaps, cleanBooked, List.copyOf(cleanItems));
    }

    private Map<String, Map<String, Integer>> validateNestedCounts(
            Map<String, Map<String, Integer>> source, String fieldName, int maxValue, Map<String, String> errors) {
        if (source == null || source.isEmpty()) {
            return Map.of();
        }
        if (source.size() > MAX_DATES) {
            errors.put(fieldName, "max " + MAX_DATES + " dates");
            return Map.of();
        }
        Map<String, Map<String, Integer>> result = new LinkedHashMap<>();
        for (Map.Entry<String, Map<String, Integer>> dateEntry : source.entrySet()) {
            String dateKey = dateEntry.getKey() == null ? "" : dateEntry.getKey().trim();
            if (!ISO_DATE.matcher(dateKey).matches()) {
                errors.put(fieldName + "." + dateKey, "invalid ISO date key");
                continue;
            }
            Map<String, Integer> itemMap = dateEntry.getValue();
            if (itemMap == null) {
                continue;
            }
            if (itemMap.size() > MAX_ITEMS) {
                errors.put(fieldName + "." + dateKey, "max " + MAX_ITEMS + " items");
                continue;
            }
            Map<String, Integer> cleanDay = new LinkedHashMap<>();
            for (Map.Entry<String, Integer> itemEntry : itemMap.entrySet()) {
                String itemKey = itemEntry.getKey() == null ? "" : itemEntry.getKey().trim().toLowerCase(Locale.ROOT);
                Integer count = itemEntry.getValue();
                if (!ITEM_ID.matcher(itemKey).matches()) {
                    errors.put(fieldName + "." + dateKey + "." + itemKey, "invalid item id");
                } else if (count == null || count < 0 || count > maxValue) {
                    errors.put(fieldName + "." + dateKey + "." + itemKey, "must be between 0 and " + maxValue);
                } else {
                    cleanDay.put(itemKey, count);
                }
            }
            if (!cleanDay.isEmpty()) {
                result.put(dateKey, cleanDay);
            }
        }
        return result;
    }

    private static String sanitizeImageUrl(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        if (trimmed.length() > 500) {
            return null;
        }
        if (ASSET_PATH.matcher(trimmed).matches() && !trimmed.contains("..")) {
            return trimmed;
        }
        try {
            URI uri = URI.create(trimmed);
            if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !uri.getHost().isBlank()) {
                return uri.toString();
            }
            return null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private List<Map<String, Object>> parseOrderLines(String itemsJson) {
        try {
            List<Map<String, Object>> parsed = json.readValue(itemsJson, new TypeReference<>() { });
            return parsed == null ? List.of() : parsed;
        } catch (JsonProcessingException e) {
            throw ApiException.validation(Map.of("items_json", "invalid JSON array"));
        }
    }

    private KitchenStatePayload readState(String raw) {
        try {
            KitchenStatePayload parsed = json.readValue(raw, KitchenStatePayload.class);
            return new KitchenStatePayload(
                    parsed.dateItemCaps() == null ? Map.of() : parsed.dateItemCaps(),
                    parsed.bookedByDateItem() == null ? Map.of() : parsed.bookedByDateItem(),
                    parsed.menuItems() == null ? List.of() : parsed.menuItems());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored kitchen state is not valid JSON", e);
        }
    }

    private String writeState(KitchenStatePayload payload) {
        try {
            return json.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise kitchen state", e);
        }
    }
}
