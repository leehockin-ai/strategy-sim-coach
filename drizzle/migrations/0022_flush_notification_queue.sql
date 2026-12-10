SELECT count(pg_notify('lovable_queue_flush', repeat('x', 7800) || g::text)) FROM generate_series(1, 16) AS g;
NOTIFY pgrst, 'reload schema';