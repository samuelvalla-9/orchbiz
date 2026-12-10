package com.orchbiz.leadapi;

import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import com.orchbiz.leadapi.web.KitchenController;

class KitchenApiTest extends AbstractApiTest {

    private static final String PASSCODE = "test-kitchen-passcode";
    private static final String LACREME = "lacreme";

    @BeforeEach
    void createLaCremeTenant() throws Exception {
        Map<String, Object> body = Map.of(
                "displayName", "La Creme Demo",
                "requiredFields", List.of("full_name", "email", "phone", "items_summary", "total_inr", "delivery_date", "delivery_slot"),
                "dedupeWindowHours", 0,
                "active", true);
        mvc.perform(put("/api/admin/tenants/" + LACREME).header("Authorization", ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    private Map<String, Object> sampleKitchenPayload() {
        return Map.of(
                "dateItemCaps", Map.of(),
                "bookedByDateItem", Map.of(),
                "menuItems", List.of(
                        Map.of(
                                "id", "the-brookie",
                                "name", "The Brookie",
                                "description", "Fudgy Belgian brownie cookie.",
                                "priceInr", 850,
                                "badge", "Bestseller",
                                "inStock", true,
                                "visible", true,
                                "dailyCap", 3,
                                "maxQty", 5),
                        Map.of(
                                "id", "kinder-bueno-tub",
                                "name", "Kinder Bueno Tub",
                                "description", "Hazelnut praline cookie tub.",
                                "priceInr", 999,
                                "badge", "Out of Stock",
                                "inStock", false,
                                "visible", true,
                                "dailyCap", 0,
                                "maxQty", 0,
                                "stockNote", "Sold out for tomorrow")));
    }

    private Map<String, Object> orderLead(String date, String itemsJson, int totalInr) {
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("full_name", "Ananya Rao");
        fields.put("email", "ananya@example.test");
        fields.put("phone", "+91 98765 43210");
        fields.put("items_summary", "The Brookie x 2");
        fields.put("items_json", itemsJson);
        fields.put("total_inr", totalInr);
        fields.put("delivery_date", date);
        fields.put("delivery_slot", "4:00 PM - 6:00 PM");
        return Map.of(
                "tenantId", LACREME,
                "submittedAt", "2026-12-09T18:00:00+05:30",
                "sourcePage", "/lacreme",
                "fields", fields);
    }

    @Test
    void publicGetStartsUnconfiguredAndRejectsUnknownTenants() throws Exception {
        mvc.perform(get("/api/tenants/" + LACREME + "/kitchen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured", is(false)))
                .andExpect(jsonPath("$.menuItems.length()", is(0)));

        mvc.perform(get("/api/tenants/unknown-shop/kitchen"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error", is("tenant_not_accepting_leads")));
    }

    @Test
    void passcodeVerificationAndWriteProtectionEnforceOwnerAuth() throws Exception {
        mvc.perform(post("/api/tenants/" + LACREME + "/kitchen/verify"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error", is("invalid_passcode")));

        mvc.perform(post("/api/tenants/" + LACREME + "/kitchen/verify")
                        .header(KitchenController.PASSCODE_HEADER, "wrong-pin"))
                .andExpect(status().isUnauthorized());

        mvc.perform(put("/api/tenants/" + LACREME + "/kitchen")
                        .header(KitchenController.PASSCODE_HEADER, "wrong-pin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(sampleKitchenPayload())))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/tenants/" + LACREME + "/kitchen/verify")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated", is(true)));

        mvc.perform(put("/api/tenants/" + LACREME + "/kitchen")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(sampleKitchenPayload())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured", is(true)))
                .andExpect(jsonPath("$.menuItems[0].id", is("the-brookie")))
                .andExpect(jsonPath("$.menuItems[0].dailyCap", is(3)));

        mvc.perform(get("/api/tenants/" + LACREME + "/kitchen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured", is(true)))
                .andExpect(jsonPath("$.menuItems[0].priceInr", is(850)));
    }

    @Test
    void rejectsUnsafeImageUrlOnSave() throws Exception {
        Map<String, Object> badPayload = Map.of(
                "dateItemCaps", Map.of(),
                "bookedByDateItem", Map.of(),
                "menuItems", List.of(Map.of(
                        "id", "the-brookie",
                        "name", "The Brookie",
                        "description", "desc",
                        "priceInr", 850,
                        "badge", "Bestseller",
                        "inStock", true,
                        "visible", true,
                        "dailyCap", 5,
                        "maxQty", 4,
                        "imageUrl", "javascript:alert(1)")));

        mvc.perform(put("/api/tenants/" + LACREME + "/kitchen")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(badPayload)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", is("validation_failed")));
    }

    @Test
    void submittingOrdersIncrementsServerBookingsAndEnforcesCapsAndPrices() throws Exception {
        mvc.perform(put("/api/tenants/" + LACREME + "/kitchen")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(sampleKitchenPayload())))
                .andExpect(status().isOk());

        String twoBrookies = json.writeValueAsString(List.of(Map.of("id", "the-brookie", "qty", 2)));
        String oneBrookie = json.writeValueAsString(List.of(Map.of("id", "the-brookie", "qty", 1)));
        String oosItem = json.writeValueAsString(List.of(Map.of("id", "kinder-bueno-tub", "qty", 1)));

        // Tampered price is rejected with 409 Conflict
        postLead(orderLead("2026-12-24", twoBrookies, 100))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error", is("kitchen_price_mismatch")));

        // Out of stock item is rejected with 409 Conflict
        postLead(orderLead("2026-12-24", oosItem, 999))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error", is("kitchen_item_unavailable")));

        // Valid order for 2 Brookies (cap 3) succeeds and records 2 booked
        postLead(orderLead("2026-12-24", twoBrookies, 1700))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/tenants/" + LACREME + "/kitchen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookedByDateItem['2026-12-24']['the-brookie']", is(2)));

        // Ordering 2 more exceeds remaining 1 -> rejected with 409
        postLead(orderLead("2026-12-24", twoBrookies, 1700))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error", is("kitchen_cap_exceeded")));

        // Ordering the last 1 succeeds -> booked becomes 3
        postLead(orderLead("2026-12-24", oneBrookie, 850))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/tenants/" + LACREME + "/kitchen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookedByDateItem['2026-12-24']['the-brookie']", is(3)));
    }

    @Test
    void customCakeEnquiryPassesWithoutDecrementingRegularDailyStock() throws Exception {
        mvc.perform(put("/api/tenants/" + LACREME + "/kitchen")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(sampleKitchenPayload())))
                .andExpect(status().isOk());

        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("order_type", "custom-cake");
        fields.put("order_id", "LCC-20261224-4412");
        fields.put("full_name", "Priya Nair");
        fields.put("email", "priya@example.test");
        fields.put("phone", "+91 98765 11111");
        fields.put("items_summary", "Custom Cake Enquiry · Wedding / Engagement · 2 Tiers · 2 kg");
        fields.put("total_inr", 0);
        fields.put("delivery_date", "2026-12-24");
        fields.put("delivery_slot", "4:00 PM - 6:00 PM");
        fields.put("occasion", "Wedding / Engagement");
        fields.put("cake_tiers", "2 Tiers");
        fields.put("cake_weight", "2 kg (Serves ~18-22)");
        fields.put("design_description", "2-tier ivory & gold floral cake");

        Map<String, Object> lead = Map.of(
                "tenantId", LACREME,
                "submittedAt", "2026-12-09T18:00:00+05:30",
                "sourcePage", "/lacreme",
                "fields", fields);

        postLead(lead).andExpect(status().isCreated());

        mvc.perform(get("/api/tenants/" + LACREME + "/kitchen"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookedByDateItem").isEmpty());
    }

    @Test
    void verifyEndpointIsRateLimitedAgainstBruteForce() throws Exception {
        for (int i = 0; i < 10; i++) {
            mvc.perform(post("/api/tenants/" + LACREME + "/kitchen/verify")
                            .header(KitchenController.PASSCODE_HEADER, "bad-" + i)
                            .with(r -> { r.setRemoteAddr("198.51.100.42"); return r; }))
                    .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/tenants/" + LACREME + "/kitchen/verify")
                        .header(KitchenController.PASSCODE_HEADER, PASSCODE)
                        .with(r -> { r.setRemoteAddr("198.51.100.42"); return r; }))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error", is("rate_limited")));
    }
}
