package com.orchbiz.leadapi.kitchen;

public record KitchenMenuItem(
        String id,
        String name,
        String description,
        int priceInr,
        String badge,
        boolean inStock,
        boolean visible,
        int dailyCap,
        int maxQty,
        String stockNote,
        String imageUrl) {
}
