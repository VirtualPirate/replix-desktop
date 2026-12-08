// Ordered schema migrations. `PRAGMA user_version` = how many have run.
// Append a new string to change the schema; never edit one that shipped.
export const migrations: string[] = [
  /* 1 */ `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    app_url TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL,
    analysis TEXT,
    analysis_log TEXT,
    login TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE demos (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    named INTEGER NOT NULL,
    phase TEXT NOT NULL,
    brief TEXT NOT NULL,
    scenes TEXT NOT NULL,
    settings TEXT NOT NULL,
    selected_scene_id TEXT,
    tab TEXT NOT NULL,
    create_started_at INTEGER,
    needs_update INTEGER NOT NULL DEFAULT 0,
    version INTEGER,
    based_on INTEGER,
    ready INTEGER,
    after_create TEXT,
    watch TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX demos_project ON demos(project_id);
  -- Message ids are not unique across demos (a duplicated demo copies its chat).
  CREATE TABLE messages (
    demo_id TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    id TEXT NOT NULL,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    card TEXT,
    key TEXT,
    retry TEXT,
    PRIMARY KEY (demo_id, seq)
  );
  CREATE TABLE versions (
    demo_id TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    name TEXT,
    scenes TEXT NOT NULL,
    settings TEXT NOT NULL,
    format TEXT,
    created_at INTEGER NOT NULL,
    downloaded_at INTEGER,
    access TEXT,
    video TEXT,
    thumb TEXT,
    duration REAL,
    protected TEXT,
    sizes TEXT,
    PRIMARY KEY (demo_id, number)
  );
  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    project_id TEXT NOT NULL,
    demo_id TEXT,
    status TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    error TEXT,
    dir TEXT
  );
  CREATE INDEX jobs_status ON jobs(status);
  `,
  /* 2: the minimal app. Old rows are not converted. Rows are saved whole: `data` is the JSON Project / Demo. */ `
  DROP TABLE messages;
  DROP TABLE versions;
  DROP TABLE jobs;
  DROP TABLE demos;
  DROP TABLE projects;
  DROP TABLE settings;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE demos (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    data TEXT NOT NULL
  );
  CREATE INDEX demos_project ON demos(project_id);
  `,
  /* 3: the user's music. `data` is the JSON UserTrack; main writes these rows (music:*), never db.save. */ `
  CREATE TABLE music (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  `,
  /* 4: frames. A walkthrough or polished demo with a version (no style: saved before styles, a walkthrough) and no
     frame keeps the browser bar its pages were made with; the rest take their style's default (frameOf). Only the
     demo's options change, not its messages' or versions'. */ `
  UPDATE demos SET data = json_set(data, '$.options.frame', 'browser')
  WHERE coalesce(json_extract(data, '$.style'), 'walkthrough') IN ('walkthrough', 'polished')
    AND json_array_length(data, '$.versions') > 0
    AND json_type(data, '$.options') = 'object'
    AND json_extract(data, '$.options.frame') IS NULL;
  `,
  /* 5: the user's styles. `data` is the JSON UserStyle; main writes these rows (styles:*, style jobs), never db.save. */ `
  CREATE TABLE styles (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  `,
];
