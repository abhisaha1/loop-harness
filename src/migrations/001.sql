CREATE TABLE workflows (id TEXT PRIMARY KEY, goal TEXT NOT NULL);
CREATE TABLE versions (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE jobs (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE edges (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE runs (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE events (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE artifacts (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));
CREATE TABLE learnings (workflow_id TEXT NOT NULL REFERENCES workflows(id), id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)), PRIMARY KEY(workflow_id,id));