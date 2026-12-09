// src/server/db/migrations.ts
/**
 * Admin-owned schema. Append only. The member app never touches these tables.
 * Times are epoch ms. Staff ids are copied from `users.id` (see import-staff.ts), so `employees.id`
 * is also the value historical `actor_id` / `created_by` columns hold.
 */
export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

const T = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "employee schema",
    statements: [
      `CREATE TABLE IF NOT EXISTS employee_roles (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(60) NOT NULL,
        description VARCHAR(200) NOT NULL DEFAULT '',
        permissions TEXT NOT NULL,
        is_owner TINYINT(1) NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE KEY employee_roles_name (name)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employees (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(40) NOT NULL,
        password_hash VARCHAR(200) NOT NULL,
        name VARCHAR(100) NOT NULL DEFAULT '',
        status ENUM('active','suspended') NOT NULL DEFAULT 'active',
        employee_role_id INT NULL,
        totp_secret VARCHAR(64) NULL,
        totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
        totp_last_step BIGINT NULL,
        must_change_password TINYINT(1) NOT NULL DEFAULT 0,
        note VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        last_login_at BIGINT NULL,
        last_ip VARCHAR(45) NULL,
        UNIQUE KEY employees_username (username),
        CONSTRAINT employees_role_fk FOREIGN KEY (employee_role_id) REFERENCES employee_roles (id)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_sessions (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        last_seen_at BIGINT NOT NULL,
        ip VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        KEY employee_sessions_employee (employee_id),
        KEY employee_sessions_expires (expires_at),
        CONSTRAINT employee_sessions_fk FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_session_ends (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        reason VARCHAR(20) NOT NULL,
        ended_at BIGINT NOT NULL,
        by_ip VARCHAR(45) NULL,
        KEY employee_session_ends_at (ended_at),
        KEY employee_session_ends_employee (employee_id)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_login_challenges (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        employee_id INT NOT NULL,
        next_path VARCHAR(200) NOT NULL DEFAULT '/',
        attempts INT NOT NULL DEFAULT 0,
        expires_at BIGINT NOT NULL,
        KEY employee_login_challenges_expires (expires_at),
        CONSTRAINT employee_login_challenges_fk FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE CASCADE
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_login_attempts (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        identifier VARCHAR(100) NOT NULL,
        ip VARCHAR(45) NULL,
        at BIGINT NOT NULL,
        KEY employee_login_attempts_ident (identifier, at),
        KEY employee_login_attempts_ip (ip, at)
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS employee_auth_log (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        employee_id INT NULL,
        identifier VARCHAR(100) NULL,
        event VARCHAR(30) NOT NULL,
        ip VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        created_at BIGINT NOT NULL,
        KEY employee_auth_log_employee (employee_id, created_at),
        KEY employee_auth_log_created (created_at)
      ) ${T}`,
    ],
  },
  {
    version: 2,
    name: "employee avatar",
    statements: ["ALTER TABLE employees ADD COLUMN IF NOT EXISTS avatar VARCHAR(16) NULL"],
  },
  {
    // A deleted account keeps its row, so history still names who did what.
    version: 3,
    name: "employee deletion",
    statements: ["ALTER TABLE employees ADD COLUMN IF NOT EXISTS deleted_at BIGINT NULL"],
  },
  {
    // The linked LINE account: one row of state shared by the back office and the worker, and the
    // library's session (encrypted).
    version: 4,
    name: "line connection",
    statements: [
      `CREATE TABLE IF NOT EXISTS line_connection (
        id TINYINT NOT NULL PRIMARY KEY,
        wanted TINYINT(1) NOT NULL DEFAULT 0,
        status VARCHAR(16) NOT NULL DEFAULT 'disconnected',
        requested_at BIGINT NOT NULL DEFAULT 0,
        qr_url VARCHAR(1000) NULL,
        pincode VARCHAR(12) NULL,
        display_name VARCHAR(100) NULL,
        error VARCHAR(20) NULL,
        worker_seen_at BIGINT NULL
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS line_session (
        name VARCHAR(190) NOT NULL PRIMARY KEY,
        value MEDIUMTEXT NOT NULL
      ) ${T}`,
    ],
  },
  {
    // Friends of the linked account, who of them is recorded, and the messages received from those.
    version: 5,
    name: "line chats",
    statements: [
      `CREATE TABLE IF NOT EXISTS line_contacts (
        mid VARCHAR(40) NOT NULL PRIMARY KEY,
        name VARCHAR(100) NOT NULL DEFAULT '',
        friend TINYINT(1) NOT NULL DEFAULT 0,
        recorded TINYINT(1) NOT NULL DEFAULT 0,
        updated_at BIGINT NOT NULL
      ) ${T}`,
      `CREATE TABLE IF NOT EXISTS line_messages (
        message_id VARCHAR(32) NOT NULL PRIMARY KEY,
        mid VARCHAR(40) NOT NULL,
        type VARCHAR(16) NOT NULL,
        text TEXT NULL,
        sent_at BIGINT NOT NULL,
        unsent_at BIGINT NULL,
        created_at BIGINT NOT NULL,
        KEY line_messages_chat (mid, sent_at),
        KEY line_messages_sent (sent_at)
      ) ${T}`,
    ],
  },
  {
    // Only chosen people are kept (and, for their name, those whose messages are still stored).
    version: 6,
    name: "line contacts chosen only",
    statements: [
      "DELETE FROM line_contacts WHERE recorded = 0 AND NOT EXISTS (SELECT 1 FROM line_messages m WHERE m.mid = line_contacts.mid)",
      "ALTER TABLE line_contacts DROP COLUMN IF EXISTS friend",
    ],
  },
  {
    // The friend list is read from LINE only when the owner asks for it.
    version: 7,
    name: "line contacts on demand",
    statements: ["ALTER TABLE line_connection ADD COLUMN IF NOT EXISTS contacts_asked_at BIGINT NOT NULL DEFAULT 0"],
  },
  {
    // The message as received, as JSON, so nothing about it is lost to the columns above.
    version: 8,
    name: "line message json",
    statements: ["ALTER TABLE line_messages ADD COLUMN IF NOT EXISTS raw MEDIUMTEXT NULL AFTER text"],
  },
  {
    // Cards saved before their summary was shown.
    version: 9,
    name: "line card summaries",
    statements: [
      `UPDATE line_messages SET text = LEFT(JSON_VALUE(raw, '$.contentMetadata.ALT_TEXT'), 10000)
       WHERE type IN ('FLEX', 'RICH') AND text IS NULL AND raw IS NOT NULL`,
    ],
  },
  {
    // A result recorded from the result API whose payout waits for a person: approved (then paid), or
    // withdrawn (the round goes back to be typed). A round without a row here is paid as usual.
    version: 10,
    name: "payout holds",
    statements: [
      `CREATE TABLE IF NOT EXISTS payout_holds (
        round_id INT NOT NULL PRIMARY KEY,
        held_at BIGINT NOT NULL,
        approved_by INT NULL,
        approved_at BIGINT NULL,
        withdrawn_by INT NULL,
        withdrawn_at BIGINT NULL,
        KEY payout_holds_open (approved_at, withdrawn_at)
      ) ${T}`,
    ],
  },
  {
    // What each member was paid back for the net loss of a week; the key makes paying idempotent.
    version: 11,
    name: "weekly cashback",
    statements: [
      `CREATE TABLE IF NOT EXISTS cashback_weekly (
        user_id INT NOT NULL,
        week_key CHAR(10) NOT NULL,
        net_loss BIGINT NOT NULL,
        bp INT NOT NULL,
        amount BIGINT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, week_key),
        KEY cashback_weekly_week (week_key)
      ) ${T}`,
    ],
  },
];

/** Every table this app creates, children first (tests truncate and drop in this order). */
export const APP_TABLES = [
  "cashback_weekly",
  "payout_holds",
  "line_messages",
  "line_contacts",
  "line_session",
  "line_connection",
  "employee_auth_log",
  "employee_login_attempts",
  "employee_login_challenges",
  "employee_session_ends",
  "employee_sessions",
  "employees",
  "employee_roles",
  "schema_migrations_admin",
] as const;
