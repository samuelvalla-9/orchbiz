package com.orchbiz.leadapi.kitchen;

import java.util.List;
import java.util.Map;

public record KitchenStatePayload(
        Map<String, Map<String, Integer>> dateItemCaps,
        Map<String, Map<String, Integer>> bookedByDateItem,
        List<KitchenMenuItem> menuItems) {
}
