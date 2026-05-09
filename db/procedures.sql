-- Stored procedures for snickr (run after init_db.sql).
-- Implement incrementally; keep definitions idempotent where practical (CREATE OR REPLACE).

-- Creates a workspace, adds creator as accepted member (WorkspaceAccess), first admin (Admins),
-- and default public channel `general` with creator self-accepted ChannelAccess.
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
    ts TIMESTAMP := CURRENT_TIMESTAMP;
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
        ts,
        'accepted',
        ts
    );

    INSERT INTO Admins (admin_id, wsid, grantor_id, sent_time)
    VALUES (_caller_uid, new_wsid, _caller_uid, ts);

    INSERT INTO Channel (cname, wsid, type)
    VALUES ('general', new_wsid, 'public');

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _caller_uid, 'general', new_wsid, ts, 'accepted', ts);

    RETURN new_wsid;
END;
$$ LANGUAGE plpgsql;


-- One-time / occasional backfill: add default `general` public channel (+ creator bootstrap access)
-- for workspaces that pre-date sp_create_workspace behavior. Idempotent per workspace.
-- Run manually after deploying: SELECT sp_backfill_workspace_general_channels();
CREATE OR REPLACE FUNCTION sp_backfill_workspace_general_channels()
RETURNS INTEGER AS $$
DECLARE
    rw RECORD;
    creator_uid INT;
    inserted INT := 0;
    ts TIMESTAMP;
BEGIN
    FOR rw IN
        SELECT w.wsid
        FROM Workspace w
        WHERE NOT EXISTS (
            SELECT 1
            FROM Channel ch
            WHERE ch.wsid = w.wsid
              AND lower(trim(ch.cname)) = 'general'
        )
    LOOP
        SELECT a.admin_id INTO creator_uid
        FROM Admins a
        WHERE a.wsid = rw.wsid
        ORDER BY a.sent_time ASC NULLS LAST
        LIMIT 1;

        IF creator_uid IS NULL THEN
            CONTINUE;
        END IF;

        ts := CURRENT_TIMESTAMP;

        INSERT INTO Channel (cname, wsid, type)
        VALUES ('general', rw.wsid, 'public');

        INSERT INTO ChannelAccess (
            inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
        )
        VALUES (creator_uid, creator_uid, 'general', rw.wsid, ts, 'accepted', ts);

        inserted := inserted + 1;
    END LOOP;

    RETURN inserted;
END;
$$ LANGUAGE plpgsql;


