# Phase 5 manual setup

The launch college (MITS Gwalior, `mitsgwl.ac.in`, Google allowed) arrives with the migrations. Nothing else is needed to launch.

**MW-017: adding or changing colleges in staging and production.** Run the CLI as a one-off ECS task with the API's task definition and a command override. For example:

```text
python -m app.cli colleges add --slug <slug> --name "<Name>" --city <City>
python -m app.cli colleges add-domain --slug <slug> --domain <domain>
```

Before passing `--google` (or `domain-google --allow`), confirm that the domain's mail is Google Workspace (`nslookup -type=mx <domain>` shows `aspmx.l.google.com` or `*.google.com`). Otherwise leave Google off: email codes still work.

Verify:

1. `python -m app.cli colleges list` shows the college.
2. `GET /v1/colleges` lists it.
3. A test address on the domain receives a code.
