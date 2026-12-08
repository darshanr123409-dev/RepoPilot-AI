-- Optional seed data for local PostgreSQL inspection (not required for tests)
-- Note: Demo users should be registered via POST /api/v1/auth/register so bcrypt hashes are generated securely.
INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, metadata_json)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    NULL,
    'database.initialized',
    'system',
    'repopilot',
    '{"source": "seed.sql"}'::jsonb
)
ON CONFLICT (id) DO NOTHING;
