# Deploying Barons of Sol

The static front end is served from S3 through CloudFront; `/api/*` routes 
through the same CloudFront domain to a Lambda behind an HTTP API. The 
on-demand DynamoDB table, S3, CloudFront, and the free request tiers mean an 
instance typically costs $0–1/month.

## Deploying manually

Prerequisites: an AWS account, the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
configured (`aws configure`), and [AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
# 1. Build and deploy the stack
sam build
sam deploy --guided
#   - Stack name: barons-of-sol
#   - Region: your choice (e.g. us-east-1)
#   - Allow SAM to create the changeset: yes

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
`index.html` (`DefaultRootObject` in `aws-template.yaml`).

The `SiteUrl` output (or `DistributionDomain` without a custom domain) is your
game URL. Re-run step 2 after every front-end change (`aws cloudfront
create-invalidation` if you need to flush the cache).

**Console changes:** CloudFormation applies the full distribution configuration
on each deploy. Settings you add only in the CloudFront console (alternate
domain, certificate, web ACL, and so on) are removed on the next deploy unless
they are represented in `aws-template.yaml` or passed as SAM parameters.

## Authentication

A board game needs identity, not accounts. There is no login:

| Part | Job |
|---|---|
| Game ID | long random string, given out by the host |
| Player token | random string created when a player joins, kept in the browser |
| Lambda check | each move carries the player token in the `x-player-token` header; the server matches it to a seat |
| Turn rule | the token owner may act only on their turn |

Unguessable IDs make stealing a seat as unlikely as copying a door key. The
game never trusts a display name; the token decides whose turn it is.

## Deploying via CI

Push to a `prod` branch with:

- `DEPLOY_ROLE_ARN` (secret): an IAM role trustable by this repo's GitHub OIDC.
- `FLAT_RATE_PLAN` (repository variable, optional): set to `true` when the
  prod distribution is on a CloudFront flat-rate plan (see below).
- `WEB_ACL_ID` (repository variable, optional): global-scope WAFv2 web ACL ARN
  (required when `FLAT_RATE_PLAN` is `true`).
- `DOMAIN_NAME` and `CERTIFICATE_ARN` (repository variables, optional; see
  custom domain below).

`deploy.yaml` then builds, tests, deploys the stack, syncs the front end,
and invalidates the cache on every push to `prod`.

### CloudFront flat-rate pricing

If your distribution uses a CloudFront **flat-rate pricing plan** (Free, Pro,
Business, or Premium), set both repository variables before deploying:

- `FLAT_RATE_PLAN=true` — passes `FlatRatePlan=true` so the stack omits
  **price class** (`PriceClass_100` in pay-as-you-go mode). AWS manages edge
  selection on flat-rate plans and rejects a configured price class.
- `WEB_ACL_ID` — the WAF console **CloudFront/global** web ACL ARN (e.g.
  `arn:aws:wafv2:us-east-1:123456789012:global/webacl/...`). A web ACL must
  stay attached on any flat-rate plan; the template asserts it when
  `FlatRatePlan` is true.

This stack does not use other flat-rate-incompatible settings from AWS's
unsupported-features list (staging/continuous deployment, real-time logs,
legacy cache/origin settings, and so on). Default deploys leave both variables
unset: pay-as-you-go pricing, `PriceClass_100`, and no WAF.

If you cancel the flat-rate plan, **clear both `FLAT_RATE_PLAN` and
`WEB_ACL_ID`** so later deploys do not keep omitting price class or referencing
a pay-as-you-go WAF ACL.

### Custom domain (alternate domain name)

To serve the game at your own hostname (for example `game.example.com`):

1. Request or import an ACM certificate in **us-east-1** (required for
   CloudFront) and complete DNS validation.
2. Deploy with `DomainName` and `CertificateArn` SAM parameters, or set CI
   variables `DOMAIN_NAME` and `CERTIFICATE_ARN` to the hostname and cert ARN.
3. Create a DNS record at your registrar or DNS host (CNAME or alias) pointing
   at the distribution's `DistributionDomain` output. DNS is outside this
   template.

Leave both parameters empty (and both CI variables unset) to use the default
`*.cloudfront.net` domain only. The stack's `SiteUrl` output reflects the
custom hostname when configured.

### Deployment role policy

Attach this inline policy to the role referenced by `DEPLOY_ROLE_ARN` **after**
the permissions-boundary steps below. Replace placeholders as in the boundary
section (`<ACCOUNT_ID>`, `<API_ID>`, `<DISTRIBUTION_ID>`). The examples assume
`us-east-1`, as configured in `deploy.yaml`; adjust the region if you deploy
elsewhere.

The policy covers the SAM bootstrap stack, the serverless transform, the
CloudFormation-managed application resources, artifact uploads, frontend
sync, and CloudFront invalidation. It intentionally does not include
DynamoDB data-plane access: that belongs to the Lambda execution role SAM
creates, not to the deployment role. The IAM role statements only allow
managing the Lambda execution role while it carries the
`barons-of-sol-ci-boundary` permissions boundary, so the CI role cannot give
that role more access than the boundary allows.

API Gateway permissions use the five HTTP verbs (`apigateway:GET`, `POST`,
`PUT`, `PATCH`, `DELETE`), which cover the tagging calls CloudFormation makes
on the API and its stages. `ManageHttpApi` is scoped to this deployment's API
and its sub-resources (stages, routes, integrations). If the API is ever
recreated, update `<API_ID>` in both this policy and the boundary policy.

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
        "cloudformation:UntagResource",
        "cloudformation:GetTemplate",
        "cloudformation:DescribeStackResource"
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
      "Sid": "ReadLambdaExecutionRole",
      "Effect": "Allow",
      "Action": [
        "iam:GetRole",
        "iam:GetRolePolicy",
        "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*"
    },
    {
      "Sid": "CreateLambdaExecutionRoleOnlyWithBoundary",
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:PutRolePermissionsBoundary"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*",
      "Condition": {
        "StringEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::<ACCOUNT_ID>:policy/barons-of-sol-ci-boundary"
        }
      }
    },
    {
      "Sid": "ManageLambdaExecutionRoleThatHasBoundary",
      "Effect": "Allow",
      "Action": [
        "iam:DeleteRole",
        "iam:PutRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:UpdateRole",
        "iam:UpdateAssumeRolePolicy",
        "iam:TagRole",
        "iam:UntagRole"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*",
      "Condition": {
        "StringEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::<ACCOUNT_ID>:policy/barons-of-sol-ci-boundary"
        }
      }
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
      "Action": [
        "apigateway:GET",
        "apigateway:POST",
        "apigateway:PUT",
        "apigateway:PATCH",
        "apigateway:DELETE"
      ],
      "Resource": [
        "arn:aws:apigateway:us-east-1::/apis",
        "arn:aws:apigateway:us-east-1::/apis/<API_ID>",
        "arn:aws:apigateway:us-east-1::/apis/<API_ID>/*"
      ]
    },
    {
      "Sid": "ManageGameTable",
      "Effect": "Allow",
      "Action": [
        "dynamodb:CreateTable",
        "dynamodb:DeleteTable",
        "dynamodb:DescribeTable",
        "dynamodb:DescribeTimeToLive",
        "dynamodb:TagResource",
        "dynamodb:UntagResource",
        "dynamodb:UpdateTable",
        "dynamodb:UpdateTimeToLive"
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
      "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<DISTRIBUTION_ID>"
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
    }
  ]
}
```

### Permissions boundary

The deploy role and the Lambda execution role both carry the customer-managed
policy `barons-of-sol-ci-boundary` as a **permissions boundary**. It caps what
either role can do: deploy and run this app only, and it blocks changes to the
deploy role itself, to the boundary policy document, and to IAM users and keys.
`aws-template.yaml` sets the boundary on the Lambda execution role via
`Globals.Function.PermissionsBoundary`. The deploy role gets the same boundary
in IAM (see setup steps).

Before you substitute placeholders, read the notes:

- `<ACCOUNT_ID>` — your AWS account ID.
- `<API_ID>` — HTTP API id from API Gateway after the stack exists (or from
  CloudFormation). Update both policies if the API is recreated.
- `<DISTRIBUTION_ID>` — CloudFront distribution id after the stack exists.
  Update both policies if the distribution is recreated.
- `<DEPLOY_ROLE_NAME>` — IAM **role name** (not ARN) for GitHub Actions deploy,
  the role behind `DEPLOY_ROLE_ARN`. The boundary denies self-modification of
  this role.

Create the managed policy from this document (name:
`barons-of-sol-ci-boundary`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudFormationStacks",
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
        "cloudformation:UntagResource",
        "cloudformation:GetTemplate",
        "cloudformation:DescribeStackResource"
      ],
      "Resource": [
        "arn:aws:cloudformation:us-east-1:<ACCOUNT_ID>:stack/barons-of-sol/*",
        "arn:aws:cloudformation:us-east-1:<ACCOUNT_ID>:stack/aws-sam-cli-managed-default/*",
        "arn:aws:cloudformation:us-east-1:aws:transform/Serverless-2016-10-31"
      ]
    },
    {
      "Sid": "DeploymentBuckets",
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
        "s3:PutEncryptionConfiguration",
        "s3:PutBucketVersioning"
      ],
      "Resource": [
        "arn:aws:s3:::barons-of-sol-*",
        "arn:aws:s3:::aws-sam-cli-managed-*"
      ]
    },
    {
      "Sid": "DeploymentBucketObjects",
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
      "Sid": "ApiLambda",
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
      "Sid": "StackRoles",
      "Effect": "Allow",
      "Action": [
        "iam:GetRole",
        "iam:GetRolePolicy",
        "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies",
        "iam:CreateRole",
        "iam:PutRolePermissionsBoundary",
        "iam:DeleteRole",
        "iam:PutRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:UpdateRole",
        "iam:UpdateAssumeRolePolicy",
        "iam:TagRole",
        "iam:UntagRole"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*"
    },
    {
      "Sid": "PassStackRoleToLambda",
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/barons-of-sol-ApiLambdaFunctionRole-*"
    },
    {
      "Sid": "HttpApi",
      "Effect": "Allow",
      "Action": [
        "apigateway:GET",
        "apigateway:POST",
        "apigateway:PUT",
        "apigateway:PATCH",
        "apigateway:DELETE"
      ],
      "Resource": [
        "arn:aws:apigateway:us-east-1::/apis",
        "arn:aws:apigateway:us-east-1::/apis/<API_ID>",
        "arn:aws:apigateway:us-east-1::/apis/<API_ID>/*"
      ]
    },
    {
      "Sid": "GameTableManagement",
      "Effect": "Allow",
      "Action": [
        "dynamodb:CreateTable",
        "dynamodb:DeleteTable",
        "dynamodb:DescribeTable",
        "dynamodb:DescribeTimeToLive",
        "dynamodb:TagResource",
        "dynamodb:UntagResource",
        "dynamodb:UpdateTable",
        "dynamodb:UpdateTimeToLive"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:<ACCOUNT_ID>:table/barons-of-sol-state"
    },
    {
      "Sid": "CloudFrontCreate",
      "Effect": "Allow",
      "Action": [
        "cloudfront:CreateDistribution",
        "cloudfront:CreateOriginAccessControl",
        "cloudfront:TagResource"
      ],
      "Resource": "*"
    },
    {
      "Sid": "CloudFrontDistribution",
      "Effect": "Allow",
      "Action": [
        "cloudfront:CreateInvalidation",
        "cloudfront:DeleteDistribution",
        "cloudfront:GetDistribution",
        "cloudfront:GetDistributionConfig",
        "cloudfront:UntagResource",
        "cloudfront:UpdateDistribution"
      ],
      "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<DISTRIBUTION_ID>"
    },
    {
      "Sid": "CloudFrontOriginAccessControl",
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
      "Sid": "LambdaRuntimeOnlyForStackRoles",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyChangingThisBoundaryPolicy",
      "Effect": "Deny",
      "Action": [
        "iam:CreatePolicyVersion",
        "iam:DeletePolicyVersion",
        "iam:SetDefaultPolicyVersion",
        "iam:DeletePolicy"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:policy/barons-of-sol-ci-boundary"
    },
    {
      "Sid": "DenyChangingTheCiRoleItself",
      "Effect": "Deny",
      "Action": [
        "iam:PutRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:UpdateAssumeRolePolicy",
        "iam:UpdateRole",
        "iam:PutRolePermissionsBoundary",
        "iam:DeleteRolePermissionsBoundary",
        "iam:DeleteRole",
        "iam:TagRole",
        "iam:UntagRole",
        "iam:CreateRole"
      ],
      "Resource": "arn:aws:iam::<ACCOUNT_ID>:role/<DEPLOY_ROLE_NAME>"
    },
    {
      "Sid": "DenyRemovingAnyRoleBoundary",
      "Effect": "Deny",
      "Action": "iam:DeleteRolePermissionsBoundary",
      "Resource": "*"
    },
    {
      "Sid": "DenyUsersAndAccessKeys",
      "Effect": "Deny",
      "Action": [
        "iam:CreateUser",
        "iam:CreateAccessKey",
        "iam:CreateLoginProfile",
        "iam:UpdateLoginProfile",
        "iam:AttachUserPolicy",
        "iam:PutUserPolicy",
        "iam:CreatePolicy",
        "iam:CreatePolicyVersion",
        "iam:SetDefaultPolicyVersion",
        "iam:AttachGroupPolicy",
        "iam:PutGroupPolicy",
        "iam:AddUserToGroup",
        "iam:CreateServiceLinkedRole",
        "sts:AssumeRole"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyRoleCreationWithoutBoundary",
      "Effect": "Deny",
      "Action": [
        "iam:CreateRole",
        "iam:PutRolePermissionsBoundary"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::<ACCOUNT_ID>:policy/barons-of-sol-ci-boundary"
        }
      }
    }
  ]
}
```

