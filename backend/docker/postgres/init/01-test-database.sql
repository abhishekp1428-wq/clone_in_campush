-- Local only: separate databases for the automated suites, so tests never touch
-- the development database. Runs once, when the data volume is created
-- (existing volumes: see docs/03-engineering/build-phases/phase-04/TESTING.md).
CREATE DATABASE campus_crush_test OWNER campus_crush;   -- pytest (rebuilt every run)
CREATE DATABASE campus_crush_e2e OWNER campus_crush;    -- Playwright browser tests
