# Phase 16 manual setup

**None.**

This phase added one read endpoint over a table that already existed. It needs:

- no new environment variable,
- no new provider or account,
- no migration (`duo_moments` was created by migration `a4e7c2d9f610`,
  Phase 14),
- no change to CORS, DNS or storage.

Deploying it is the ordinary application deploy. The only operational note is
that the endpoint reads along the existing
`ix_duo_moments_match_id_created_at` index, so no index needs adding as a
Duo's history grows.