#### Fresh deployment IAM setup

Use an administrator (or another role outside this boundary) to prepare IAM
before the first `sam deploy` or CI deploy:

1. Create the customer-managed policy `barons-of-sol-ci-boundary` from the JSON
   above. Substitute `<ACCOUNT_ID>` and `<DEPLOY_ROLE_NAME>`. Substitute
   `<API_ID>` and `<DISTRIBUTION_ID>` from stack outputs once the application
   resources exist (if the stack is not created yet, complete the upgrade
   sequence below through attaching the boundary to the Lambda role, deploy the
   template with `Globals`, then tighten those two statements in a new policy
   version).
2. Create the GitHub OIDC deploy role (or your CI deploy role) if it does not
   exist yet.
3. Attach `barons-of-sol-ci-boundary` as the **permissions boundary** on that
   deploy role (IAM console: role → Permissions boundary, or
   `iam:PutRolePermissionsBoundary`).
4. Attach the inline **deployment role policy** JSON from the previous section
   to the same role.
5. Run `sam deploy` / CI. The template applies
   `Globals.Function.PermissionsBoundary` to the Lambda execution role. Deploy
   **fails** if the `barons-of-sol-ci-boundary` managed policy is not in the
   account yet, because the template references that ARN.

#### Upgrading an existing deployment (pre-boundary)

If production already runs without `Globals.Function.PermissionsBoundary`:

1. Create `barons-of-sol-ci-boundary` and substitute `<API_ID>`,
   `<DISTRIBUTION_ID>`, `<DEPLOY_ROLE_NAME>`, and `<ACCOUNT_ID>` from the live
   stack and role.
2. Attach the boundary to the **existing** Lambda execution role
   (`barons-of-sol-ApiLambdaFunctionRole-*` in IAM) before or as part of the
   same maintenance window.
3. Deploy the template change that adds `Globals.Function.PermissionsBoundary`
   (keep the old inline deploy policy on the deploy role until this deploy
   succeeds).
4. Attach `barons-of-sol-ci-boundary` as the permissions boundary on the deploy
   role.
5. Replace the deploy role's inline policy with the deployment role policy JSON
   in this document.

## Deployment-time configuration

Values arrive as SAM parameters, in this order of authority:

1. CI overrides (see `deploy.yaml`)
2. `samconfig.toml` shared settings and production defaults
3. Template defaults (zero-setup `sam build`)

The Lambda sees them as environment variables via `backend/config.py`.
