-- release report schema (singleton report). Apply manually once per new database:
--   docker exec -i pg psql -U postgres -d full_coding_dev < /opt/pg/002_release_report.sql
-- Keep everything above SET pure ASCII: if the container locale is not UTF-8,
-- psql rejects non-ASCII bytes before client_encoding takes effect.

SET client_encoding TO 'UTF8';

CREATE TABLE release_report (
    id         SMALLINT    PRIMARY KEY CHECK (id = 1),
    items      JSONB       NOT NULL CHECK (jsonb_typeof(items) = 'array'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO release_report (id, items) VALUES (
    1,
    $json$[
      {
        "id": "v3-asin-sync",
        "title": "v3 刊登同步asin达到最大同步次数仍未成功",
        "owner": "邓声杰",
        "planned_date": "2026-12-21",
        "status": "complete"
      },
      {
        "id": "vc-deal-overlap",
        "title": "VC 活动长短ID 导致 deal 重叠",
        "owner": "邓声杰",
        "planned_date": "2026-12-22",
        "status": "launch"
      },
      {
        "id": "amazon-variant-attributes",
        "title": "amazon 变体合并缺失属性，无待补充属性问题",
        "owner": "邓声杰",
        "planned_date": "2026-12-17",
        "status": "complete"
      },
      {
        "id": "amazon-variant-parent",
        "title": "amazon 合并变体，父子关系有误问题",
        "owner": "邓声杰",
        "planned_date": "2026-12-21",
        "status": "complete"
      },
      {
        "id": "s3-transfer",
        "title": "s3 转储问题",
        "owner": "邓声杰",
        "planned_date": "2026-12-23",
        "status": "launch"
      },
      {
        "id": "vc-schema-category",
        "title": "vc schema 品类匹配问题",
        "owner": "邓声杰",
        "planned_date": null,
        "status": "pending"
      }
    ]$json$::jsonb
);
