# Deploying Barons of Sol

`aws-template.yaml` defines a scale-to-zero serverless stack: CloudFront serves
the static front end from S3 and forwards `/api/*` to Lambda through an HTTP
API; game state uses on-demand DynamoDB. Player identity uses game codes and
browser-stored player tokens, so there is no user database or authentication
service to deploy. Low-traffic hosting typically costs $0-1/month.

## First deployment

Prerequisites: an AWS account, the
[AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
configured (`aws configure`),
[AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html),
Node.js 22+ with npm, and an administrator identity for the initial IAM setup.

The template requires a permissions-boundary policy named
`barons-of-sol-ci-boundary`. This flow deploys once manually so the API and
distribution IDs exist before the policies are scoped to them.

1. **Create the bootstrap boundary.** Copy the
   [permissions boundary policy](#permissions-boundary-policy). Replace
   `<ACCOUNT_ID>` and `<DEPLOY_ROLE_NAME>` (the planned role name; the role does
   not need to exist yet). Because the API and distribution do not exist yet,
   replace `<API_ID>` and `<DISTRIBUTION_ID>` with `*`. Create a customer-managed
   policy named `barons-of-sol-ci-boundary` from the result.

   The policy examples use `us-east-1` for regional resources, matching the CI
   workflow. If you deploy elsewhere, change those ARNs in both policies; keep
   global WAF ARNs in `us-east-1`.

2. **Build and deploy the stack:**

   ```bash
   sam build
   sam deploy --guided
   ```

   Use stack name `barons-of-sol` and select your region. Accept the defaults
   unless you need the optional settings below.

3. **Build and publish the front end:**

   ```bash
   (cd frontend && npm ci && npm run build)

   bucket=$(aws cloudformation describe-stacks \
     --stack-name barons-of-sol \
     --query "Stacks[0].Outputs[?OutputKey=='StaticBucketName'].OutputValue" \
     --output text)
   distribution_id=$(aws cloudformation describe-stacks \
     --stack-name barons-of-sol \
     --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" \
     --output text)

   aws s3 sync frontend/dist "s3://$bucket" --delete
   aws cloudfront create-invalidation \
     --distribution-id "$distribution_id" --paths "/*"
   aws cloudformation describe-stacks \
     --stack-name barons-of-sol \
     --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue" \
     --output text
   ```

   The last command prints the game URL.

4. **Scope the boundary.** Retrieve the created resource IDs:

   ```bash
   api_id=$(aws cloudformation describe-stack-resource \
     --stack-name barons-of-sol \
     --logical-resource-id HttpApi \
     --query 'StackResourceDetail.PhysicalResourceId' \
     --output text)
   distribution_id=$(aws cloudformation describe-stacks \
     --stack-name barons-of-sol \
     --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" \
     --output text)
   printf 'API_ID=%s\nDISTRIBUTION_ID=%s\n' "$api_id" "$distribution_id"
   ```

   Replace the API and distribution wildcards in the boundary with these IDs
   and save the result as a new default version of the managed policy. Roles
   using the boundary pick up the new default version automatically.

## Update manually

Rerun `sam build && sam deploy` after backend or template changes. Rerun the
publish commands from step 3 after front-end changes.

Do not edit the distribution in the CloudFront console: CloudFormation reapplies
the template on each deploy and removes console-only settings. Use template
parameters instead.

## Deploy with CI

On every push to `prod`, `.github/workflows/deploy.yaml` runs the test workflow,
deploys the stack, syncs the built front end to S3, and invalidates CloudFront.

After the first deployment:

1. [Configure the GitHub OIDC provider](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html)
   once per account if needed. Create a role whose trust policy allows
   `sts:AssumeRoleWithWebIdentity` for audience `sts.amazonaws.com` and subject
   `repo:<OWNER>/<REPOSITORY>:ref:refs/heads/prod`. Use the role name you put in
   `<DEPLOY_ROLE_NAME>`.
2. Attach the scoped `barons-of-sol-ci-boundary` as the role's permissions
   boundary. Add the [deployment role policy](#deployment-role-policy) as an
   inline policy, replacing `<ACCOUNT_ID>` and using the same final API and
   distribution IDs.
3. Add the role ARN as repository secret `DEPLOY_ROLE_ARN`. Set optional
   repository variables for the features below (`FLAT_RATE_PLAN`/`WEB_ACL_ID`
   or `DOMAIN_NAME`/`CERTIFICATE_ARN`).
4. Push to `prod`.

The workflow deploys in `us-east-1`; to use another region, update `aws-region`
in `deploy.yaml` as well as the policy ARNs. To bootstrap entirely through CI,
temporarily use `*` for the API and distribution in both policies and tighten
both after the first deploy.

## CloudFront options

### Flat-rate pricing

To use a
[CloudFront flat-rate plan](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)
subscribe the deployed distribution in the CloudFront console. Before the next
stack deployment, set `FlatRatePlan=true` and `WebACLId` as SAM parameters, or set
CI variables `FLAT_RATE_PLAN=true` and `WEB_ACL_ID` to the attached CloudFront/global
WAFv2 web ACL ARN, so CloudFormation preserves the required association.

Flat-rate plans require AWS-managed edge selection and an attached web ACL.
When `FlatRatePlan` is true, the template omits `PriceClass`; otherwise it uses
`PriceClass_100`. With `FlatRatePlan` false and no `WebACLId`, deployment is
pay-as-you-go with no WAF.

### Custom domain

To use a hostname such as `game.example.com`:

1. Request or import an ACM certificate in **us-east-1** and complete DNS
   validation. CloudFront requires certificates in that region regardless of
   the stack region.
2. Set `DomainName` and `CertificateArn` together as SAM parameters, or set CI
   variables `DOMAIN_NAME` and `CERTIFICATE_ARN`. The template rejects a
   partially configured pair.
3. Create a CNAME or alias record pointing the hostname at the stack's
   `DistributionDomain` output. DNS is outside this template.

The `SiteUrl` output uses the custom hostname when configured.

## Deployment-time configuration

| Parameter | Default | Purpose |
|---|---|---|
| `TableName` | `barons-of-sol-state` | Names the DynamoDB table and sets `TABLE_NAME` |
| `FlatRatePlan` | `false` | Omits `PriceClass` for CloudFront flat-rate plans |
| `WebACLId` | empty | Attaches a WAFv2 web ACL to the distribution |
| `DomainName` | empty | Adds an alternate CloudFront domain name |
| `CertificateArn` | empty | Supplies the ACM certificate for `DomainName` |

CI supplies parameter values with `--parameter-overrides`; otherwise the
template defaults apply. The committed `samconfig.toml` supplies CLI defaults
such as the template location, stack name, artifact-bucket resolution, and
capabilities.

`backend/config.py` reads `TableName` from the Lambda environment (`STAGE` is
fixed at `prod`). The remaining parameters configure infrastructure only.

## Tear down

Use administrator credentials for teardown; the scoped CI deploy role cannot
delete the stack. Tearing it down permanently deletes its DynamoDB game state.
If the distribution uses a flat-rate pricing plan, cancel that subscription and
wait for it to end first; CloudFront refuses to delete subscribed distributions.
CloudFormation also cannot delete the static bucket while it contains front-end
files, so empty it first:

```bash
bucket=$(aws cloudformation describe-stacks \
  --stack-name barons-of-sol \
  --query "Stacks[0].Outputs[?OutputKey=='StaticBucketName'].OutputValue" \
  --output text)
aws s3 rm "s3://$bucket" --recursive
sam delete --stack-name barons-of-sol
```

The deploy role, boundary policy, Lambda log group, ACM certificate, DNS
records, and WAF ACL are outside the stack. Remove them too if they are no
longer needed.

## IAM policy reference

The permissions boundary and deployment role policy serve different purposes:

- `barons-of-sol-ci-boundary` is a customer-managed **permissions boundary** for
  the CI deploy role and Lambda execution role. It caps their permissions and
  denies escalation paths such as changing the boundary or deploy role, removing
  role boundaries, and creating IAM users or access keys.
- The deployment role policy is an inline **identity policy** that grants the CI
  deploy role the permissions needed by the deployment workflow.

A boundary never grants access by itself; the identity policy and boundary must
both allow an action. `aws-template.yaml` attaches the boundary to the Lambda
execution role, while you attach it to the CI deploy role in IAM.

Substitute these placeholders in the JSON documents:

| Placeholder | Replacement |
|---|---|
| `<ACCOUNT_ID>` | Your AWS account ID |
| `<DEPLOY_ROLE_NAME>` | Name (not ARN) of the CI deploy role |
| `<API_ID>` | HTTP API ID created by the stack |
| `<DISTRIBUTION_ID>` | CloudFront distribution ID created by the stack |

Use `*` for the last two placeholders only during a first-deploy bootstrap.
After scoping the policies, update both documents if the API or distribution is
recreated. The examples also assume stack name `barons-of-sol` and the default
`TableName`; adjust their resource ARNs if you override the table name.

### Deployment role policy

This inline policy is scoped to the SAM and application resources and the
deployment actions, including artifact uploads, front-end sync, optional WAF
lookup, and CloudFront invalidation. It omits DynamoDB data-plane access, which
belongs only to the Lambda execution role, and its IAM conditions keep
management of that role inside the boundary.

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
    },
    {
      "Sid": "ReadCloudFrontWebACL",
      "Effect": "Allow",
      "Action": "wafv2:GetWebACL",
      "Resource": "arn:aws:wafv2:us-east-1:<ACCOUNT_ID>:global/webacl/*"
    }
  ]
}
```

### Permissions boundary policy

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
      "Sid": "ReadCloudFrontWebACL",
      "Effect": "Allow",
      "Action": "wafv2:GetWebACL",
      "Resource": "arn:aws:wafv2:us-east-1:<ACCOUNT_ID>:global/webacl/*"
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
