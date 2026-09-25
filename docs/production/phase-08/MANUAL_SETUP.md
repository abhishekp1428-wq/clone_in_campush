# Phase 8 manual setup

None of this is needed locally. `docker compose up -d` runs RustFS, and `python -m app.cli media setup-local-bucket` creates the local bucket with the CORS rule and the `uploads/` expiry rule below. Values below use `<env>` for `staging` or `production`, `<region>` for the bucket's region (e.g. `ap-south-1`) and `<app-domain>` for the app's domain.

## MW-022: the photo bucket (S3)

One bucket per environment: `campus-crush-media-<env>`.

1. **Create** it in `<region>`. Object Ownership: *Bucket owner enforced* (ACLs off). **Block all public access**: all four settings on. Default encryption: SSE-S3 (or SSE-KMS with a key the task role may use). Versioning: **off**, so a deleted photo is really gone. If it must be on, add a noncurrent-version expiration of 1 day.
2. **Bucket policy**: deny any request without TLS.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "TlsOnly",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::campus-crush-media-<env>", "arn:aws:s3:::campus-crush-media-<env>/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

3. **CORS**: the browser uploads with a POST to the bucket.

```json
[
  {
    "AllowedOrigins": ["https://<app-domain>"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 600
  }
]
```

4. **Lifecycle**: originals that were never processed, and failed photos' originals, go after a day.

```json
{
  "Rules": [
    { "ID": "expire-unprocessed-uploads", "Filter": { "Prefix": "uploads/" }, "Status": "Enabled", "Expiration": { "Days": 1 } },
    { "ID": "abort-incomplete-multipart", "Filter": {}, "Status": "Enabled", "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 } }
  ]
}
```

5. **Task definition**: set `MEDIA_BUCKET=campus-crush-media-<env>` and `MEDIA_REGION=<region>`. Leave `MEDIA_S3_ENDPOINT_URL`, `MEDIA_ACCESS_KEY_ID` and `MEDIA_SECRET_ACCESS_KEY` **unset**; the API refuses them in staging and production.

**Verify**:

- `aws s3api get-public-access-block --bucket campus-crush-media-<env>` shows four `true`.
- Upload a photo in the app. `aws s3 ls s3://campus-crush-media-<env>/media/` lists `<asset>/large.jpg` and `small.jpg`, and `uploads/` is empty afterwards.
- Opening a photo URL without its `?X-Amz-…` query string gives 403.

## MW-023: IAM for the API task role (S3 and Rekognition moderation)

The API signs upload forms and photo URLs with its task role, so the role needs the permissions those requests use. Presigned requests are only as valid as the role's temporary credentials, which ECS rotates well within the one-hour URL lifetime.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PhotoObjects",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::campus-crush-media-<env>/*"
    },
    {
      "Sid": "PhotoModeration",
      "Effect": "Allow",
      "Action": "rekognition:DetectModerationLabels",
      "Resource": "*"
    }
  ]
}
```

In the task definition, set `MEDIA_MODERATION_PROVIDER=aws_rekognition` and `MEDIA_MODERATION_REGION=<region>` (Rekognition image moderation is available in `ap-south-1`).

**Verify**: in staging, a photo goes from "Adding photo" to the grid. The logs show `media_job_finished` with `outcome=ready`, and the asset's `moderation.provider` is `aws_rekognition`.

## MW-024: Trust & Safety, the moderation policy (before production)

Review `BLOCKED_LABELS` in `backend/app/modules/media/moderation.py` and `MEDIA_MODERATION_MIN_CONFIDENCE` (default 80) with whoever owns community standards. At launch the policy refuses:

- explicit content;
- nudity short of swimwear;
- violence, including weapons;
- visually disturbing imagery;
- hate symbols.

It allows swimwear, shirtless photos, alcohol, smoking and kissing.

Decide also how a student appeals a wrongly refused photo. Today they get "That photo doesn't fit our community guidelines" and can try another.

**Verify**: in staging, try a set of reference photos (allowed and not allowed) and record the outcomes.

## MW-025: CSP additions for photos (extends MW-016)

When the CloudFront response-headers policy adds a Content-Security-Policy, include the bucket's origin:

- `img-src 'self' data: blob: https://campus-crush-media-<env>.s3.<region>.amazonaws.com`
- `connect-src … https://campus-crush-media-<env>.s3.<region>.amazonaws.com` (the upload POST)

**Verify**: there are no CSP violations in the console while uploading and viewing photos.

## MW-026 (optional): a separate worker service

The default is `MEDIA_WORKER=embedded`: each API task also processes photos, one at a time. When photo volume grows:

1. Add an ECS service running the same image with the command `python -m app.worker`, the same environment and task role, and no load balancer.
2. Set `MEDIA_WORKER=external` on the API.

Any number of workers can run together (jobs are claimed with `SKIP LOCKED`).

**Verify**: API tasks log no `media_worker_started`, the worker service does, and uploads still become ready.

## MW-027 (optional): serve photos through CloudFront

For lower latency and egress cost at scale:

1. Put a CloudFront distribution in front of the bucket with Origin Access Control (the bucket stays private).
2. Create a CloudFront key group, and keep its private key in Secrets Manager.
3. Replace `ObjectStorage.view_url` with CloudFront signed URLs.

This isn't needed at launch: presigned S3 URLs are private, and they are reused for half their lifetime so browsers cache the images.
