-- Local only: a separate database for the automated test suite, so tests never
-- touch the development database. Runs once, when the data volume is created.
CREATE DATABASE campus_crush_test OWNER campus_crush;
