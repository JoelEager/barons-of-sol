# Deploying Barons of Sol

Everything scales to zero: no warmers, no always-on compute. The static front
end is served from S3 through CloudFront; `/api/*` routes through the same
CloudFront domain to a Lambda behind an HTTP API. The on-demand DynamoDB
table, S3, CloudFront, and the free request tiers mean a small
game instance typically costs $0–1/month.

## Deploying your own copy

Prerequisites: an AWS account, the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
configured (`aws configure`), and [AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
# 1. Build and deploy the stack
sam build
sam deploy --guided
#   - Stack name: barons-of-sol
#   - Region: your choice (e.g. us-east-1)
#   - Allow SAM to create the changeset: yes
#   - Parameters: leave Cognito* empty to run without login (see below)

# 2. Build the front end and sync it to your bucket
cd frontend && npm install && npm run build && cd ..
aws s3 sync frontend/dist "s3://$(aws cloudformation describe-stacks \
  --stack-name barons-of-sol \
  --query "stacks[0].outputs[?OutputKey=='StaticBucketName'].OutputValue" \
  --output text)"

# 3. Open the game
aws cloudformation describe-stacks --stack-name barons-of-sol \
  --query "stacks[0].outputs[?OutputKey=='DistributionDomain'].OutputValue" \
  --output text
```

The `DistributionDomain` output is your game URL. Re-run step 2 after every
front-end change (`aws cloudfront create-invalidation` if you need to flush
the cache).

## Authentication

A board game needs identity, not accounts. The default mode has no login:

| Part | Job |
|---|---|
| Game ID | long random string, given out by the host |
| Player token | random string created when a player joins, kept in the browser |
| Lambda check | each move carries the player's token; the server matches it to a seat |
| Turn rule | the token owner may act only on their turn |

Unguessable IDs make stealing a seat as unlikely as copying a door key. The
game never trusts a display name; the token decides whose turn it is.

`backend/auth.py` holds the seam, `get_player(event, config)`:

- **Cognito configured:** the API Gateway JWT authorizer has already
  verified the token; the Lambda reads the `sub` claim from
  `requestContext.authorizer.jwt.claims`.
- **No Cognito:** the front end sends the player token in a header and the
  Lambda accepts it as the player id. This is also the dev and test mode:
  unit tests call `get_player` with fake events, no pool needed.

Enable Cognito to get persistent accounts:

```bash
sam deploy --parameter-overrides \
  CognitoPoolId=us-east-1_xxxxx CognitoAudience=<app-client-id>
```

## Deploying via CI

Push to a `prod` branch with two repository secrets/SSM values set:

- `DEPLOY_ROLE_ARN`: an IAM role trustable by this repo's GitHub OIDC
  (needs S3, CloudFront, CloudFormation, DynamoDB, API Gateway, Lambda, and
  `ssm:GetParameter` on `/barons-of-sol/*`).
- SSM parameters `/barons-of-sol/prod/cognito-pool-id` and
  `/barons-of-sol/prod/cognito-audience` (optional, empty disables auth).

`deploy.yaml` then builds, tests, deploys the stack, syncs the front end,
and invalidates the cache on every push to `prod`.

## Local development

Local setup, tests, and the two-terminal dev loop live in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Deployment-time configuration

Values arrive as SAM parameters, in this order of authority:

1. CI overrides (SSM-fed, see `deploy.yaml`)
2. `samconfig.toml` shared settings and production defaults
3. Template defaults (zero-setup `sam build`)

The Lambda sees them as environment variables via `backend/config.py`.
