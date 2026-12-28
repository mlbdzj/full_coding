-- Add business item type to weekly report items (development by default).
--   docker exec -i pg psql -U postgres -d full_coding_dev < /opt/pg/005_release_item_types.sql
-- Safe to run again: explicit item_type values are preserved.

UPDATE release_reports AS report
SET items = COALESCE(
    (
        SELECT jsonb_agg(
            item || jsonb_build_object(
                'item_type', COALESCE(item->>'item_type', 'development')
            )
            ORDER BY position
        )
        FROM jsonb_array_elements(report.items)
             WITH ORDINALITY AS entries(item, position)
    ),
    '[]'::jsonb
);
