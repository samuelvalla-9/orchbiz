package com.orchbiz.leadapi.lead;

import java.util.List;

public record Tenant(
        String id,
        String displayName,
        List<String> requiredFields,
        String emailField,
        String phoneField,
        int dedupeWindowHours,
        boolean active,
        List<String> allowedIntents) {

    public static final String ID_PATTERN = "^[a-z0-9][a-z0-9-]{1,63}$";
    public static final String INTENT_PATTERN = "^[a-z0-9][a-z0-9-]{0,47}$";
    public static final List<String> DEFAULT_INTENTS = List.of(
            "enrolment", "pricing", "demo-request", "schedule-question", "support", "other");

    public Tenant {
        requiredFields = requiredFields == null ? List.of() : List.copyOf(requiredFields);
        allowedIntents = allowedIntents == null ? List.of() : List.copyOf(allowedIntents);
    }

    /** Returns tenant-specific classification categories, or the platform default set when unconfigured. */
    public List<String> effectiveIntents() {
        return allowedIntents.isEmpty() ? DEFAULT_INTENTS : allowedIntents;
    }
}
