BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- user table
CREATE TABLE "User" (
    uid SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    nickname VARCHAR(100),
    password VARCHAR(255) NOT NULL,
    join_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- workspace table
CREATE TABLE Workspace (
    wsid SERIAL PRIMARY KEY,
    wsname VARCHAR(100) NOT NULL,
    description TEXT
);


-- channel table
CREATE TABLE Channel (
    cname VARCHAR(100),
    wsid INT REFERENCES Workspace(wsid) ON DELETE CASCADE,
    type VARCHAR(50),
    PRIMARY KEY (cname, wsid)
);

-- message table
CREATE TABLE Message (
    mid SERIAL PRIMARY KEY,
    cname VARCHAR(100),
    wsid INT,
    uid INT REFERENCES "User"(uid) ON DELETE SET NULL,
    content TEXT NOT NULL,
    sent_time TIMESTAMP,
    FOREIGN KEY (cname, wsid) REFERENCES Channel(cname, wsid) ON DELETE CASCADE
);


-- ChannelAccess table
CREATE TABLE ChannelAccess (
    inviter_id INT REFERENCES "User"(uid),
    invitee_id INT REFERENCES "User"(uid),
    cname VARCHAR(100),
    wsid INT,
    sent_time TIMESTAMP,
    status VARCHAR(10) CHECK (status IN ('pending', 'accepted', 'rejected')),
    update_time TIMESTAMP,
    PRIMARY KEY (inviter_id, invitee_id, cname, wsid, sent_time),
    FOREIGN KEY (cname, wsid) REFERENCES Channel(cname, wsid) ON DELETE CASCADE
);

-- WorkspaceAccess table
CREATE TABLE WorkspaceAccess (
    inviter_uid INT REFERENCES "User"(uid),
    invitee_email VARCHAR(255),
    wsid INT REFERENCES Workspace(wsid) ON DELETE CASCADE,
    sent_time TIMESTAMP,
    status VARCHAR(10) CHECK (status IN ('pending', 'accepted', 'rejected')),
    update_time TIMESTAMP,
    PRIMARY KEY (inviter_uid, invitee_email, wsid, sent_time)
);

-- Admins table
CREATE TABLE Admins (
    admin_id INT REFERENCES "User"(uid) ON DELETE CASCADE,
    wsid INT REFERENCES Workspace(wsid) ON DELETE CASCADE,
    grantor_id INT REFERENCES "User"(uid),
    sent_time TIMESTAMP,
    PRIMARY KEY (admin_id, wsid)
);

COMMIT;