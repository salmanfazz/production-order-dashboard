-- Sample data from the approved mockup: six orders (ids 1001 to 1006) with their events.
-- The demo user is not here: scripts/seed.ts inserts it, because it needs a bcrypt hash.
-- orders.created_at is the CREATED event time; orders.updated_at is the latest event time.

INSERT INTO orders (id, product_name, quantity, status, due_date, created_at, updated_at, created_by) VALUES
  (1001, 'Hydraulic valve body',   250,  'In Progress', '2026-12-22', '2026-12-10T08:40:00Z', '2026-12-14T07:55:00Z', 'planner@demo'),
  (1002, 'Steel brackets (M8)',    500,  'Pending',     '2026-12-17', '2026-12-15T16:20:00Z', '2026-12-15T16:20:00Z', 'planner@demo'),
  (1003, 'Aluminium hinge',        1200, 'Pending',     '2026-12-30', '2026-12-15T16:22:00Z', '2026-12-15T16:22:00Z', 'planner@demo'),
  (1004, 'CNC spindle housing',    20,   'In Progress', '2026-12-14', '2026-12-08T10:05:00Z', '2026-12-09T08:00:00Z', 'planner@demo'),
  (1005, 'Brass fitting 1/2 in',   800,  'Completed',   '2026-12-12', '2026-12-05T09:15:00Z', '2026-12-12T15:30:00Z', 'planner@demo'),
  (1006, 'Control panel enclosure', 60,  'Pending',     '2026-12-18', '2026-12-16T08:10:00Z', '2026-12-16T08:10:00Z', 'planner@demo');

-- Explicit ids were used above, so move the identity forward: the next order is 1007.
SELECT setval(pg_get_serial_sequence('orders', 'id'), 1006);

INSERT INTO order_events (order_id, type, from_status, to_status, actor, created_at) VALUES
  (1005, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-05T09:15:00Z'),
  (1004, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-08T10:05:00Z'),
  (1005, 'STATUS_CHANGED', 'Pending',     'In Progress', 'manager@demo', '2026-12-08T07:50:00Z'),
  (1004, 'STATUS_CHANGED', 'Pending',     'In Progress', 'manager@demo', '2026-12-09T08:00:00Z'),
  (1001, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-10T08:40:00Z'),
  (1005, 'STATUS_CHANGED', 'In Progress', 'Completed',   'manager@demo', '2026-12-12T15:30:00Z'),
  (1001, 'STATUS_CHANGED', 'Pending',     'In Progress', 'manager@demo', '2026-12-14T07:55:00Z'),
  (1002, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-15T16:20:00Z'),
  (1003, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-15T16:22:00Z'),
  (1006, 'CREATED',        NULL,          'Pending',     'planner@demo', '2026-12-16T08:10:00Z');
