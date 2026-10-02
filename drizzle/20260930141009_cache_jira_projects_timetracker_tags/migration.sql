CREATE TABLE `jira_projects` (
	`id` text PRIMARY KEY,
	`key` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`project_type_key` text,
	`avatar_url` text
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`resource` text PRIMARY KEY,
	`synced_at` integer,
	`last_attempt_at` integer NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE TABLE `timetracker_tags` (
	`id` integer PRIMARY KEY,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`color_index` integer,
	`archived` integer NOT NULL
);
