-- Stored procedures for snickr (run after init_db.sql).
-- Implement incrementally; keep definitions idempotent where practical (CREATE OR REPLACE).

-- Creates a workspace, adds creator as accepted member (WorkspaceAccess), and first admin (Admins).
-- grantor_id = admin_id (creator self-grants) for a clear audit trail.
CREATE OR REPLACE FUNCTION sp_create_workspace(
    _caller_uid INT,
    wsname TEXT,
    description TEXT
) RETURNS INT AS $$
DECLARE
    new_wsid INT;
    caller_email TEXT;
    trimmed_name TEXT;
BEGIN
    trimmed_name := trim(wsname);
    IF trimmed_name = '' OR trimmed_name IS NULL THEN
        RAISE EXCEPTION 'workspace name is required'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT lower(trim(email)) INTO caller_email
    FROM "User"
    WHERE uid = _caller_uid;

    IF caller_email IS NULL THEN
        RAISE EXCEPTION 'caller not found'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO Workspace (wsname, description)
    VALUES (
        left(trimmed_name, 100),
        CASE
            WHEN description IS NULL OR trim(description) = '' THEN NULL
            ELSE trim(description)
        END
    )
    RETURNING wsid INTO new_wsid;

    INSERT INTO WorkspaceAccess (
        inviter_uid, invitee_email, wsid, sent_time, status, update_time
    )
    VALUES (
        _caller_uid,
        caller_email,
        new_wsid,
        CURRENT_TIMESTAMP,
        'accepted',
        CURRENT_TIMESTAMP
    );

    INSERT INTO Admins (admin_id, wsid, grantor_id, sent_time)
    VALUES (_caller_uid, new_wsid, _caller_uid, CURRENT_TIMESTAMP);

    RETURN new_wsid;
END;
$$ LANGUAGE plpgsql;
