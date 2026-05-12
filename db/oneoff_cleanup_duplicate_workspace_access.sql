-- One-off cleanup (testing / legacy): duplicate ACCEPTED WorkspaceAccess rows per (wsid, invitee_email).
-- Keeps the row with earliest sent_time (then smallest inviter_uid as tie-break); deletes the rest.
-- Safe to run when wiping test data is acceptable. Review counts before committing DELETE.

BEGIN;

-- Preview duplicates (optional):
-- SELECT wsid, lower(trim(invitee_email)) AS em, COUNT(*) AS n
-- FROM WorkspaceAccess WHERE status = 'accepted'
-- GROUP BY wsid, lower(trim(invitee_email)) HAVING COUNT(*) > 1;

WITH ranked AS (
    SELECT
        ctid,
        ROW_NUMBER() OVER (
            PARTITION BY wsid, lower(trim(invitee_email))
            ORDER BY sent_time ASC NULLS LAST, inviter_uid ASC
        ) AS rn
    FROM WorkspaceAccess
    WHERE status = 'accepted'
)
DELETE FROM WorkspaceAccess wa
USING ranked r
WHERE wa.ctid = r.ctid
  AND r.rn > 1;

COMMIT;