-- Workspace invite by email (pending WorkspaceAccess). Workspace admins only. Duplicate pending rows allowed (re-send).
CREATE OR REPLACE FUNCTION sp_invite_to_workspace(
    _caller_uid INT,
    _wsid INT,
    _invitee_email TEXT
) RETURNS VOID AS $$
DECLARE
    caller_email TEXT;
    norm_email TEXT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    norm_email := lower(trim(coalesce(_invitee_email, '')));
    IF norm_email = '' THEN
        RAISE EXCEPTION 'invitee email is required'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT lower(trim(email)) INTO caller_email
    FROM "User"
    WHERE uid = _caller_uid;

    IF caller_email IS NULL THEN
        RAISE EXCEPTION 'caller not found'
            USING ERRCODE = 'P0001';
    END IF;

    IF norm_email = caller_email THEN
        RAISE EXCEPTION 'cannot invite yourself'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM Workspace w
        JOIN Admins a ON a.wsid = w.wsid AND a.admin_id = _caller_uid
        WHERE w.wsid = _wsid
    ) THEN
        RAISE EXCEPTION 'not a workspace admin'
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        WHERE wa.wsid = _wsid
          AND lower(trim(wa.invitee_email)) = norm_email
          AND wa.status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'user is already a workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO WorkspaceAccess (
        inviter_uid, invitee_email, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, norm_email, _wsid, ts, 'pending', NULL);
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION sp_respond_workspace_invite(
    _caller_uid INT,
    _wsid INT,
    _sent_time TIMESTAMP,
    _action TEXT
) RETURNS VOID AS $$
DECLARE
    caller_email TEXT;
    act TEXT;
    n INT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    act := lower(trim(coalesce(_action, '')));
    IF act NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'invalid action'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT lower(trim(email)) INTO caller_email
    FROM "User"
    WHERE uid = _caller_uid;

    IF caller_email IS NULL THEN
        RAISE EXCEPTION 'caller not found'
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE WorkspaceAccess wa
    SET
        status = CASE WHEN act = 'accept' THEN 'accepted' ELSE 'rejected' END,
        update_time = ts
    WHERE wa.wsid = _wsid
      AND wa.sent_time = _sent_time
      AND wa.status = 'pending'
      AND lower(trim(wa.invitee_email)) = caller_email;

    GET DIAGNOSTICS n = ROW_COUNT;

    IF n = 0 THEN
        RAISE EXCEPTION 'workspace invitation not found or already handled'
            USING ERRCODE = 'P0001';
    END IF;

    -- Joining a workspace must include public channels (e.g. #general): sp_post_message
    -- requires accepted ChannelAccess, which sp_create_workspace only grants to the creator.
    IF act = 'accept' THEN
        INSERT INTO ChannelAccess (
            inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
        )
        SELECT
            _caller_uid,
            _caller_uid,
            ch.cname,
            ch.wsid,
            ts,
            'accepted',
            ts
        FROM Channel ch
        WHERE ch.wsid = _wsid
          AND ch.type = 'public'
          AND NOT EXISTS (
              SELECT 1
              FROM ChannelAccess ca
              WHERE ca.wsid = ch.wsid
                AND ca.cname = ch.cname
                AND ca.invitee_id = _caller_uid
                AND ca.status = 'accepted'
          );
    END IF;
END;
$$ LANGUAGE plpgsql;


-- One-time / occasional backfill: members with accepted WorkspaceAccess but no accepted
-- ChannelAccess on a public channel (pre-fix invites). Safe to run repeatedly.
CREATE OR REPLACE FUNCTION sp_backfill_public_channel_access_for_workspace_members()
RETURNS INTEGER AS $$
DECLARE
    inserted INT := 0;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    SELECT
        u.uid,
        u.uid,
        ch.cname,
        ch.wsid,
        ts,
        'accepted',
        ts
    FROM WorkspaceAccess wa
    JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
    JOIN Channel ch ON ch.wsid = wa.wsid AND ch.type = 'public'
    WHERE wa.status = 'accepted'
      AND NOT EXISTS (
          SELECT 1
          FROM ChannelAccess ca
          WHERE ca.wsid = ch.wsid
            AND ca.cname = ch.cname
            AND ca.invitee_id = u.uid
            AND ca.status = 'accepted'
      );

    GET DIAGNOSTICS inserted = ROW_COUNT;
    RETURN inserted;
END;
$$ LANGUAGE plpgsql;


-- Promote an accepted workspace member to workspace admin. Caller must be admin; idempotent (ON CONFLICT DO NOTHING).
CREATE OR REPLACE FUNCTION sp_promote_admin(
    _caller_uid INT,
    _wsid INT,
    _target_uid INT
) RETURNS VOID AS $$
DECLARE
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    IF _target_uid IS NULL THEN
        RAISE EXCEPTION 'target uid is required'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM "User" WHERE uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'caller not found'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM Workspace w
        JOIN Admins a ON a.wsid = w.wsid AND a.admin_id = _caller_uid
        WHERE w.wsid = _wsid
    ) THEN
        RAISE EXCEPTION 'not a workspace admin'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _target_uid
    ) THEN
        RAISE EXCEPTION 'target is not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO Admins (admin_id, wsid, grantor_id, sent_time)
    VALUES (_target_uid, _wsid, _caller_uid, ts)
    ON CONFLICT (admin_id, wsid) DO NOTHING;
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION sp_create_public_channel(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT
) RETURNS VOID AS $$
DECLARE
    canon TEXT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    canon := trim(_cname);
    IF canon IS NULL OR canon = '' THEN
        RAISE EXCEPTION 'channel name is required'
            USING ERRCODE = 'P0001';
    END IF;
    canon := left(canon, 100);

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM Channel ch
        WHERE ch.wsid = _wsid
          AND lower(trim(ch.cname)) = lower(canon)
    ) THEN
        RAISE EXCEPTION 'channel name already exists'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO Channel (cname, wsid, type)
    VALUES (canon, _wsid, 'public');

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _caller_uid, canon, _wsid, ts, 'accepted', ts);
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION sp_create_private_channel(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT,
    _member_uids INT[]
) RETURNS VOID AS $$
DECLARE
    canon TEXT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
    mid INT;
