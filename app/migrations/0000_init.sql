CREATE TABLE `event` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`photo_id` text,
	`payload` text,
	`created_at` integer NOT NULL,
	`received_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`undone_at` integer,
	FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `event_photo_idx` ON `event` (`photo_id`);--> statement-breakpoint
CREATE INDEX `event_created_at_idx` ON `event` (`created_at`);--> statement-breakpoint
CREATE TABLE `game_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`tokens` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	CONSTRAINT "game_state_single_row" CHECK("game_state"."id" = 1),
	CONSTRAINT "game_state_tokens_check" CHECK("game_state"."tokens" >= 0)
);
--> statement-breakpoint
CREATE TABLE `photo` (
	`id` text PRIMARY KEY NOT NULL,
	`source_path` text NOT NULL,
	`source_format` text NOT NULL,
	`folder` text NOT NULL,
	`taken_at` text,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`latitude` real,
	`longitude` real,
	`thumb_key` text NOT NULL,
	`display_key` text NOT NULL,
	`hd_key` text,
	`sharpness_score` real,
	`visual_hash` text,
	`burst_id` text,
	`shuffle_rank` integer NOT NULL,
	`status` text DEFAULT 'to_sort' NOT NULL,
	`category` text,
	`love` integer,
	`sharpness` integer,
	`sorted_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	CONSTRAINT "photo_status_check" CHECK("photo"."status" in ('to_sort', 'sorted', 'rejected')),
	CONSTRAINT "photo_love_check" CHECK("photo"."love" between 1 and 4),
	CONSTRAINT "photo_sharpness_check" CHECK("photo"."sharpness" between 1 and 3)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photo_source_path_unique` ON `photo` (`source_path`);--> statement-breakpoint
CREATE INDEX `photo_queue_idx` ON `photo` (`status`,`shuffle_rank`);--> statement-breakpoint
CREATE INDEX `photo_burst_idx` ON `photo` (`burst_id`);--> statement-breakpoint
CREATE INDEX `photo_taken_at_idx` ON `photo` (`taken_at`);--> statement-breakpoint
CREATE TABLE `photo_suggestion` (
	`photo_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`source` text NOT NULL,
	`score` real,
	PRIMARY KEY(`photo_id`, `tag_id`, `source`),
	FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "photo_suggestion_source_check" CHECK("photo_suggestion"."source" in ('folder', 'ai'))
);
--> statement-breakpoint
CREATE TABLE `photo_tag` (
	`photo_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`photo_id`, `tag_id`),
	FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `photo_tag_tag_idx` ON `photo_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `photo_usage` (
	`photo_id` text NOT NULL,
	`usage` text NOT NULL,
	`enabled` integer NOT NULL,
	`forced` integer DEFAULT false NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	PRIMARY KEY(`photo_id`, `usage`),
	FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "photo_usage_usage_check" CHECK("photo_usage"."usage" in ('expo', 'insta', 'archive'))
);
--> statement-breakpoint
CREATE INDEX `photo_usage_usage_idx` ON `photo_usage` (`usage`,`enabled`);--> statement-breakpoint
CREATE TABLE `progress` (
	`tag_id` text PRIMARY KEY NOT NULL,
	`level` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "progress_level_check" CHECK("progress"."level" >= 0)
);
--> statement-breakpoint
CREATE TABLE `tag` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`category` text,
	`label` text NOT NULL,
	`color` text,
	`emoji` text,
	`is_custom` integer DEFAULT false NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	CONSTRAINT "tag_kind_check" CHECK("tag"."kind" in ('subject', 'defect', 'mood', 'free'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tag_label_unique` ON `tag` (`kind`,lower("label"));