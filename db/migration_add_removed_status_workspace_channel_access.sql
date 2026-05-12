-- Existing databases: extend WorkspaceAccess / ChannelAccess status to allow 'removed'
-- (workspace member soft-remove; see feature_doc §14). Run once against your DB.
--
-- If constraints were created inline on CREATE TABLE, PostgreSQL names them
-- workspaceaccess_status_check / channelaccess_status_check by default; adjust
-- if your constraint names differ (query pg_constraint + information_schema).

BEGIN;

ALTER TABLE ChannelAccess DROP CONSTRAINT IF EXISTS channelaccess_status_check;
ALTER TABLE ChannelAccess ADD CONSTRAINT channelaccess_status_check
    CHECK (status IN ('pending', 'accepted', 'rejected', 'removed'));

ALTER TABLE WorkspaceAccess DROP CONSTRAINT IF EXISTS workspaceaccess_status_check;
ALTER TABLE WorkspaceAccess ADD CONSTRAINT workspaceaccess_status_check
    CHECK (status IN ('pending', 'accepted', 'rejected', 'removed'));

COMMIT;
