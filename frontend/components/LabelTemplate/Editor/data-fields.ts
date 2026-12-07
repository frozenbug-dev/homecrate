/**
 * Placeholders a text element can hold, as `{{field}}`, grouped the way the
 * inspector lists them. Each field's label is `editor.data_fields.<field>`.
 */
export const DATA_FIELD_GROUPS = [
  {
    // Items and locations are both entities, so every field works on either.
    // For a location, Location is the location itself.
    labelKey: "entity_fields",
    fields: [
      "name",
      "description",
      "asset_id",
      "serial_number",
      "model_number",
      "manufacturer",
      "location",
      "location_path",
      "tags",
      "quantity",
      "item_count",
      "notes",
    ],
  },
  // Links to the entity's page; items and locations open different pages
  { labelKey: "link_fields", fields: ["item_url", "location_url", "asset_url"] },
  // Fields that don't depend on the entity
  { labelKey: "common_fields", fields: ["current_date", "current_time"] },
] as const;
