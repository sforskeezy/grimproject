CREATE TABLE `candidates` (
	`mint` text PRIMARY KEY NOT NULL,
	`until` integer NOT NULL,
	`checked` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `candidate_age` ON `candidates` (`checked`);--> statement-breakpoint
CREATE TABLE `lives` (
	`mint` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`started` integer NOT NULL,
	`seen` integer NOT NULL,
	`due` integer NOT NULL,
	`status` text NOT NULL,
	`death` integer,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `due_lives` ON `lives` (`due`);--> statement-breakpoint
CREATE INDEX `recent_lives` ON `lives` (`seen`);--> statement-breakpoint
CREATE INDEX `first_lives` ON `lives` (`started`);--> statement-breakpoint
CREATE TABLE `observations` (
	`mint` text NOT NULL,
	`slot` integer NOT NULL,
	`sample` text NOT NULL,
	PRIMARY KEY(`mint`, `slot`)
);
--> statement-breakpoint
CREATE TABLE `sweeps` (
	`slot` integer PRIMARY KEY NOT NULL,
	`started` integer NOT NULL,
	`finished` integer,
	`summary` text
);