BEGIN
    canon := trim(_cname);
    IF canon IS NULL OR canon = '' THEN
        RAISE EXCEPTION 'channel name is required'
            USING ERRCODE = 'P0001';
    END IF;
    canon := left(canon, 100);

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM Channel ch
        WHERE ch.wsid = _wsid
          AND lower(trim(ch.cname)) = lower(canon)
    ) THEN
        RAISE EXCEPTION 'channel name already exists'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO Channel (cname, wsid, type)
    VALUES (canon, _wsid, 'private');

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _caller_uid, canon, _wsid, ts, 'accepted', ts);

    FOR mid IN
        SELECT DISTINCT u FROM unnest(coalesce(_member_uids, '{}'::INT[])) AS t(u)
    LOOP
        IF mid IS NULL OR mid = _caller_uid THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1
            FROM WorkspaceAccess wa
            JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
            WHERE wa.wsid = _wsid
              AND wa.status = 'accepted'
              AND u.uid = mid
        ) THEN
            RAISE EXCEPTION 'member is not an accepted workspace member'
                USING ERRCODE = 'P0001';
        END IF;

        INSERT INTO ChannelAccess (
            inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
        )
        VALUES (_caller_uid, mid, canon, _wsid, ts, 'pending', NULL);
    END LOOP;
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION sp_create_direct_channel(
    _caller_uid INT,
    _wsid INT,
    _other_uid INT,
    _cname TEXT
) RETURNS TEXT AS $$
DECLARE
    final_cname TEXT;
    canon TEXT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
    ts2 TIMESTAMP;
    existing TEXT;
BEGIN
    IF _other_uid IS NULL OR _other_uid = _caller_uid THEN
        RAISE EXCEPTION 'invalid other user'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _other_uid
    ) THEN
        RAISE EXCEPTION 'other user is not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT ch.cname INTO existing
    FROM Channel ch
    WHERE ch.wsid = _wsid
      AND ch.type = 'direct'
      AND EXISTS (
          SELECT 1 FROM ChannelAccess ca
          WHERE ca.cname = ch.cname
            AND ca.wsid = ch.wsid
            AND ca.status = 'accepted'
            AND ca.invitee_id = _caller_uid
      )
      AND EXISTS (
          SELECT 1 FROM ChannelAccess ca2
          WHERE ca2.cname = ch.cname
            AND ca2.wsid = ch.wsid
            AND ca2.status = 'accepted'
            AND ca2.invitee_id = _other_uid
      )
    LIMIT 1;

    IF existing IS NOT NULL THEN
        RETURN existing;
    END IF;

    IF trim(coalesce(_cname, '')) = '' THEN
        final_cname :=
            'dm-w' || _wsid::TEXT || '-u' || LEAST(_caller_uid, _other_uid)::TEXT
            || '-u' || GREATEST(_caller_uid, _other_uid)::TEXT;
    ELSE
        canon := left(trim(_cname), 100);
        IF EXISTS (
            SELECT 1 FROM Channel ch
            WHERE ch.wsid = _wsid
              AND lower(trim(ch.cname)) = lower(canon)
        ) THEN
            RAISE EXCEPTION 'channel name already exists'
                USING ERRCODE = 'P0001';
        END IF;
        final_cname := canon;
    END IF;

    INSERT INTO Channel (cname, wsid, type)
    VALUES (final_cname, _wsid, 'direct');

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _caller_uid, final_cname, _wsid, ts, 'accepted', ts);

    ts2 := ts + INTERVAL '1 microsecond';

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _other_uid, final_cname, _wsid, ts2, 'accepted', ts2);

    RETURN final_cname;
END;
$$ LANGUAGE plpgsql;


