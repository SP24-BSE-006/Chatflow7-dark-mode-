CREATE DATABASE IF NOT EXISTS messaging_app_db;

USE messaging_app_db;


CREATE TABLE IF NOT EXISTS USER (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    status ENUM('online', 'offline') DEFAULT 'offline',
    last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
    role ENUM('user', 'admin') DEFAULT 'user',
    profile_photo_privacy ENUM('everyone', 'friends', 'no_one') DEFAULT 'everyone',
    group_add_privacy ENUM('everyone', 'friends', 'no_one') DEFAULT 'everyone',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_username (username),
    INDEX idx_email (email),
    INDEX idx_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Add profile_picture column to USER table
ALTER TABLE USER ADD COLUMN profile_picture VARCHAR(255) DEFAULT NULL AFTER password_hash;

-- Create profiles folder for uploads
-- (Just create this folder manually: uploads/profiles/)
CREATE TABLE IF NOT EXISTS CONVERSATION (
    conv_id INT AUTO_INCREMENT PRIMARY KEY,
    user1_id INT NOT NULL,
    user2_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user1_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (user2_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_conversation (user1_id, user2_id),
    INDEX idx_user1 (user1_id),
    INDEX idx_user2 (user2_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS MESSAGE (
    msg_id INT AUTO_INCREMENT PRIMARY KEY,
    sender_id INT NOT NULL,
    receiver_id INT NOT NULL,
    content TEXT NOT NULL,
    attachment_path VARCHAR(255),
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    status ENUM('sent', 'delivered', 'read') DEFAULT 'sent',
    pinned BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (sender_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_sender (sender_id),
    INDEX idx_receiver (receiver_id),
    INDEX idx_timestamp (timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS USERBLOCK (
    blocker_id INT NOT NULL,
    blocked_id INT NOT NULL,
    blocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (blocker_id, blocked_id),
    FOREIGN KEY (blocker_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_blocker (blocker_id),
    INDEX idx_blocked (blocked_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS USERCONTACT (
    user_id INT NOT NULL,
    contact_user_id INT NOT NULL,
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, contact_user_id),
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (contact_user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_contact (contact_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS STARREDMESSAGES (
    user_id INT NOT NULL,
    msg_id INT NOT NULL,
    starred_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, msg_id),
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (msg_id) REFERENCES MESSAGE(msg_id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_msg (msg_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS ARCHIVEDMESSAGES (
    user_id INT NOT NULL,
    msg_id INT NOT NULL,
    archived_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, msg_id),
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (msg_id) REFERENCES MESSAGE(msg_id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_msg (msg_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS USERACTIVITYLOG (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    action VARCHAR(255) NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_timestamp (timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS ADMINACTION (
    admin_action_id INT AUTO_INCREMENT PRIMARY KEY,
    admin_id INT NOT NULL,
    action_description TEXT NOT NULL,
    target_user_id INT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (admin_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    FOREIGN KEY (target_user_id) REFERENCES USER(user_id) ON DELETE SET NULL,
    INDEX idx_admin (admin_id),
    INDEX idx_target (target_user_id),
    INDEX idx_timestamp (timestamp)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE MESSAGE 
ADD COLUMN edited BOOLEAN DEFAULT FALSE,
ADD COLUMN edited_at DATETIME NULL;


ALTER TABLE MESSAGE 
ADD COLUMN deleted BOOLEAN DEFAULT FALSE,
ADD COLUMN deleted_at DATETIME NULL;






DROP TABLE IF EXISTS CONVERSATION;

CREATE TABLE IF NOT EXISTS CONVERSATION (
    conv_id INT AUTO_INCREMENT PRIMARY KEY,
    type ENUM('direct', 'group') NOT NULL DEFAULT 'direct',
    name VARCHAR(100) NULL,
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_message_at TIMESTAMP NULL,
    privacy_settings ENUM('public', 'private') DEFAULT 'private',
    FOREIGN KEY (created_by) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_type (type),
    INDEX idx_created_by (created_by),
    INDEX idx_last_message (last_message_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS CONVERSATION_PARTICIPANT (
    conversation_id INT NOT NULL,
    user_id INT NOT NULL,
    role ENUM('admin', 'member') DEFAULT 'member',
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_read_msg_id INT NULL,
    muted BOOLEAN DEFAULT FALSE,
    archived BOOLEAN DEFAULT FALSE,
    PRIMARY KEY (conversation_id, user_id),
    FOREIGN KEY (conversation_id) REFERENCES CONVERSATION(conv_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE CASCADE,
    INDEX idx_conversation (conversation_id),
    INDEX idx_user (user_id),
    INDEX idx_user_archived (user_id, archived)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;



CREATE TABLE IF NOT EXISTS message_reactions (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    message_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    emoji VARCHAR(20) NOT NULL,  -- Changed from TEXT to VARCHAR
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (message_id) REFERENCES MESSAGE (msg_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES USER (user_id) ON DELETE CASCADE,
    UNIQUE(message_id, user_id, emoji)  -- Now works with VARCHAR
);


ALTER TABLE MESSAGE 
ADD COLUMN conv_id INT NULL AFTER receiver_id;



-- Create one conversation per unique user pair
INSERT INTO CONVERSATION (type, created_by, created_at, last_message_at)
SELECT 
    'direct' as type,
    LEAST(sender_id, receiver_id) as created_by,
    MIN(timestamp) as created_at,
    MAX(timestamp) as last_message_at
FROM MESSAGE
GROUP BY LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id);


SELECT COUNT(*) as conversations_created FROM CONVERSATION;


INSERT INTO CONVERSATION_PARTICIPANT (conversation_id, user_id, joined_at)

SELECT 
    c.conv_id,
    c.created_by as user_id,
    c.created_at
FROM CONVERSATION c
WHERE c.type = 'direct';

-- Add the "higher ID" user as participant
-- We need to find them from the messages
INSERT INTO CONVERSATION_PARTICIPANT (conversation_id, user_id, joined_at)
SELECT DISTINCT
    c.conv_id,
    GREATEST(m.sender_id, m.receiver_id) as user_id,
    c.created_at
FROM CONVERSATION c
JOIN MESSAGE m ON (
    LEAST(m.sender_id, m.receiver_id) = c.created_by
    AND c.type = 'direct'
)
WHERE GREATEST(m.sender_id, m.receiver_id) != c.created_by;

-- Verify participants (should be 2x number of conversations)
SELECT COUNT(*) as total_participants FROM CONVERSATION_PARTICIPANT;
SELECT COUNT(*) * 2 as expected_participants FROM CONVERSATION WHERE type = 'direct';

-- Clear the CONVERSATION_PARTICIPANT table
DELETE FROM CONVERSATION_PARTICIPANT;

SELECT COUNT(*) FROM CONVERSATION_PARTICIPANT;

-- Now run the INSERT again (will work this time)
INSERT INTO CONVERSATION_PARTICIPANT (conversation_id, user_id, joined_at)
SELECT DISTINCT
    c.conv_id,
    m.sender_id as user_id,
    c.created_at
FROM CONVERSATION c
JOIN MESSAGE m ON LEAST(m.sender_id, m.receiver_id) = c.created_by
WHERE c.type = 'direct'

UNION

SELECT DISTINCT
    c.conv_id,
    m.receiver_id as user_id,
    c.created_at
FROM CONVERSATION c
JOIN MESSAGE m ON LEAST(m.sender_id, m.receiver_id) = c.created_by
WHERE c.type = 'direct';

SELECT COUNT(*) as total_participants FROM CONVERSATION_PARTICIPANT;
SELECT 
    conversation_id,
    COUNT(*) as participant_count
FROM CONVERSATION_PARTICIPANT
GROUP BY conversation_id;

SELECT 
    cp.conversation_id,
    cp.user_id,
    u.username
FROM CONVERSATION_PARTICIPANT cp
JOIN USER u ON u.user_id = cp.user_id
WHERE cp.conversation_id = 1;

SET SQL_SAFE_UPDATES = 0;

-- Link all messages to their conversations
UPDATE MESSAGE m
SET m.conv_id = (
    SELECT c.conv_id
    FROM CONVERSATION c
    WHERE c.type = 'direct'
      AND c.created_by = LEAST(m.sender_id, m.receiver_id)
    LIMIT 1
);

SET SQL_SAFE_UPDATES = 1;

SELECT 
    COUNT(*) as total_messages,
    SUM(CASE WHEN conv_id IS NOT NULL THEN 1 ELSE 0 END) as linked_messages,
    SUM(CASE WHEN conv_id IS NULL THEN 1 ELSE 0 END) as orphan_messages
FROM MESSAGE;

ALTER TABLE MESSAGE 
MODIFY COLUMN conv_id INT NOT NULL;

ALTER TABLE MESSAGE
ADD CONSTRAINT fk_message_conversation 
FOREIGN KEY (conv_id) REFERENCES CONVERSATION(conv_id) ON DELETE CASCADE;

-- Add index for fast queries
CREATE INDEX idx_message_conv ON MESSAGE(conv_id, timestamp);

-- Verify constraint was added
SHOW CREATE TABLE MESSAGE;


SELECT COUNT(*) as total_users FROM USER;
SELECT COUNT(*) as total_conversations FROM CONVERSATION;
SELECT COUNT(*) as total_participants FROM CONVERSATION_PARTICIPANT;
SELECT COUNT(*) as total_messages FROM MESSAGE;

SELECT 
    c.conv_id,
    c.type,
    GROUP_CONCAT(DISTINCT u.username ORDER BY u.username SEPARATOR ', ') as participants,
    (SELECT COUNT(*) FROM MESSAGE m WHERE m.conv_id = c.conv_id) as message_count,
    c.last_message_at
FROM CONVERSATION c
JOIN CONVERSATION_PARTICIPANT cp ON cp.conversation_id = c.conv_id
JOIN USER u ON u.user_id = cp.user_id
GROUP BY c.conv_id
LIMIT 5;

SELECT * FROM CONVERSATION;
SELECT * FROM USERCONTACT;
SELECT * FROM MESSAGE;
SELECT * FROM USER;
SELECT * FROM CONVERSATION_PARTICIPANT;

CREATE TABLE USER_BACKUP AS SELECT * FROM USER;

CREATE TABLE USERCONTACT_BACKUP AS SELECT * FROM USERCONTACT;

SELECT COUNT(*) FROM USER_BACKUP;
SELECT COUNT(*) FROM USERCONTACT_BACKUP;


-- Delete all conversations and messages
 SET SQL_SAFE_UPDATES = 0;
SET FOREIGN_KEY_CHECKS = 0;

DELETE FROM MESSAGE;
DELETE FROM CONVERSATION_PARTICIPANT;
DELETE FROM CONVERSATION;

SET FOREIGN_KEY_CHECKS = 1;

-- Verify they're empty
SELECT COUNT(*) FROM MESSAGE;  -- Should be 0
SELECT COUNT(*) FROM CONVERSATION_PARTICIPANT;  -- Should be 0
SELECT COUNT(*) FROM CONVERSATION;  -- Should be 0

SELECT * FROM MESSAGE;

SELECT * FROM CONVERSATION_PARTICIPANT;

-- Check if conversations exist
SELECT COUNT(*) as direct_conversations 
FROM CONVERSATION 
WHERE type = 'direct';

-- Check if participants are set up
SELECT COUNT(*) as participants 
FROM CONVERSATION_PARTICIPANT;

USE messaging_app_db;

-- Add new columns for better file handling
ALTER TABLE MESSAGE 
ADD COLUMN attachment_name VARCHAR(255) NULL AFTER attachment_path,
ADD COLUMN attachment_type VARCHAR(50) NULL AFTER attachment_name,
ADD COLUMN attachment_size BIGINT NULL AFTER attachment_type;

-- Add index for faster queries on attachments
CREATE INDEX idx_message_attachment ON MESSAGE(attachment_path);

-- Verify the changes
		SHOW COLUMNS FROM MESSAGE LIKE 'attachment%';


SHOW COLUMNS FROM MESSAGE LIKE 'edited%';
SHOW COLUMNS FROM MESSAGE LIKE 'deleted%';

SELECT * FROM message_reactions;
SELECT * FROM USER;



