-- Add independent node progress and today markers to weekly report items.
--   docker exec -i pg psql -U postgres -d full_coding_dev < /opt/pg/004_release_node_details.sql
-- Safe to run again: existing explicit values are preserved.

UPDATE release_reports AS report
SET items = COALESCE(
    (
        SELECT jsonb_agg(
            item || jsonb_build_object(
                'status', CASE
                    WHEN item->>'status' = 'today' THEN 'complete'
                    ELSE item->>'status'
                END,
                'progress', COALESCE(item->>'progress', 'normal'),
                'is_today', COALESCE((item->>'is_today')::boolean,
                                     item->>'status' = 'today')
            )
            ORDER BY position
        )
        FROM jsonb_array_elements(report.items)
             WITH ORDINALITY AS entries(item, position)
    ),
    '[]'::jsonb
);