-- Invite a workspace member to a public or private channel (not direct). Public: any accepted workspace
-- member may invite. Private: only a workspace admin or the channel creator may invite. At most one
-- pending invite per (invitee, channel); cannot invite someone who already has accepted membership.
CREATE OR REPLACE FUNCTION sp_invite_to_channel(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT,
    _invitee_uid INT
) RETURNS VOID AS $$
DECLARE
    canon TEXT;
    ch_type TEXT;
    ts TIMESTAMP := CURRENT_TIMESTAMP;
BEGIN
    IF _invitee_uid IS NULL OR _invitee_uid = _caller_uid THEN
        RAISE EXCEPTION 'invalid invitee'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT ch.cname, ch.type INTO canon, ch_type
    FROM Channel ch
    WHERE ch.wsid = _wsid
      AND lower(trim(ch.cname)) = lower(trim(left(trim(_cname), 100)));

    IF canon IS NULL THEN
        RAISE EXCEPTION 'channel not found'
            USING ERRCODE = 'P0001';
    END IF;

    IF ch_type = 'direct' THEN
        RAISE EXCEPTION 'cannot invite to a direct channel'
            USING ERRCODE = 'P0001';
    END IF;

    IF ch_type = 'private' THEN
        IF NOT (
            EXISTS (
                SELECT 1 FROM Admins a
                WHERE a.wsid = _wsid AND a.admin_id = _caller_uid
            )
            OR EXISTS (
                SELECT 1 FROM ChannelAccess ca
                WHERE ca.cname = canon
                  AND ca.wsid = _wsid
                  AND ca.inviter_id = ca.invitee_id
                  AND ca.invitee_id = _caller_uid
                  AND ca.status = 'accepted'
            )
        ) THEN
            RAISE EXCEPTION
                'only a workspace admin or the channel creator can invite to this private channel'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _invitee_uid
    ) THEN
        RAISE EXCEPTION 'invitee is not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM ChannelAccess ca
        WHERE ca.cname = canon
          AND ca.wsid = _wsid
          AND ca.invitee_id = _invitee_uid
          AND ca.status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'user is already a member of this channel'
            USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
        SELECT 1 FROM ChannelAccess ca
        WHERE ca.cname = canon
          AND ca.wsid = _wsid
          AND ca.invitee_id = _invitee_uid
          AND ca.status = 'pending'
    ) THEN
        RAISE EXCEPTION 'duplicate pending channel invite'
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO ChannelAccess (
        inviter_id, invitee_id, cname, wsid, sent_time, status, update_time
    )
    VALUES (_caller_uid, _invitee_uid, canon, _wsid, ts, 'pending', NULL);
END;
$$ LANGUAGE plpgsql;


CREATE OR REPLACE FUNCTION sp_respond_channel_invite(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT,
    _sent_time TIMESTAMP,
    _action TEXT
) RETURNS VOID AS $$
DECLARE
    canon TEXT;
    act TEXT;
    n INT;
BEGIN
    act := lower(trim(coalesce(_action, '')));
    IF act NOT IN ('accept', 'reject') THEN
        RAISE EXCEPTION 'invalid action'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT ch.cname INTO canon
    FROM Channel ch
    WHERE ch.wsid = _wsid
      AND lower(trim(ch.cname)) = lower(trim(left(trim(_cname), 100)));

    IF canon IS NULL THEN
        RAISE EXCEPTION 'channel not found'
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE ChannelAccess ca
    SET
        status = CASE WHEN act = 'accept' THEN 'accepted' ELSE 'rejected' END,
        update_time = CURRENT_TIMESTAMP
    WHERE ca.cname = canon
      AND ca.wsid = _wsid
      AND ca.invitee_id = _caller_uid
      AND ca.sent_time = _sent_time
      AND ca.status = 'pending';

    GET DIAGNOSTICS n = ROW_COUNT;

    IF n = 0 THEN
        RAISE EXCEPTION 'channel invitation not found or already handled'
            USING ERRCODE = 'P0001';
    END IF;
END;
$$ LANGUAGE plpgsql;


-- Lists channel participants for UI. Caller must be an accepted workspace member and must be allowed to see
-- the channel (public: any workspace member; private/direct: accepted ChannelAccess).
-- Public channels: all accepted workspace members are listed (effective membership).
-- Private/direct: accepted invitees only (DISTINCT ON uid).
-- is_owner: true when the user has the creator bootstrap row (inviter_id = invitee_id = uid, accepted).
CREATE OR REPLACE FUNCTION sp_list_channel_members(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT
) RETURNS TABLE(out_uid INT, out_username TEXT, out_nickname TEXT, out_is_owner BOOLEAN) AS $$
DECLARE
    canon TEXT;
    ch_type TEXT;
