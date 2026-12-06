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
  --query "Stacks[0].Outputs[?OutputKey=='StaticBucketName'].OutputValue" \
  --output text)"

# 3. Open the game
aws cloudformation describe-stacks --stack-name barons-of-sol \
  --query "Stacks[0].Outputs[?OutputKey=='DistributionDomain'].OutputValue" \
  --output text
```

The build output is `frontend/dist`, and the game's entry point inside it is
`src/index.html` (`DefaultRootObject` in `aws-template.yaml`). Keep that path in
sync if the Vite `input` in `frontend/vite.config.mjs` ever moves.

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

- `DEPLOY_ROLE_ARN`: an IAM role trustable by this repo's GitHub OIDC.
- SSM parameters `/barons-of-sol/prod/cognito-pool-id` and
  `/barons-of-sol/prod/cognito-audience` (optional, empty disables auth).

`deploy.yaml` then builds, tests, deploys the stack, syncs the front end,
and invalidates the cache on every push to `prod`.

### Deployment role policy

Attach this inline policy to the role referenced by `DEPLOY_ROLE_ARN`.
Replace `<ACCOUNT_ID>` with your AWS account ID. It assumes `us-east-1`, as
configured in `deploy.yaml`; adjust the region if you deploy elsewhere.

The policy covers the SAM bootstrap stack, the serverless transform, the
CloudFormation-managed application resources, artifact uploads, frontend
sync, and CloudFront invalidation. It intentionally does not include
DynamoDB data-plane access: that belongs to the Lambda execution role SAM
creates, not to the deployment role.

CloudFormation's API Gateway resource providers enforce
`apigateway:TagResource` and `apigateway:UntagResource` when tagging stages,
even though the IAM console and Access Analyzer reject those literal action
names. `ManageHttpApi` therefore uses `apigateway:*` so the wildcard also
covers them. Keep its `Resource` list scoped to this deployment's API Gateway
paths rather than using `"Resource": "*"`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowSamServerlessTransform",
      "Effect": "Allow",
      "Action": "cloudformation:CreateChangeSet",
      "Resource": "arn:aws:cloudformation:us-east-1:aws:transform/Serverless-2016-10-31"
    },
    {
      "Sid": "ManageApplicationAndSamBootstrapStacks",
      "Effect": "Allow",
      "Action": [
        "cloudformation:CreateChangeSet",
        "cloudformation:DeleteChangeSet",
        "cloudformation:DescribeChangeSet",
        "cloudformation:DescribeStackEvents",
        "cloudformation:DescribeStacks",
        "cloudformation:ExecuteChangeSet",
        "cloudformation:GetTemplateSummary",
        "cloudformation:TagResource",
        "cloudformation:UntagResource"
      ],
      "Resource": [
        "arn:aws:cloudformation:us-east-1:<ACCOUNT_ID>:stack/barons-of-sol/*",
        "arn:aws:cloudformation:us-east-1:<ACCOUNT_ID>:stack/aws-sam-cli-managed-default/*"
      ]
    },
    {
      "Sid": "ManageDeploymentBuckets",
      "Effect": "Allow",
      "Action": [
        "s3:CreateBucket",
        "s3:DeleteBucket",
        "s3:DeleteBucketPolicy",
        "s3:GetBucketLocation",
        "s3:ListBucket",
        "s3:PutBucketPolicy",
        "s3:PutBucketPublicAccessBlock",
        "s3:PutBucketTagging",
        "s3:PutEncryptionConfiguration"
      ],
      "Resource": [
        "arn:aws:s3:::barons-of-sol-*",
        "arn:aws:s3:::aws-sam-cli-managed-*"
      ]
    },
    {
      "Sid": "EnableSamArtifactBucketVersioning",
      "Effect": "Allow",
      "Action": "s3:PutBucketVersioning",
      "Resource": "arn:aws:s3:::aws-sam-cli-managed-*"
    },
    {
      "Sid": "UploadArtifactsAndFrontend",
      "Effect": "Allow",
      "Action": [
        "s3:DeleteObject",
        "s3:GetObject",
        "s3:PutObject"
      ],
      "Resource": [
        "arn:aws:s3:::barons-of-sol-*/*",
        "arn:aws:s3:::aws-sam-cli-managed-*/*"
      ]
    },
    {
      "Sid": "ManageLambda",
      "Effect": "Allow",
      "Action": [
        "lambda:AddPermission",
        "lambda:CreateFunction",
        "lambda:DeleteFunction",
        "lambda:GetFunction",
        "lambda:RemovePermission",
        "lambda:TagResource",
        "lambda:UntagResource",
        "lambda:UpdateFunctionCode",
        "lambda:UpdateFunctionConfiguration"
      ],
      "Resource": "arn:aws:lambda:us-east-1:<ACCOUNT_ID>:function:barons-of-sol-api-prod"
    },
    {
      "Sid": "ManageLambdaExecutionRole",
      "Effect": "Allow",
      "Action": [
        "iam:AttachRolePolicy",
        "iam:CreateRole",
        "iam:DeleteRole",
        "iam:DeleteRolePolicy",
        "iam:DetachRolePolicy",
        "iam:GetRole",
        "iam:PutRolePolicy",
        "iam:TagRole",
        "iam:UntagRole",
        "iam:UpdateAssumeRolePolicy",
        "iam:UpdateRole"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*"
    },
    {
      "Sid": "PassOnlyLambdaExecutionRole",
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*",
      "Condition": {
        "StringEquals": {
          "iam:PassedToService": "lambda.amazonaws.com"
        }
      }
    },
    {
      "Sid": "ManageHttpApi",
      "Effect": "Allow",
      "Action": "apigateway:*",
      "Resource": [
        "arn:aws:apigateway:us-east-1::/apis",
        "arn:aws:apigateway:us-east-1::/apis/*",
        "arn:aws:apigateway:us-east-1::/tags/*"
      ]
    },
    {
      "Sid": "ManageGameTable",
      "Effect": "Allow",
      "Action": [
        "dynamodb:CreateTable",
        "dynamodb:DeleteTable",
        "dynamodb:DescribeTable",
        "dynamodb:TagResource",
        "dynamodb:UntagResource",
        "dynamodb:UpdateTable"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:<ACCOUNT_ID>:table/barons-of-sol-state"
    },
    {
      "Sid": "CreateCloudFrontResources",
      "Effect": "Allow",
      "Action": [
        "cloudfront:CreateDistribution",
        "cloudfront:CreateOriginAccessControl",
        "cloudfront:TagResource"
      ],
      "Resource": "*"
    },
    {
      "Sid": "ManageCloudFrontDistribution",
      "Effect": "Allow",
      "Action": [
        "cloudfront:CreateInvalidation",
        "cloudfront:DeleteDistribution",
        "cloudfront:GetDistribution",
        "cloudfront:GetDistributionConfig",
        "cloudfront:UntagResource",
        "cloudfront:UpdateDistribution"
      ],
      "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/*"
    },
    {
      "Sid": "ManageCloudFrontOriginAccessControl",
      "Effect": "Allow",
      "Action": [
        "cloudfront:DeleteOriginAccessControl",
        "cloudfront:GetOriginAccessControl",
        "cloudfront:GetOriginAccessControlConfig",
        "cloudfront:UpdateOriginAccessControl"
      ],
      "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:origin-access-control/*"
    },
    {
      "Sid": "ReadProductionConfiguration",
      "Effect": "Allow",
      "Action": "ssm:GetParameter",
      "Resource": [
        "arn:aws:ssm:us-east-1:<ACCOUNT_ID>:parameter/barons-of-sol/prod/cognito-pool-id",
        "arn:aws:ssm:us-east-1:<ACCOUNT_ID>:parameter/barons-of-sol/prod/cognito-audience"
      ]
    }
  ]
}
```

## Local development

Local setup, tests, and the two-terminal dev loop live in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Deployment-time configuration

Values arrive as SAM parameters, in this order of authority:

1. CI overrides (SSM-fed, see `deploy.yaml`)
2. `samconfig.toml` shared settings and production defaults
3. Template defaults (zero-setup `sam build`)

The Lambda sees them as environment variables via `backend/config.py`.