BEGIN
    IF trim(coalesce(_cname, '')) = '' THEN
        RAISE EXCEPTION 'channel name is required'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT ch.cname, ch.type INTO canon, ch_type
    FROM Channel ch
    WHERE ch.wsid = _wsid
      AND lower(trim(ch.cname)) = lower(trim(left(trim(_cname), 100)));

    IF canon IS NULL THEN
        RAISE EXCEPTION 'channel not found'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT (
        ch_type = 'public'
        OR EXISTS (
            SELECT 1 FROM ChannelAccess ca
            WHERE ca.cname = canon
              AND ca.wsid = _wsid
              AND ca.invitee_id = _caller_uid
              AND ca.status = 'accepted'
        )
    ) THEN
        RAISE EXCEPTION 'not allowed to view channel members'
            USING ERRCODE = 'P0001';
    END IF;

    IF ch_type = 'public' THEN
        RETURN QUERY
        SELECT
            u.uid::INT,
            u.username::TEXT,
            u.nickname::TEXT,
            EXISTS (
                SELECT 1 FROM ChannelAccess cao
                WHERE cao.cname = canon
                  AND cao.wsid = _wsid
                  AND cao.inviter_id = cao.invitee_id
                  AND cao.invitee_id = u.uid
                  AND cao.status = 'accepted'
            )::BOOLEAN
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
        ORDER BY u.username ASC;
        RETURN;
    END IF;

    RETURN QUERY
    SELECT DISTINCT ON (u.uid)
        u.uid::INT,
        u.username::TEXT,
        u.nickname::TEXT,
        EXISTS (
            SELECT 1 FROM ChannelAccess cao
            WHERE cao.cname = canon
              AND cao.wsid = _wsid
              AND cao.inviter_id = cao.invitee_id
              AND cao.invitee_id = u.uid
              AND cao.status = 'accepted'
        )::BOOLEAN
    FROM ChannelAccess ca
    JOIN "User" u ON u.uid = ca.invitee_id
    WHERE ca.cname = canon
      AND ca.wsid = _wsid
      AND ca.status = 'accepted'
    ORDER BY u.uid ASC, u.username ASC;
END;
$$ LANGUAGE plpgsql;


-- Insert a channel message. Caller must have accepted ChannelAccess for the channel (§6 / §13).
CREATE OR REPLACE FUNCTION sp_post_message(
    _caller_uid INT,
    _wsid INT,
    _cname TEXT,
    _content TEXT
) RETURNS TABLE(out_mid INT, out_sent_time TIMESTAMP) AS $$
DECLARE
    canon TEXT;
    txt TEXT;
BEGIN
    txt := trim(coalesce(_content, ''));
    IF txt = '' THEN
        RAISE EXCEPTION 'message content cannot be empty'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM WorkspaceAccess wa
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        WHERE wa.wsid = _wsid
          AND wa.status = 'accepted'
          AND u.uid = _caller_uid
    ) THEN
        RAISE EXCEPTION 'not an accepted workspace member'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT ch.cname INTO canon
    FROM Channel ch
    WHERE ch.wsid = _wsid
      AND lower(trim(ch.cname)) = lower(trim(left(trim(coalesce(_cname, '')), 100)));

    IF canon IS NULL THEN
        RAISE EXCEPTION 'channel not found'
            USING ERRCODE = 'P0001';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM ChannelAccess ca
        WHERE ca.cname = canon
          AND ca.wsid = _wsid
          AND ca.invitee_id = _caller_uid
          AND ca.status = 'accepted'
    ) THEN
        RAISE EXCEPTION 'not an accepted channel member'
            USING ERRCODE = 'P0001';
    END IF;

    RETURN QUERY
    INSERT INTO Message (cname, wsid, uid, content)
    VALUES (canon, _wsid, _caller_uid, txt)
    RETURNING Message.mid, Message.sent_time;
END;
$$ LANGUAGE plpgsql;
